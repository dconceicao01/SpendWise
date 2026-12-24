-- A new Supabase database can grant API roles access to every new object in public.
-- Clear those defaults first, so only the grants saved in the backup apply.
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
