-- Optional TOTP. A verified factor requires AAL2 for all application data.
-- This private helper can only inspect the caller's own factor status.
create function private.mfa_assurance_satisfied()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    select (select auth.uid()) is not null
       and (
           coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
           or not exists (
               select 1 from auth.mfa_factors f
                where f.user_id = (select auth.uid())
                  and f.factor_type = 'totp'
                  and f.status = 'verified'
           )
       )
$function$;

revoke all on function private.mfa_assurance_satisfied() from public, anon, authenticated, service_role;
grant execute on function private.mfa_assurance_satisfied() to authenticated;

-- Restrictive policies are combined with existing ownership and membership policies.
do $policies$
declare
    table_name text;
begin
    foreach table_name in array array[
        'profiles', 'budgets', 'budget_periods', 'budget_members', 'budget_invitations',
        'budget_categories', 'budget_allocation_sets', 'budget_allocation_items',
        'income_schedules', 'income_entries', 'income_allocation_snapshots',
        'expense_entries', 'budget_adjustments', 'budget_reminder_preferences',
        'budget_audit_events', 'income_corrections', 'income_correction_allocation_snapshots',
        'expense_labels', 'savings_goals', 'savings_goal_reservations'
    ] loop
        execute format(
            'create policy require_mfa_assurance on public.%I as restrictive for all to authenticated
             using ((select private.mfa_assurance_satisfied()))
             with check ((select private.mfa_assurance_satisfied()))', table_name
        );
    end loop;
end;
$policies$;

-- These existing SECURITY DEFINER RPCs bypass table RLS. Recreate them with
-- the same signatures, bodies and grants, adding the same assurance check.

create or replace function public.create_budget(
    p_name text,
    p_budget_type text,
    p_currency_code text
)
returns table (budget_id uuid)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    current_user_id uuid := auth.uid();
    new_budget_id uuid := gen_random_uuid();
    new_owner_member_id uuid := gen_random_uuid();
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    if current_user_id is null then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;
    if p_name is null or length(btrim(p_name)) not between 1 and 120 then
        raise exception using errcode = '22023', message = 'Budget name must contain between 1 and 120 characters';
    end if;
    if p_budget_type is null or p_budget_type not in ('PERSONAL', 'SHARED') then
        raise exception using errcode = '22023', message = 'Budget type is invalid';
    end if;
    if p_currency_code is null or p_currency_code !~ '^[A-Z]{3}$' then
        raise exception using errcode = '22023', message = 'Currency code must contain three uppercase letters';
    end if;

    insert into public.budgets (
        id, name, budget_type, currency_code, owner_member_id, owner_role
    ) values (
        new_budget_id, btrim(p_name), p_budget_type, p_currency_code,
        new_owner_member_id, 'OWNER'
    );

    insert into public.budget_members (id, budget_id, user_id, role)
    values (new_owner_member_id, new_budget_id, current_user_id, 'OWNER');

    return query select new_budget_id;
end;
$function$;

