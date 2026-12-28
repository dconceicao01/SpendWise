begin;
select no_plan();

insert into auth.users(id,aud,role,email)
select ('d3000000-0000-0000-0000-00000000000'||n)::uuid,'authenticated','authenticated','people'||n||'@example.invalid'
  from generate_series(1,3) n;
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values
 ('d4000000-0000-0000-0000-000000000003','d3000000-0000-0000-0000-000000000003','totp','verified',now(),now());

-- Test helpers: "act_as(2)" signs in as person 2.
create function pg_temp.act_as(n integer) returns void language sql as
 $$select set_config('request.jwt.claim.sub','d3000000-0000-0000-0000-00000000000'||n,true)$$;
create function pg_temp.debt(p_person text, p_amount numeric, p_on date, p_direction text default 'OWED_TO_ME',
  p_currency text default 'EUR', p_id uuid default null) returns uuid language sql as
 $$select public.save_debt(p_id,p_direction,p_person,p_currency,p_amount,p_on,null,null)$$;
create function pg_temp.person(p_name text default 'Ana') returns uuid language sql as
 $$select (item->>'id')::uuid from jsonb_array_elements(public.list_debt_people()) item where item->>'name'=p_name$$;
create function pg_temp.pay(p_amount numeric, p_direction text default 'OWED_TO_ME', p_currency text default 'EUR')
 returns uuid language sql as
 $$select public.record_debt_person_payment(current_setting('test.ana')::uuid,p_direction,p_currency,p_amount,'2026-12-20')$$;
-- What is left in every debt, oldest first, such as "0/15/5".
create function pg_temp.left_over() returns text language sql as
 $$select string_agg(trim_scale((item->>'remaining')::numeric)::text,'/' order by item->>'incurred_on')
     from jsonb_array_elements(public.list_debts()) item where item->>'currency_code'='EUR'$$;

select ok(not has_function_privilege('anon',p.oid,'execute'),'Anonymous users cannot call '||p.proname)
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
   ('list_debt_people','save_debt_person','delete_debt_person','record_debt_person_payment');

set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
select pg_temp.act_as(1);

-- The list of people
select is(public.list_debt_people(),'[]'::jsonb,'The list starts empty');
select lives_ok($$select public.save_debt_person(null,' Rui ')$$,'A person can be added without a debt');
select set_config('test.oldest',pg_temp.debt('Ana',20,'2026-12-01')::text,true);
select set_config('test.ana',pg_temp.person()::text,true);
select lives_ok($$select pg_temp.debt(' ANA ',15,'2026-12-02')$$,'The same name in capitals is accepted');
select is((select string_agg(item->>'name',',') from jsonb_array_elements(public.list_debt_people()) item),'Ana,Rui',
 'A debt adds its person once, whatever the capitals');
select throws_ok($$select public.save_debt_person(null,'ana')$$,'23505',null,'A person cannot be added twice');
select throws_ok($$select public.save_debt_person(current_setting('test.ana')::uuid,'RUI')$$,'23505',null,
 'A person cannot take the name of another');
