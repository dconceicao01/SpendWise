-- Ways out of a trip: delete it, archive it for everyone, leave it, or delete
-- one of its expenses. A trip is only deleted when nobody else loses records;
-- otherwise the owner archives it. Expenses already copied to a budget stay
-- there, as they do when the budget is disconnected.
alter table private.trips add column archived_at timestamptz;

-- Someone who left or was removed can no longer see the trip, so what they
-- settled before leaving must not change behind their back.
create function private.trip_expense_has_former_member(p_expense uuid)
returns boolean language sql stable security definer set search_path = pg_catalog
as $f$
    select exists (
        select 1
          from private.trip_expenses e
          join private.trip_members m on m.trip_id = e.trip_id and m.removed_at is not null
         where e.id = p_expense
           and (e.paid_by = m.id or exists (
               select 1 from private.trip_shares s
                where s.expense_id = e.id and s.member_id = m.id and s.amount > 0)))
$f$;

-- Records of anyone else count, also of people who left. Shares of zero don't.
-- Memberships are compared by person, because someone can leave and come back.
create function private.trip_can_delete(p_trip uuid, p_owner uuid)
returns boolean language sql stable security definer set search_path = pg_catalog
as $f$
    select not exists (
        select 1
          from private.trip_members m
         where m.trip_id = p_trip and m.user_id is distinct from p_owner
           and (exists (select 1 from private.trip_expenses e
                         where e.trip_id = p_trip and m.id in (e.author_id, e.paid_by))
             or exists (select 1 from private.trip_shares s
                         where s.trip_id = p_trip and s.member_id = m.id and s.amount > 0)
             or exists (select 1 from private.trip_settlements x
                         where x.trip_id = p_trip and m.id in (x.from_member, x.to_member))))
$f$;

create function private.trip_removal(p_trip uuid)
returns jsonb language sql stable security definer set search_path = pg_catalog
as $f$
    select jsonb_build_object(
        'archivedAt', t.archived_at,
        'canDelete', m.role = 'OWNER' and private.trip_can_delete(t.id, m.user_id))
      from private.trips t
      join private.trip_members m on m.id = private.trip_actor(t.id)
     where t.id = p_trip
$f$;

create function private.trip_list()
returns jsonb language sql volatile security definer set search_path = pg_catalog
as $f$
    select coalesce(jsonb_agg(item.value || jsonb_build_object('archivedAt', t.archived_at)
                              order by item.position), '[]'::jsonb)
      from jsonb_array_elements(private.trip_operation('list', '{}'::jsonb))
           with ordinality as item(value, position)
      join private.trips t on t.id = (item.value->>'id')::uuid
$f$;

-- Runs before the operation, in the same transaction, and keeps the trip
-- locked. Membership and permissions are still checked by the operation.
create function private.assert_trip_allows(p_action text, p jsonb)
returns void language plpgsql security definer set search_path = pg_catalog
as $f$
declare
    v_trip uuid;
    v_archived_at timestamptz;
begin
    if p_action = 'accept' then
        select i.trip_id into v_trip from private.trip_invitations i
         where i.token_hash = sha256(convert_to(coalesce(p->>'token', ''), 'UTF8'));
    elsif p_action in ('saveExpense', 'invite', 'link', 'sync', 'setDates') then
        v_trip := (p->>'tripId')::uuid;
        if private.trip_actor(v_trip) is null then return; end if;
    end if;
    if v_trip is null then return; end if;
    select t.archived_at into v_archived_at from private.trips t where t.id = v_trip for update;
    if v_archived_at is not null then
        raise exception using errcode = '22023', message = 'The trip is archived';
    end if;
    if p_action = 'saveExpense' and exists (
        select 1 from private.trip_expenses e
         where e.id = (p->>'expenseId')::uuid and e.trip_id = v_trip
           and private.trip_expense_has_former_member(e.id)) then
        raise exception using errcode = '22023', message = 'The expense includes someone who left the trip';
    end if;
end;
$f$;