create or replace function public.list_budget_members(p_budget_id uuid)
returns table (
    member_id uuid,
    role text,
    joined_at timestamptz,
    removed_at timestamptz,
    display_name text
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;

    if not exists (
        select 1
          from public.budget_members actor
         where actor.budget_id = p_budget_id
           and actor.user_id = auth.uid()
           and actor.removed_at is null
    ) then
        raise exception using errcode = '42501', message = 'An active budget membership is required';
    end if;

    return query
    select member.id, member.role, member.joined_at, member.removed_at,
           coalesce(profile.full_name,
                    nullif(left(btrim(user_account.raw_user_meta_data ->> 'full_name'), 120), ''))
      from public.budget_members member
      left join public.profiles profile on profile.user_id = member.user_id
      left join auth.users user_account on user_account.id = member.user_id
     where member.budget_id = p_budget_id
       and member.removed_at is null
     order by member.joined_at, member.id;
end;
$function$;

create or replace function public.accept_budget_invitation(p_token_hash text)
returns table (accepted boolean, budget_id uuid, role text, rate_limited boolean)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor_id uuid := auth.uid();
    actor_email text;
    invitation public.budget_invitations%rowtype;
    attempt_count integer;
    now_at timestamptz := clock_timestamp();
    new_member_id uuid;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    if actor_id is null then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;

    if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
        return query select false, null::uuid, null::text, false;
        return;
    end if;

    -- Serialize attempts for this account so concurrent requests cannot bypass
    -- the per-user rate limit. Hash collisions only serialize unrelated users.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor_id::text, 0));
    delete from private.budget_invitation_accept_attempts attempts
     where attempts.user_id = actor_id
       and attempts.attempted_at < now_at - interval '24 hours';

    select count(*)::integer
      into attempt_count
      from private.budget_invitation_accept_attempts attempts
     where attempts.user_id = actor_id
       and attempts.attempted_at >= now_at - interval '15 minutes';

    if attempt_count >= 5 then
        return query select false, null::uuid, null::text, true;
        return;
    end if;

    insert into private.budget_invitation_accept_attempts (user_id, attempted_at)
    values (actor_id, now_at);

    select lower(btrim(account.email))
      into actor_email
      from auth.users account
     where account.id = actor_id
       and account.email_confirmed_at is not null;

    if actor_email is null then
        return query select false, null::uuid, null::text, false;
        return;
    end if;

    select candidate.*
      into invitation
      from public.budget_invitations candidate
     where candidate.token_hash = p_token_hash
       and candidate.accepted_at is null
       and candidate.revoked_at is null
       and candidate.expires_at > now_at
       and candidate.email = actor_email
     for update;

    if not found then
        return query select false, null::uuid, null::text, false;
        return;
    end if;

    begin
        insert into public.budget_members (budget_id, user_id, role)
        values (invitation.budget_id, actor_id, invitation.role)
        returning id into new_member_id;
    exception
        when unique_violation then
            return query select false, null::uuid, null::text, false;
            return;
    end;

    if new_member_id is null then
        return query select false, null::uuid, null::text, false;
        return;
    end if;

    update public.budget_invitations current_invitation
       set accepted_at = now_at
     where current_invitation.id = invitation.id;

    -- A successful acceptance invalidates any other outstanding link for the
    -- same budget and address, preventing duplicate memberships via old links.
    update public.budget_invitations other_invitation
       set revoked_at = now_at
     where other_invitation.budget_id = invitation.budget_id
       and other_invitation.email = invitation.email
       and other_invitation.id <> invitation.id
       and other_invitation.accepted_at is null
       and other_invitation.revoked_at is null;

    return query select true, invitation.budget_id, invitation.role, false;
end;
$function$;

