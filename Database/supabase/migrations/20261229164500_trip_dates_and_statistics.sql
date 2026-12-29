-- Optional dates tell what was spent during a trip apart from what was paid
-- before it, such as flights. Without them, the app uses the expense dates.
alter table private.trips
    add column starts_on date,
    add column ends_on date,
    add constraint trips_dates_check check (
        (starts_on is null and ends_on is null)
        or (starts_on is not null and ends_on is not null and ends_on - starts_on between 0 and 365)
    );

-- Any active member may set or clear the dates, as any of them may add expenses.
create function private.set_trip_dates(p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $f$
declare
    v_trip uuid := (p->>'tripId')::uuid;
    v_starts date := (p->>'startsOn')::date;
    v_ends date := (p->>'endsOn')::date;
    v_member uuid;
begin
    if private.trip_actor(v_trip) is null then
        raise exception using errcode = '42501', message = 'Trip access denied';
    end if;
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    perform 1 from private.trips where id = v_trip for update;
    -- The membership may have ended while waiting for the lock.
    v_member := private.trip_actor(v_trip);
    if v_member is null then
        raise exception using errcode = '42501', message = 'Trip access denied';
    end if;
    if (v_starts is null) <> (v_ends is null)
       or not isfinite(v_starts) or not isfinite(v_ends)
       or v_ends - v_starts not between 0 and 365 then
        raise exception using errcode = '22023', message = 'Invalid trip dates';
    end if;
    update private.trips set starts_on = v_starts, ends_on = v_ends where id = v_trip;
    insert into private.trip_events(trip_id, actor_id, action, entity_id)
    values (v_trip, v_member, 'setDates', v_trip);
    return jsonb_build_object('id', v_trip);
end;
$f$;

create function private.trip_dates(p_trip uuid)
returns jsonb language sql stable security definer set search_path = pg_catalog
as $f$
    select jsonb_build_object('startsOn', t.starts_on, 'endsOn', t.ends_on)
      from private.trips t
     where t.id = p_trip and private.trip_actor(t.id) is not null
$f$;

-- Every expense of the trip with the caller's own share, and the caller's
-- totals in their other trips of the same currency. It has no data about the
-- other members of those trips.
create function private.trip_statistics(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog
as $f$
declare
    v_trip uuid := (p->>'tripId')::uuid;
    v_member uuid := private.trip_actor(v_trip);
begin
    if v_member is null then
        raise exception using errcode = '42501', message = 'Trip access denied';
    end if;
    return jsonb_build_object(
        'expenses', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', e.id, 'date', e.spent_on, 'category', btrim(e.category),
                'description', e.description, 'amount', e.amount, 'mine', coalesce(s.amount, 0)
            ) order by e.spent_on, e.created_at, e.id)
            from private.trip_expenses e
            left join private.trip_shares s on s.expense_id = e.id and s.member_id = v_member
            where e.trip_id = v_trip), '[]'::jsonb),
        'otherTrips', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', o.id, 'name', o.name, 'startsOn', o.starts_on, 'endsOn', o.ends_on,
                'mine', o.mine, 'mineDuring', o.mine_during, 'lastSpentOn', o.last_spent_on
            ) order by o.starts_on desc, o.id)
            from (
                select d.id, d.name, d.starts_on, d.ends_on,
                       coalesce(sum(s.amount), 0) as mine,
                       coalesce(sum(s.amount) filter (
                           where e.spent_on between d.starts_on and d.ends_on), 0) as mine_during,
                       max(e.spent_on) filter (
                           where e.spent_on between d.starts_on and d.ends_on) as last_spent_on
                  from (
                      select t.id, t.name, m.id as member_id,
                             coalesce(t.starts_on, min(x.spent_on)) as starts_on,
                             coalesce(t.ends_on, max(x.spent_on)) as ends_on
                        from private.trips t
                        join private.trip_members m on m.trip_id = t.id
                             and m.user_id = (select auth.uid()) and m.removed_at is null
                        join private.trip_expenses x on x.trip_id = t.id
                       where t.id <> v_trip
                         and t.currency = (select c.currency from private.trips c where c.id = v_trip)
                       group by t.id, m.id
                  ) d
                  join private.trip_expenses e on e.trip_id = d.id
                  left join private.trip_shares s on s.expense_id = e.id and s.member_id = d.member_id
                 group by d.id, d.name, d.starts_on, d.ends_on
                 order by d.starts_on desc, d.id
                 limit 5
            ) o), '[]'::jsonb)
    );
end;
$f$;

revoke all on function private.set_trip_dates(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.trip_dates(uuid) from public, anon, authenticated, service_role;
revoke all on function private.trip_statistics(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.set_trip_dates(jsonb) to authenticated;
grant execute on function private.trip_dates(uuid) to authenticated;
grant execute on function private.trip_statistics(jsonb) to authenticated;

-- Separate statements, so the operation sees a profile provisioned just before.
create or replace function public.trip_operation(p_action text, p jsonb)
returns jsonb language sql security invoker set search_path = pg_catalog
as $f$
    select private.ensure_current_profile();
    select case p_action
        when 'setDates' then private.set_trip_dates(p)
        when 'statistics' then private.trip_statistics(p)
        when 'get' then private.trip_operation(p_action, p) || private.trip_dates((p->>'tripId')::uuid)
        else private.trip_operation(p_action, p)
    end;
$f$;
