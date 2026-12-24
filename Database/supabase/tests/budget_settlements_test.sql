begin;
select no_plan();

insert into auth.users(id,aud,role,email,raw_user_meta_data)
select ('c1000000-0000-0000-0000-00000000000'||n)::uuid,'authenticated','authenticated','settle'||n||'@example.invalid',
       jsonb_build_object('full_name','Person '||n) from generate_series(1,5) n;
insert into public.budgets(id,name,budget_type,currency_code,owner_member_id) values
 ('c2000000-0000-0000-0000-000000000001','Flat','SHARED','EUR','c3000000-0000-0000-0000-000000000001'),
 ('c2000000-0000-0000-0000-000000000002','Mine','PERSONAL','EUR','c3000000-0000-0000-0000-000000000009');
-- 1 owner, 2 contributor, 3 contributor, 4 viewer. Person 5 is an outsider.
insert into public.budget_members(id,budget_id,user_id,role)
select ('c3000000-0000-0000-0000-00000000000'||n)::uuid,'c2000000-0000-0000-0000-000000000001',
       ('c1000000-0000-0000-0000-00000000000'||n)::uuid,
       (array['OWNER','CONTRIBUTOR','CONTRIBUTOR','VIEWER'])[n] from generate_series(1,4) n;
insert into public.budget_members(id,budget_id,user_id,role) values
 ('c3000000-0000-0000-0000-000000000009','c2000000-0000-0000-0000-000000000002','c1000000-0000-0000-0000-000000000001','OWNER');
insert into public.budget_periods(id,budget_id,starts_on,ends_on) values
 ('c4000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001',current_date-1,current_date+1);
insert into public.budget_categories(id,budget_id,name,created_by_member_id) values
 ('c5000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001','Rent','c3000000-0000-0000-0000-000000000001');
insert into public.expense_labels(id,budget_id,category_id,created_by_member_id,name) values
 ('c6000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001','c5000000-0000-0000-0000-000000000001','c3000000-0000-0000-0000-000000000001','Rent');

-- Test helpers: "m(2)" is member 2, "act_as(2)" signs in as person 2.
create function pg_temp.m(n integer) returns uuid language sql immutable as
 $$select ('c3000000-0000-0000-0000-00000000000'||n)::uuid$$;
create function pg_temp.act_as(n integer) returns void language sql as
 $$select set_config('request.jwt.claim.sub','c1000000-0000-0000-0000-00000000000'||n,true)$$;
create function pg_temp.shares(variadic v numeric[]) returns jsonb language sql as
 $$select jsonb_agg(jsonb_build_object('member_id',pg_temp.m(i::integer),'amount',a))
     from unnest(v) with ordinality as x(a,i) where a is not null$$;
create function pg_temp.spend(p_amount numeric, p_payer integer, p_shares jsonb) returns uuid language sql as
 $$select public.record_shared_expense('c2000000-0000-0000-0000-000000000001','c4000000-0000-0000-0000-000000000001',
   'c5000000-0000-0000-0000-000000000001','c6000000-0000-0000-0000-000000000001',p_amount,current_date,'Rent',
   'NOT_REQUESTED',null,pg_temp.m(p_payer),p_shares)$$;
create function pg_temp.balances() returns numeric[] language sql as
 $$select array_agg((x->>'balance')::numeric order by x->>'member_id') from jsonb_array_elements(
   public.get_budget_settlement('c2000000-0000-0000-0000-000000000001')->'members') x$$;
create function pg_temp.pay(p_from integer, p_to integer, p_amount numeric) returns uuid language sql as
 $$select public.record_budget_settlement('c2000000-0000-0000-0000-000000000001',pg_temp.m(p_from),pg_temp.m(p_to),p_amount)$$;

select ok(not has_table_privilege('authenticated','private.'||t,'select'),t||' is private')
  from unnest(array['expense_payments','expense_shares','budget_settlements']) t;
select ok(not has_function_privilege('anon',p.oid,'execute'),'Anonymous users cannot call '||p.proname)
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('get_budget_settlement',
   'list_expense_payments','set_expense_payment','record_shared_expense','record_budget_settlement','void_budget_settlement');
select ok(not has_function_privilege('authenticated','private.budget_member_balances(uuid)','execute'),
 'Clients cannot read balances around the membership check');

set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);

-- An expense without a payer comes out of the shared pot.
select pg_temp.act_as(1);
select lives_ok($$select public.record_expense('c2000000-0000-0000-0000-000000000001','c4000000-0000-0000-0000-000000000001',
 'c5000000-0000-0000-0000-000000000001','c6000000-0000-0000-0000-000000000001',500,current_date)$$,'The previous way of recording still works');
select is(pg_temp.balances(),array[0,0,0,0]::numeric[],'An expense from the shared pot creates no debt');
select is(public.get_budget_settlement('c2000000-0000-0000-0000-000000000001')->>'in_use','false','Nothing is split yet');

-- Person 1 pays 100 for three people.
select set_config('test.rent',pg_temp.spend(100,1,pg_temp.shares(33.34,33.33,33.33))::text,true);
select is(pg_temp.balances(),array[66.66,-33.33,-33.33,0]::numeric[],'The payer is owed what the others have to pay');
select is(public.get_budget_settlement('c2000000-0000-0000-0000-000000000001')->'members'->1->>'display_name','Person 2','Members are named');
select is(jsonb_array_length(public.list_expense_payments('c2000000-0000-0000-0000-000000000001',
 'c4000000-0000-0000-0000-000000000001')->'payments'),1,'Only split expenses are listed');

