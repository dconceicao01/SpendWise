begin;
select plan(18);

insert into auth.users (id, aud, role, email) values
    ('48000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'totp-owner@example.invalid'),
    ('48000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'totp-other@example.invalid');

select ok((select prosecdef and proconfig @> array['search_path=pg_catalog']
    from pg_proc where oid = 'private.mfa_assurance_satisfied()'::regprocedure),
    'The private helper pins its search path');
select ok(not has_function_privilege('anon', 'private.mfa_assurance_satisfied()', 'execute'),
    'Anonymous users cannot execute the helper');
select ok(has_function_privilege('authenticated', 'private.mfa_assurance_satisfied()', 'execute'),
    'Authenticated users can evaluate their own assurance');

set local role authenticated;
select set_config('request.jwt.claim.sub', '48000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"aal":"aal1"}', true);
select ok(private.mfa_assurance_satisfied(), 'No factor allows AAL1');
select lives_ok($$select public.create_budget('TOTP test', 'PERSONAL', 'EUR')$$,
    'An account without MFA can create a budget');
reset role;

insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) values
    ('48000000-0000-0000-0000-000000000010', '48000000-0000-0000-0000-000000000001', 'totp', 'verified', now(), now()),
    ('48000000-0000-0000-0000-000000000011', '48000000-0000-0000-0000-000000000002', 'totp', 'unverified', now(), now());

set local role authenticated;
select set_config('request.jwt.claim.sub', '48000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"aal":"aal1"}', true);
select ok(not private.mfa_assurance_satisfied(), 'Verified TOTP rejects AAL1');
select is((select count(*)::integer from public.budgets where name = 'TOTP test'), 0,
    'RLS hides existing data at AAL1');
select throws_ok($$select public.create_budget('Blocked', 'PERSONAL', 'EUR')$$, '42501', null,
    'Budget creation rejects AAL1');
select throws_ok($$select * from public.list_budget_members('48000000-0000-0000-0000-000000000001')$$,
    '42501', null, 'Member listing rejects AAL1');
select throws_ok($$select * from public.accept_budget_invitation(repeat('a',64))$$,
    '42501', null, 'Invitation acceptance rejects AAL1');
select throws_ok($$select public.request_account_deletion('[]'::jsonb)$$,
    '42501', null, 'Account deletion rejects AAL1');

select set_config('request.jwt.claims', '{"aal":"aal2"}', true);
select ok(private.mfa_assurance_satisfied(), 'AAL2 satisfies the factor requirement');
select is((select count(*)::integer from public.budgets where name = 'TOTP test'), 1,
    'RLS allows the owner at AAL2');
select lives_ok($$select public.create_budget('TOTP AAL2', 'PERSONAL', 'EUR')$$,
    'AAL2 permits privileged budget creation');

select set_config('request.jwt.claim.sub', '48000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"aal":"aal1"}', true);
select ok(private.mfa_assurance_satisfied(), 'An unverified factor does not require AAL2');
select is((select count(*)::integer from public.budgets where name = 'TOTP test'), 0,
    'Another account still cannot read the budget');
reset role;

select ok(not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p')
       and (has_any_column_privilege('authenticated', c.oid, 'SELECT')
         or has_any_column_privilege('authenticated', c.oid, 'INSERT')
         or has_any_column_privilege('authenticated', c.oid, 'UPDATE')
         or has_table_privilege('authenticated', c.oid, 'DELETE'))
       and (not c.relrowsecurity or not exists (
           select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'require_mfa_assurance'
       ))
), 'All authenticated application tables have the restrictive MFA policy');

select ok(not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and has_function_privilege('authenticated', p.oid, 'EXECUTE')
       and position('private.mfa_assurance_satisfied()' in pg_get_functiondef(p.oid)) = 0
), 'Every authenticated public SECURITY DEFINER RPC checks MFA');

select * from finish();
rollback;
