begin;
select no_plan();

insert into auth.users(id,aud,role,email) values
 ('a1000000-0000-0000-0000-000000000001','authenticated','authenticated','trip-owner@example.invalid'),
 ('a1000000-0000-0000-0000-000000000002','authenticated','authenticated','trip-member@example.invalid'),
 ('a1000000-0000-0000-0000-000000000003','authenticated','authenticated','trip-outsider@example.invalid');
insert into public.profiles(user_id,full_name) values
 ('a1000000-0000-0000-0000-000000000001','Owner'),
 ('a1000000-0000-0000-0000-000000000002','Member'),
 ('a1000000-0000-0000-0000-000000000003','Outsider')
 on conflict(user_id) do nothing;
insert into public.budgets(id,name,budget_type,currency_code,owner_member_id) values
 ('a2000000-0000-0000-0000-000000000001','Trip budget','PERSONAL','EUR','a3000000-0000-0000-0000-000000000001');
insert into public.budget_members(id,budget_id,user_id,role) values
 ('a3000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001','OWNER');
insert into public.budget_periods(id,budget_id,starts_on,ends_on) values
 ('a4000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001',current_date-1,current_date+1);
insert into public.budget_categories(id,budget_id,name,created_by_member_id) values
 ('a5000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','Travel','a3000000-0000-0000-0000-000000000001');
insert into public.expense_labels(id,budget_id,category_id,created_by_member_id,name,is_system) values
 ('a6000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001',
  'a5000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001','Travel',false);

select ok(not has_table_privilege('authenticated','private.trips','select'),'Trip tables are private');
select ok(not has_function_privilege('anon','public.trip_operation(text,jsonb)','execute'),'Anonymous users cannot call trip operations');
select ok(not has_function_privilege('authenticated','private.sync_trip_expense(uuid,uuid)','execute'),'Clients cannot directly synchronize');
set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000001',true);
select set_config('test.trip',public.trip_operation('create','{"name":"Holiday","currency":"EUR"}')->>'id',true);
select set_config('test.owner',public.trip_operation('get',jsonb_build_object('tripId',current_setting('test.trip')))->'members'->0->>'id',true);
select set_config('test.invite',public.trip_operation('invite',jsonb_build_object('tripId',current_setting('test.trip')))->>'token',true);
select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000003',true);
select throws_ok($$select public.trip_operation('get',jsonb_build_object('tripId',current_setting('test.trip')))$$,
 '42501',null,'Outsiders cannot read trips');
select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000002',true);
select lives_ok($$select public.trip_operation('accept',jsonb_build_object('token',current_setting('test.invite')))$$,'Member accepts one-time invite');
select throws_ok($$select public.trip_operation('accept',jsonb_build_object('token',current_setting('test.invite')))$$,
 '22023',null,'Invitation cannot be reused');
select set_config('test.member', (select x->>'id' from jsonb_array_elements(public.trip_operation('get',
 jsonb_build_object('tripId',current_setting('test.trip')))->'members') x where x->>'role'='MEMBER'),true);
select throws_ok($$select public.trip_operation('invite',jsonb_build_object('tripId',current_setting('test.trip')))$$,
 '42501',null,'Only owner can invite');
select set_config('test.expense',public.trip_operation('saveExpense',jsonb_build_object(
 'tripId',current_setting('test.trip'),'paidBy',current_setting('test.owner'),
 'date',current_date,'category','Hotel','description','Stay','amount',120,
 'shares',jsonb_build_array(jsonb_build_object('memberId',current_setting('test.owner'),'amount',60),
                            jsonb_build_object('memberId',current_setting('test.member'),'amount',60))))->>'id',true);
select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000001',true);
select lives_ok($$select public.trip_operation('link',jsonb_build_object('tripId',current_setting('test.trip'),
 'budgetId','a2000000-0000-0000-0000-000000000001','categoryId','a5000000-0000-0000-0000-000000000001',
 'labelId','a6000000-0000-0000-0000-000000000001'))$$,'Owner explicitly links their personal budget');
reset role;
select is((select sum(amount) from public.expense_entries where budget_id='a2000000-0000-0000-0000-000000000001'),
 60::numeric,'Personal budget receives only the owner share');
set local role authenticated;
select lives_ok($$select public.trip_operation('saveExpense',jsonb_build_object(
 'tripId',current_setting('test.trip'),'expenseId',current_setting('test.expense'),
 'paidBy',current_setting('test.owner'),'date',current_date,'category','Hotel','description','Stay','amount',100,
 'shares',jsonb_build_array(jsonb_build_object('memberId',current_setting('test.owner'),'amount',50),
                            jsonb_build_object('memberId',current_setting('test.member'),'amount',50))))$$,'Owner corrects expense');
reset role;
select is((select sum(amount_delta) from public.budget_adjustments where budget_id='a2000000-0000-0000-0000-000000000001'),
 10::numeric,'Correction returns the difference in the original period');
select is((select count(*)::integer from public.expense_entries where budget_id='a2000000-0000-0000-0000-000000000001'),
 1,'Correction does not duplicate the original expense');
select is((select count(*)::integer from public.budget_adjustments a join public.expense_entries e on e.id=a.corrected_expense_entry_id
 where a.period_id=e.period_id and a.occurred_on=e.spent_on and a.budget_id='a2000000-0000-0000-0000-000000000001'),
 1,'Correction keeps original date and period');
select * from finish();
rollback;