-- Invalid splits leave nothing behind.
select throws_ok($$select pg_temp.spend(10,1,pg_temp.shares(5,4))$$,'22023',null,'Shares must add up');
select throws_ok($$select pg_temp.spend(10,1,pg_temp.shares(11,-1))$$,'22023',null,'Shares cannot be negative');
select throws_ok($$select pg_temp.spend(10,1,pg_temp.shares(5)||pg_temp.shares(5))$$,'22023',null,'A member has one share');
select throws_ok($$select pg_temp.spend(10,1,null)$$,'22023',null,'Shares are required');
select throws_ok($$select pg_temp.spend(10,9,pg_temp.shares(10))$$,'22023',null,'The payer must be in this budget');
select is((select count(*)::integer from public.expense_entries where budget_id='c2000000-0000-0000-0000-000000000001'),2,
 'A refused split does not leave an expense without a payer');
select throws_ok($$select public.get_budget_settlement('c2000000-0000-0000-0000-000000000002')$$,'22023',null,'Personal budgets have no balances');

-- Access.
select pg_temp.act_as(5);
select throws_ok($$select pg_temp.balances()$$,'42501',null,'Outsiders cannot read balances');
select throws_ok($$select public.list_expense_payments('c2000000-0000-0000-0000-000000000001','c4000000-0000-0000-0000-000000000001')$$,
 '42501',null,'Outsiders cannot read who paid');
select throws_ok($$select pg_temp.pay(2,1,1)$$,'42501',null,'Outsiders cannot settle up');
select pg_temp.act_as(4);
select is(pg_temp.balances(),array[66.66,-33.33,-33.33,0]::numeric[],'Viewers can read balances');
select throws_ok($$select pg_temp.pay(2,1,1)$$,'42501',null,'Viewers cannot settle up');
select pg_temp.act_as(2);
select throws_ok($$select public.set_expense_payment('c2000000-0000-0000-0000-000000000001',current_setting('test.rent')::uuid,null,null)$$,
 '42501',null,'Only the author or the owner changes who paid');
select throws_ok($$select pg_temp.pay(3,1,1)$$,'42501',null,'Contributors cannot settle for other people');

-- Settling up.
select throws_ok($$select pg_temp.pay(2,1,33.34)$$,'23514',null,'A payment cannot exceed the debt');
select throws_ok($$select pg_temp.pay(1,2,1)$$,'23514',null,'Someone who is owed has nothing to pay');
select throws_ok($$select pg_temp.pay(2,3,1)$$,'23514',null,'Someone who owes cannot be paid back');
select set_config('test.payment',pg_temp.pay(2,1,33.33)::text,true);
select is(pg_temp.balances(),array[33.33,0,-33.33,0]::numeric[],'A payment settles the debt');
select pg_temp.act_as(3);
select throws_ok($$select public.void_budget_settlement('c2000000-0000-0000-0000-000000000001',current_setting('test.payment')::uuid)$$,
 '42501',null,'Another member cannot undo the payment');
select pg_temp.act_as(2);
select lives_ok($$select public.void_budget_settlement('c2000000-0000-0000-0000-000000000001',current_setting('test.payment')::uuid)$$,'Its author can undo it');
select is(pg_temp.balances(),array[66.66,-33.33,-33.33,0]::numeric[],'Undoing restores the balances');
select isnt(public.get_budget_settlement('c2000000-0000-0000-0000-000000000001')#>>'{settlements,0,voided_at}',null,'The undone payment stays in the history');

-- Changing who paid, and correcting the amount.
select pg_temp.act_as(1);
select lives_ok($$select public.set_expense_payment('c2000000-0000-0000-0000-000000000001',current_setting('test.rent')::uuid,
 pg_temp.m(2),pg_temp.shares(40,60))$$,'The owner can change who paid and the shares');
select is(pg_temp.balances(),array[-40,40,0,0]::numeric[],'The new split replaces the old one');
select lives_ok($$select public.record_budget_adjustment('c2000000-0000-0000-0000-000000000001','c4000000-0000-0000-0000-000000000001',
 'c5000000-0000-0000-0000-000000000001',50,'Wrong amount',current_date,current_setting('test.rent')::uuid)$$,'The expense is corrected to half');
select is(pg_temp.balances(),array[-20,20,0,0]::numeric[],'A correction changes the shares in proportion');

-- People who leave keep their part of the shared history.
reset role;
update public.budget_members set removed_at=now(),user_id=null where id=pg_temp.m(2);
set local role authenticated;
select is(pg_temp.balances(),array[-20,20,0,0]::numeric[],'A former member keeps the balance');
select is(public.get_budget_settlement('c2000000-0000-0000-0000-000000000001')#>>'{members,1,display_name}',null,'A deleted account has no name');
select throws_ok($$select public.set_expense_payment('c2000000-0000-0000-0000-000000000001',current_setting('test.rent')::uuid,
 pg_temp.m(2),pg_temp.shares(50,50))$$,'22023',null,'A new split uses the corrected amount');
select throws_ok($$select pg_temp.spend(10,1,pg_temp.shares(5,5))$$,'22023',null,'New expenses cannot include people who left');
select lives_ok($$select public.set_expense_payment('c2000000-0000-0000-0000-000000000001',current_setting('test.rent')::uuid,
 pg_temp.m(2),pg_temp.shares(25,25))$$,'An old expense can still be fixed');
select lives_ok($$select pg_temp.pay(1,2,25)$$,'A former member can be paid back');
select is(pg_temp.balances(),array[0,0,0,0]::numeric[],'Everyone is settled');

-- Two-factor accounts need the second step.
reset role;
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values
 ('c7000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001','totp','verified',now(),now());
set local role authenticated;
select throws_ok($$select pg_temp.balances()$$,'42501',null,'Balances require the second factor');
select * from finish();
rollback;
