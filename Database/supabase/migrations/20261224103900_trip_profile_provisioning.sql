-- Trips need a profile row, but the app only created one when account settings
-- were saved. Provision it on the caller's first trip operation, from the name
-- they already gave to Auth. This covers new and existing accounts without a
-- bulk copy of personal data or a trigger on the Auth schema.

-- Same precedence as getSocialProfileName in the app. Returns null, never a
-- made-up name, when the metadata has none.
create function private.auth_metadata_name(p_metadata jsonb)
returns text language sql immutable set search_path = pg_catalog
as $f$
    with fields as (
        select key, btrim(p_metadata->>key, E' \t\r\n') as value
          from unnest(array['full_name','name','given_name','family_name']) key
         where jsonb_typeof(p_metadata->key) = 'string'
    ), named as (
        select coalesce(
            (select nullif(value,'') from fields where key='full_name'),
            (select nullif(value,'') from fields where key='name'),
            nullif(concat_ws(' ',
                (select nullif(value,'') from fields where key='given_name'),
                (select nullif(value,'') from fields where key='family_name')),'')
        ) as value
    )
    select btrim(left(value,120), E' \t\r\n') from named
$f$;
revoke all on function private.auth_metadata_name(jsonb) from public, anon, authenticated, service_role;

-- Takes no arguments: identity comes only from auth.uid(). When the caller is
-- not eligible it does nothing, and private.trip_operation refuses as before.
create function private.ensure_current_profile()
returns void language plpgsql security definer set search_path = pg_catalog
as $f$
declare
    actor uuid := auth.uid();
begin
    if actor is null or private.account_deletion_pending() or not private.mfa_assurance_satisfied()
       or exists (select 1 from public.profiles where user_id = actor) then
        return;
    end if;
    -- A concurrent request may insert first; its row, or saved settings, wins.
    insert into public.profiles(user_id, full_name)
    select account.id, private.auth_metadata_name(account.raw_user_meta_data)
      from auth.users account
     where account.id = actor
       and private.auth_metadata_name(account.raw_user_meta_data) is not null
    on conflict (user_id) do nothing;
end;
$f$;
revoke all on function private.ensure_current_profile() from public, anon, authenticated, service_role;
grant execute on function private.ensure_current_profile() to authenticated;

-- Separate statements, so the operation sees a profile provisioned just before.
create or replace function public.trip_operation(p_action text, p jsonb)
returns jsonb language sql security invoker set search_path = pg_catalog
as $f$
    select private.ensure_current_profile();
    select private.trip_operation(p_action,p);
$f$;