select throws_ok($$select public.save_debt_person(null,'  ')$$,'22023',null,'A name is required');
select throws_ok($$select public.save_debt_person(null,repeat('x',81))$$,'22023',null,'A name has a limit');
select lives_ok($$select public.save_debt_person(current_setting('test.ana')::uuid,'Ana Lima')$$,'A person can be renamed');
select is(public.list_debts()#>>'{0,person_name}','Ana Lima','Their debts show the new name');
select lives_ok($$select public.save_debt_person(current_setting('test.ana')::uuid,'ana')$$,'Capitals can be corrected');
select public.save_debt_person(current_setting('test.ana')::uuid,'Ana');

-- One payment for everything: Ana owes 20 and 15, and is owed 5
select set_config('test.mine',pg_temp.debt('Ana',5,'2026-12-03','I_OWE')::text,true);
select pg_temp.debt('Ana',9,'2026-12-01','OWED_TO_ME','USD');
select throws_ok('select pg_temp.pay(30.01)','23514',null,'A payment cannot exceed the balance');
select throws_ok('select pg_temp.pay(0)','23514',null,'Zero is refused while someone owes');
select throws_ok('select pg_temp.pay(-1)','22023',null,'A payment cannot be negative');
select throws_ok('select pg_temp.pay(1.00001)','22023',null,'A payment has at most four decimals');
select throws_ok($$select pg_temp.pay(5,'I_OWE')$$,'23514',null,'The payment must come from who owes');
select throws_ok($$select pg_temp.pay(1,'OWED_TO_ME','GBP')$$,'23514',null,'There must be debts in the currency');
select lives_ok('select pg_temp.pay(25)','A partial payment is accepted');
select is(pg_temp.left_over(),'0/10/5','The oldest debt is covered first');
select lives_ok('select pg_temp.pay(5)','The rest of the balance can be paid');
select is(pg_temp.left_over(),'0/0/0','Paying the whole balance closes both sides');
select is((select (item->>'remaining')::numeric from jsonb_array_elements(public.list_debts()) item
  where item->>'currency_code'='USD'),9.0000,'Another currency is not touched');
select throws_ok('select pg_temp.pay(0)','23514',null,'There is nothing left to close');

-- Joint payments stay whole
select throws_ok($$select public.delete_debt(current_setting('test.oldest')::uuid)$$,'23514',null,
 'A debt in a joint payment cannot be deleted');
select throws_ok($$select pg_temp.debt('Rui',20,'2026-12-01',p_id=>current_setting('test.oldest')::uuid)$$,'23514',null,
 'It cannot move to another person');
select throws_ok($$select pg_temp.debt('Ana',20,'2026-12-01','I_OWE',p_id=>current_setting('test.oldest')::uuid)$$,'23514',null,
 'It cannot change sides');
select lives_ok($$select pg_temp.debt('Ana',21,'2026-12-01',p_id=>current_setting('test.oldest')::uuid)$$,
 'Its amount can still be corrected');
select pg_temp.debt('Ana',20,'2026-12-01',p_id=>current_setting('test.oldest')::uuid);
select lives_ok($$select public.delete_debt_payment(current_setting('test.mine')::uuid,
  (select (item#>>'{payments,0,id}')::uuid from jsonb_array_elements(public.list_debts()) item
    where item->>'id'=current_setting('test.mine')))$$,'Any part can be used to remove a joint payment');
select is(pg_temp.left_over(),'0/10/5','The whole payment is undone, and only that one');

select lives_ok('select pg_temp.pay(1)','A payment can cover only one debt');
select is((select count(*)::integer from jsonb_array_elements(public.list_debts()) item, jsonb_array_elements(item->'payments') part
  where part->>'amount'='1.0000' and part->>'joint_id' is null),1,'It is then an ordinary payment');
select pg_temp.debt('Ana',1,'2026-12-02');
select is(pg_temp.left_over() ~ '^0/(9/1|1/9)/5$',true,'Ana owes 10 again');

-- Both sides cancel out
select pg_temp.debt('Ana',5,'2026-12-04','I_OWE');
select is(pg_temp.left_over() ~ '^0/(9/1|1/9)/5/5$',true,'Each side has 10 left');
select lives_ok('select pg_temp.pay(0)','Equal sides can be closed without a payment');
select is(pg_temp.left_over(),'0/0/0/0/0','Nothing is left on either side');

-- Nobody else
select pg_temp.act_as(2);
select is(public.list_debt_people(),'[]'::jsonb,'Another person does not see the list');
select throws_ok($$select public.save_debt_person(current_setting('test.ana')::uuid,'X')$$,'P0002',null,'Nor rename anyone');
select throws_ok($$select public.delete_debt_person(current_setting('test.ana')::uuid)$$,'P0002',null,'Nor delete anyone');
select throws_ok('select pg_temp.pay(1)','P0002',null,'Nor record a payment');
select pg_temp.act_as(3);
select throws_ok('select public.list_debt_people()','42501',null,'A verified factor requires AAL2 to read');
select throws_ok($$select public.save_debt_person(null,'X')$$,'42501',null,'A verified factor requires AAL2 to write');
select throws_ok($$select public.delete_debt_person(current_setting('test.ana')::uuid)$$,'42501',null,'And to delete');
select throws_ok('select pg_temp.pay(1)','42501',null,'And to record a payment');

-- Deleting
select pg_temp.act_as(1);
select pg_temp.debt('Rui',3,'2026-12-05');
select lives_ok($$select public.delete_debt_person(current_setting('test.ana')::uuid)$$,'A person can be deleted');
select is(pg_temp.left_over(),'3','Their debts are deleted with them, and no others');
reset role;
select is((select count(*)::integer from private.debt_payments),0,'So are their payments');

select * from finish();
rollback;