create function private.manage_trip(p_action text, p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $f$
declare
    v_trip private.trips%rowtype;
    v_member private.trip_members%rowtype;
    v_expense private.trip_expenses%rowtype;
    v_id uuid := (p->>'tripId')::uuid;
    v_entity uuid := v_id;
begin
    if private.trip_actor(v_id) is null then
        raise exception using errcode = '42501', message = 'Trip access denied';
    end if;
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    select * into v_trip from private.trips where id = v_id for update;
    -- The membership, or the trip, may be gone after waiting for the lock.
    select * into v_member from private.trip_members where id = private.trip_actor(v_id);
    if not found then
        raise exception using errcode = '42501', message = 'Trip access denied';
    end if;
    if p_action in ('archive', 'restore', 'delete') and v_member.role <> 'OWNER' then
        raise exception using errcode = '42501', message = 'Owner required';
    end if;

    if p_action = 'delete' then
        if not private.trip_can_delete(v_id, v_member.user_id) then
            raise exception using errcode = '22023', message = 'Other people have records in this trip';
        end if;
        -- These reference the members, which go with the trip.
        delete from private.trip_links where trip_id = v_id;
        delete from private.trip_settlements where trip_id = v_id;
        delete from private.trip_expenses where trip_id = v_id;
        delete from private.trips where id = v_id;
        return jsonb_build_object('id', v_id);
    elsif p_action = 'archive' then
        update private.trips set archived_at = coalesce(archived_at, now()) where id = v_id;
    elsif p_action = 'restore' then
        update private.trips set archived_at = null where id = v_id;
    elsif p_action = 'leave' then
        if v_member.role = 'OWNER' then
            raise exception using errcode = '22023', message = 'Transfer the trip before leaving it';
        end if;
        -- Less than the smallest coin can't be settled.
        if abs(private.trip_balance(v_id, v_member.id))
           >= power(10::numeric, -private.currency_decimals(v_trip.currency)) then
            raise exception using errcode = '22023', message = 'Settle the balance before leaving the trip';
        end if;
        update private.trip_members set removed_at = now() where id = v_member.id;
        update private.trip_links set active = false
         where trip_id = v_id and (trip_member_id = v_member.id or authorized_member_id in (
             select b.id from public.budget_members b where b.user_id = v_member.user_id));
        v_entity := v_member.id;
    elsif p_action = 'deleteExpense' then
        if v_trip.archived_at is not null then
            raise exception using errcode = '22023', message = 'The trip is archived';
        end if;
        select * into v_expense from private.trip_expenses
         where id = (p->>'expenseId')::uuid and trip_id = v_id;
        if not found or (v_expense.author_id <> v_member.id and v_member.role <> 'OWNER') then
            raise exception using errcode = '42501', message = 'Expense deletion denied';
        end if;
        if private.trip_expense_has_former_member(v_expense.id) then
            raise exception using errcode = '22023', message = 'The expense includes someone who left the trip';
        end if;
        delete from private.trip_expenses where id = v_expense.id;
        v_entity := v_expense.id;
    else
        raise exception using errcode = '22023', message = 'Unknown trip operation';
    end if;
    insert into private.trip_events(trip_id, actor_id, action, entity_id)
    values (v_id, v_member.id, p_action, v_entity);
    return jsonb_build_object('id', v_entity);
end;
$f$;

revoke all on function private.trip_expense_has_former_member(uuid) from public, anon, authenticated, service_role;
revoke all on function private.trip_can_delete(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.trip_removal(uuid) from public, anon, authenticated, service_role;
revoke all on function private.trip_list() from public, anon, authenticated, service_role;
revoke all on function private.assert_trip_allows(text, jsonb) from public, anon, authenticated, service_role;
revoke all on function private.manage_trip(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.trip_removal(uuid) to authenticated;
grant execute on function private.trip_list() to authenticated;
grant execute on function private.assert_trip_allows(text, jsonb) to authenticated;
grant execute on function private.manage_trip(text, jsonb) to authenticated;

-- Separate statements, so the operation sees a profile provisioned just before.
create or replace function public.trip_operation(p_action text, p jsonb)
returns jsonb language sql security invoker set search_path = pg_catalog
as $f$
    select private.ensure_current_profile();
    select private.assert_trip_allows(p_action, p);
    select case
        when p_action = 'list' then private.trip_list()
        when p_action = 'get' then private.trip_operation(p_action, p)
            || private.trip_dates((p->>'tripId')::uuid) || private.trip_removal((p->>'tripId')::uuid)
        when p_action = 'setDates' then private.set_trip_dates(p)
        when p_action = 'statistics' then private.trip_statistics(p)
        when p_action in ('delete', 'archive', 'restore', 'leave', 'deleteExpense')
            then private.manage_trip(p_action, p)
        else private.trip_operation(p_action, p)
    end;
$f$;