create or replace function public.request_account_deletion(p_owner_transfers jsonb)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor_id uuid := auth.uid();
    membership record;
    transfer_target uuid;
    transfer_count integer;
    supplied_count integer;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    if actor_id is null then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;
    -- A previous request may have committed its cleanup before Auth Admin was
    -- unavailable. Keep retries idempotent so the server can finish Auth deletion.
    if exists (
        select 1 from private.account_deletion_requests d where d.user_id = actor_id
    ) then
        return;
    end if;
    -- The Auth delete may have succeeded even if its HTTP response was lost.
    -- With the active memberships already removed and the profile gone, allow
    -- the backend to repeat the Auth Admin delete (which treats 404 as complete).
    if not exists (select 1 from auth.users u where u.id = actor_id)
       and not exists (
           select 1 from public.budget_members m
            where m.user_id = actor_id and m.removed_at is null
       )
       and not exists (select 1 from public.profiles p where p.user_id = actor_id) then
        return;
    end if;
    if p_owner_transfers is null or jsonb_typeof(p_owner_transfers) <> 'array' then
        raise exception using errcode = '22023', message = 'Owner transfers must be an array';
    end if;
    if exists (
        select 1
          from jsonb_array_elements(p_owner_transfers) item
         where jsonb_typeof(item) <> 'object'
            or not (item ? 'budget_id')
            or not (item ? 'target_member_id')
            or (item->>'budget_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            or (item->>'target_member_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) then
        raise exception using errcode = '22023', message = 'Owner transfer entry is invalid';
    end if;
    select count(*), count(distinct item->>'budget_id')
      into transfer_count, supplied_count
      from jsonb_array_elements(p_owner_transfers) item;
    if transfer_count <> supplied_count then
        raise exception using errcode = '22023', message = 'Owner transfer budgets must be unique';
    end if;

    -- Lock each active membership/budget while validating and applying changes.
    for membership in
        select m.id as member_id, m.budget_id, m.role, b.budget_type
          from public.budget_members m
          join public.budgets b on b.id = m.budget_id
         where m.user_id = actor_id and m.removed_at is null
         order by m.budget_id
         for update of m, b
    loop
        if membership.budget_type = 'SHARED' and membership.role = 'OWNER' then
            select (item->>'target_member_id')::uuid into transfer_target
              from jsonb_array_elements(p_owner_transfers) item
             where (item->>'budget_id')::uuid = membership.budget_id;
            if transfer_target is null then
                raise exception using errcode = '22023', message = 'Owner transfer is required for each shared budget';
            end if;
            if not exists (
                select 1 from public.budget_members target
                 where target.budget_id = membership.budget_id
                   and target.id = transfer_target
                   and target.user_id <> actor_id
                   and target.removed_at is null
                   and target.role in ('CONTRIBUTOR', 'VIEWER')
            ) then
                raise exception using errcode = '22023', message = 'Owner transfer target must be another active member';
            end if;
        end if;
    end loop;

    if supplied_count <> (
        select count(*)::integer
          from public.budget_members m
          join public.budgets b on b.id = m.budget_id
         where m.user_id = actor_id and m.removed_at is null
           and m.role = 'OWNER' and b.budget_type = 'SHARED'
    ) then
        raise exception using errcode = '22023', message = 'Owner transfers contain an unrelated budget';
    end if;

    insert into private.account_deletion_requests (user_id)
    values (actor_id)
    on conflict (user_id) do nothing;

    -- Transfer ownership before removing the current owner's membership.
    for membership in
        select m.id as member_id, m.budget_id
          from public.budget_members m
          join public.budgets b on b.id = m.budget_id
         where m.user_id = actor_id and m.removed_at is null
           and m.role = 'OWNER' and b.budget_type = 'SHARED'
         order by m.budget_id
    loop
        select (item->>'target_member_id')::uuid into transfer_target
          from jsonb_array_elements(p_owner_transfers) item
         where (item->>'budget_id')::uuid = membership.budget_id;

        update public.budget_members set role = 'CONTRIBUTOR'
         where budget_id = membership.budget_id and id = membership.member_id;
        update public.budget_members set role = 'OWNER'
         where budget_id = membership.budget_id and id = transfer_target;
        update public.budgets set owner_member_id = transfer_target
         where id = membership.budget_id;
    end loop;

    -- Cancel pending invitations authored by the departing members. The
    -- existing terminal-invitation trigger redacts invitee email addresses.
    update public.budget_invitations invitation
       set revoked_at = clock_timestamp()
     where invitation.revoked_at is null
       and invitation.accepted_at is null
       and exists (
           select 1 from public.budget_members m
            where m.budget_id = invitation.budget_id
              and m.id = invitation.created_by_member_id
              and m.user_id = actor_id and m.removed_at is null
       );

    delete from public.budget_reminder_preferences preference
     where exists (
         select 1 from public.budget_members m
          where m.budget_id = preference.budget_id
            and m.id = preference.member_id
            and m.user_id = actor_id and m.removed_at is null
     );

    delete from public.budgets b
     where b.budget_type = 'PERSONAL'
       and exists (
           select 1 from public.budget_members m
            where m.budget_id = b.id and m.user_id = actor_id
              and m.removed_at is null and m.role = 'OWNER'
       );

    update public.budget_members
       set role = case when role = 'OWNER' then 'CONTRIBUTOR' else role end,
           removed_at = coalesce(removed_at, clock_timestamp()),
           user_id = null
     where user_id = actor_id and removed_at is null;

    delete from public.profiles where user_id = actor_id;
end;
$function$;
