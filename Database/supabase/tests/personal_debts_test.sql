begin;
select no_plan();

insert into auth.users(id,aud,role,email)
select ('d1000000-0000-0000-0000-00000000000'||n)::uuid,'authenticated','authenticated','debts'||n||'@example.invalid'
  from generate_series(1,3) n;
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values
 ('d2000000-0000-0000-0000-000000000003','d1000000-0000-0000-0000-000000000003','totp','verified',now(),now());

-- Test helpers: "act_as(2)" signs in as person 2.
create function pg_temp.act_as(n integer) returns void language sql as
 $$select set_config('request.jwt.claim.sub','d1000000-0000-0000-0000-00000000000'||n,true)$$;
create function pg_temp.save(p_id uuid, p_amount numeric, p_direction text default 'OWED_TO_ME',
  p_person text default ' Ana ', p_currency text default 'EUR', p_due date default null, p_note text default '  ')
 returns uuid language sql as
 $$select public.save_debt(p_id,p_direction,p_person,p_currency,p_amount,'2026-12-01',p_due,p_note)$$;
create function pg_temp.debt() returns uuid language sql as $$select current_setting('test.debt')::uuid$$;
create function pg_temp.pay(p_amount numeric) returns uuid language sql as
 $$select public.record_debt_payment(pg_temp.debt(),p_amount,'2026-12-10')$$;
create function pg_temp.remaining() returns numeric language sql as
 $$select (public.list_debts()#>>'{0,remaining}')::numeric$$;

select ok(not has_table_privilege('authenticated','private.'||t,'select'),t||' is private')
  from unnest(array['debts','debt_payments','debt_people']) t;
select ok(not has_function_privilege('anon',p.oid,'execute'),'Anonymous users cannot call '||p.proname)
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
   ('list_debts','save_debt','delete_debt','record_debt_payment','delete_debt_payment');

set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
select pg_temp.act_as(1);
select is(public.list_debts(),'[]'::jsonb,'A new list is empty, even without a saved profile');
select set_config('test.debt',pg_temp.save(null,20)::text,true);
select is(public.list_debts()#>>'{0,person_name}','Ana','The name is trimmed');
select is(public.list_debts()#>>'{0,note}',null,'A blank note is not stored');

-- Payments
select set_config('test.payment',pg_temp.pay(10)::text,true);
select is(pg_temp.remaining(),10.0000,'Paying back 10 of 20 leaves 10');
select throws_ok('select pg_temp.pay(10.01)','23514',null,'A payment cannot exceed what is left');
select throws_ok('select pg_temp.pay(0)','22023',null,'A payment must be positive');
select throws_ok('select pg_temp.pay(1.00001)','22023',null,'A payment has at most four decimals');
select throws_ok('select pg_temp.save(pg_temp.debt(),9)','23514',null,'A debt cannot drop below what was paid');
select lives_ok('select pg_temp.pay(10)','The rest can be paid');
select is(pg_temp.remaining(),0.0000,'A paid debt stays in the list with nothing left');
select lives_ok($$select public.delete_debt_payment(pg_temp.debt(),current_setting('test.payment')::uuid)$$,
 'A payment can be removed');
select is(pg_temp.remaining(),10.0000,'Removing a payment restores the debt');
select throws_ok($$select public.delete_debt_payment(pg_temp.debt(),current_setting('test.payment')::uuid)$$,
 'P0002',null,'A payment cannot be removed twice');

-- Corrections and validation
select lives_ok($$select pg_temp.save(pg_temp.debt(),30,'I_OWE','Rui','USD','2026-12-31','Dinner')$$,'A debt can be corrected');
select is((public.list_debts()->0)-'id'-'person_id'-'payments',
 '{"direction":"I_OWE","person_name":"Rui","currency_code":"USD","amount":30.0000,"remaining":20.0000,
   "incurred_on":"2026-12-01","due_on":"2026-12-31","note":"Dinner"}'::jsonb,'Every detail is corrected');
select throws_ok($$select pg_temp.save(null,5,p_due=>'2026-11-30')$$,'22023',null,'It cannot be due before it started');
select throws_ok($$select pg_temp.save(null,5,p_person=>' ')$$,'22023',null,'A name is required');
select throws_ok($$select pg_temp.save(null,5,p_currency=>'eur')$$,'22023',null,'The currency is a three-letter code');
select throws_ok($$select pg_temp.save(null,5,p_direction=>'OTHER')$$,'22023',null,'The direction is known');
select throws_ok($$select pg_temp.save(null,5,p_note=>repeat('x',241))$$,'22023',null,'The note has a limit');
select throws_ok($$select pg_temp.save(null,null)$$,'22023',null,'The amount is required');

-- Nobody else
select pg_temp.act_as(2);
select is(public.list_debts(),'[]'::jsonb,'Another person does not see the debt');
select throws_ok('select pg_temp.save(pg_temp.debt(),50)','P0002',null,'Another person cannot change it');
select throws_ok('select pg_temp.pay(1)','P0002',null,'Another person cannot pay it');
select throws_ok('select public.delete_debt(pg_temp.debt())','P0002',null,'Another person cannot delete it');
select pg_temp.act_as(3);
select throws_ok('select public.list_debts()','42501',null,'A verified factor requires AAL2 to read');
select throws_ok('select pg_temp.save(null,5)','42501',null,'A verified factor requires AAL2 to write');
select set_config('request.jwt.claim.sub','',true);
select throws_ok('select public.list_debts()','42501',null,'A request without identity is refused');

-- Deleting
select pg_temp.act_as(1);
select set_config('test.second',pg_temp.save(null,7)::text,true);
select lives_ok($$select public.delete_debt(current_setting('test.second')::uuid)$$,'A debt can be deleted');
select is(jsonb_array_length(public.list_debts()),1,'Only that debt is gone');
select lives_ok($$select public.request_account_deletion('[]')$$,'The account can be deleted');
select throws_ok('select public.list_debts()','42501',null,'A leaving account has no access');
reset role;
select is((select count(*)::integer from private.debts)+(select count(*)::integer from private.debt_payments)
 +(select count(*)::integer from private.debt_people),0,
 'Asking to delete the account removes its people, debts and payments at once');

select * from finish();
rollback;
