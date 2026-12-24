-- Made-up accounts for the restore rehearsal. Never run against a shared database.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  'restore-' || i || '@example.com',
  extensions.crypt('Synthetic-Restore-1', extensions.gen_salt('bf')),
  now(), now(), now(), '', '', '', ''
from generate_series(1, 3) i;

insert into auth.identities (
  id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
)
select gen_random_uuid(), id::text, id, jsonb_build_object('sub', id, 'email', email), 'email',
  now(), now(), now()
from auth.users where email like 'restore-%@example.com';

insert into public.profiles (user_id, full_name, default_currency)
select id, 'Restore Test', 'EUR' from auth.users where email like 'restore-%@example.com';

-- One budget per account, created through the same function the API uses.
do $$
declare
  account uuid;
begin
  for account in select user_id from public.profiles where full_name = 'Restore Test' loop
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', account, 'role', 'authenticated', 'aal', 'aal1')::text,
      true
    );
    perform public.create_budget('Restore budget', 'PERSONAL', 'EUR');
  end loop;
end;
$$;
