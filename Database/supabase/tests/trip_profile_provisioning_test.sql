begin;
select no_plan();

-- None of these accounts has saved account settings.
insert into auth.users(id,aud,role,email,raw_user_meta_data) values
 ('b1000000-0000-0000-0000-000000000001','authenticated','authenticated','noprofile-owner@example.invalid','{"full_name":"  Synthetic Owner "}'),
 ('b1000000-0000-0000-0000-000000000002','authenticated','authenticated','noprofile-guest@example.invalid','{"given_name":"Synthetic","family_name":"Guest"}'),
 ('b1000000-0000-0000-0000-000000000003','authenticated','authenticated','noprofile-noname@example.invalid','{"full_name":"  ","name":42}'),
 ('b1000000-0000-0000-0000-000000000004','authenticated','authenticated','noprofile-mfa@example.invalid','{"full_name":"Synthetic Mfa"}'),
 ('b1000000-0000-0000-0000-000000000005','authenticated','authenticated','noprofile-leaving@example.invalid','{"full_name":"Synthetic Leaving"}'),
 ('b1000000-0000-0000-0000-000000000006','authenticated','authenticated','saved-profile@example.invalid','{"full_name":"Metadata Name"}'),
 ('b1000000-0000-0000-0000-000000000007','authenticated','authenticated','noprofile-long@example.invalid',jsonb_build_object('full_name',repeat('x',200)));
insert into public.profiles(user_id,full_name,default_currency) values
 ('b1000000-0000-0000-0000-000000000006','Saved Name','USD');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values
 ('b2000000-0000-0000-0000-000000000004','b1000000-0000-0000-0000-000000000004','totp','verified',now(),now());
insert into private.account_deletion_requests(user_id) values ('b1000000-0000-0000-0000-000000000005');

select ok(not has_function_privilege('anon','private.ensure_current_profile()','execute'),
 'Anonymous users cannot provision profiles');
select ok(not has_function_privilege('authenticated','private.auth_metadata_name(jsonb)','execute'),
 'Clients cannot call the metadata helper');
select ok((select prosecdef and proconfig @> array['search_path=pg_catalog'] from pg_proc
 where oid='private.ensure_current_profile()'::regprocedure),'Provisioning pins its search path');

set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000001',true);
select is(public.trip_operation('list','{}'),'[]'::jsonb,'An account without saved settings can open Trips');
select set_config('test.trip',public.trip_operation('create','{"name":"Holiday","currency":"EUR"}')->>'id',true);
select is(public.trip_operation('get',jsonb_build_object('tripId',current_setting('test.trip')))
 #>>'{members,0,name}','Synthetic Owner','The registered name is trimmed and shown in the trip');
select set_config('test.token',public.trip_operation('invite',
 jsonb_build_object('tripId',current_setting('test.trip')))->>'token',true);

select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000002',true);
select lives_ok($$select public.trip_operation('accept',jsonb_build_object('token',current_setting('test.token')))$$,
 'An account without saved settings can accept an invitation as its first operation');

select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000007',true);
select lives_ok($$select public.trip_operation('list','{}')$$,'An overlong registered name does not block Trips');

select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000003',true);
select throws_ok($$select public.trip_operation('list','{}')$$,'42501',null,'A missing name is still refused');
select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000004',true);
select throws_ok($$select public.trip_operation('list','{}')$$,'42501',null,'A verified factor still requires AAL2');
select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000005',true);
select throws_ok($$select public.trip_operation('list','{}')$$,'42501',null,'Pending deletion is still refused');
select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000099',true);
select throws_ok($$select public.trip_operation('list','{}')$$,'42501',null,'A token for a deleted account is still refused');
select set_config('request.jwt.claim.sub','',true);
select throws_ok($$select public.trip_operation('list','{}')$$,'42501',null,'A request without identity is still refused');
select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000006',true);
select lives_ok($$select public.trip_operation('list','{}')$$,'Accounts with saved settings keep working');
reset role;

select is((select full_name from public.profiles where user_id='b1000000-0000-0000-0000-000000000002'),
 'Synthetic Guest','Given and family names are combined');
select is((select length(full_name) from public.profiles where user_id='b1000000-0000-0000-0000-000000000007'),
 120,'The name fits the profile limit');
select is((select count(*)::integer from public.profiles where user_id in
 ('b1000000-0000-0000-0000-000000000003','b1000000-0000-0000-0000-000000000004','b1000000-0000-0000-0000-000000000005')),
 0,'Refused operations never create a profile');
select is((select full_name||'/'||default_currency from public.profiles where user_id='b1000000-0000-0000-0000-000000000006'),
 'Saved Name/USD','Saved settings are never overwritten');

set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000004',true);
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
select lives_ok($$select public.trip_operation('list','{}')$$,'AAL2 unlocks Trips and provisions the profile');
reset role;

select * from finish();
rollback;
