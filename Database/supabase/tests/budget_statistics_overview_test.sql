begin;
select no_plan();

insert into auth.users(id,aud,role,email) values
 ('d1000000-0000-0000-0000-000000000001','authenticated','authenticated','overview-owner@example.invalid'),
 ('d1000000-0000-0000-0000-000000000002','authenticated','authenticated','overview-outsider@example.invalid');
insert into public.budgets(id,name,budget_type,currency_code,owner_member_id) values
 ('d2000000-0000-0000-0000-000000000001','Home','PERSONAL','EUR','d3000000-0000-0000-0000-000000000001');
insert into public.budget_members(id,budget_id,user_id,role) values
 ('d3000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001','OWNER');
-- Nine months: January to September 2026.
insert into public.budget_periods(id,budget_id,starts_on,ends_on)
select ('d4000000-0000-0000-0000-00000000000'||n)::uuid,'d2000000-0000-0000-0000-000000000001',
       make_date(2026,n,1),(make_date(2026,n,1)+interval '1 month -1 day')::date from generate_series(1,9) n;
insert into public.budget_categories(id,budget_id,name,created_by_member_id) values
 ('d5000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','Home','d3000000-0000-0000-0000-000000000001'),
 ('d5000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000001','Food','d3000000-0000-0000-0000-000000000001');
insert into public.expense_labels(id,budget_id,category_id,created_by_member_id,name) values
 ('d6000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','Rent'),
 ('d6000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000002','d3000000-0000-0000-0000-000000000001','Groceries');
insert into public.expense_schedules(id,budget_id,category_id,label_id,created_by_member_id,amount,frequency,start_date,next_occurrence_on) values
 ('d7000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','d5000000-0000-0000-0000-000000000001','d6000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001',500,'MONTHLY','2026-08-01','2026-10-01');

create function pg_temp.spend(p_id integer, p_on date, p_kind integer, p_amount numeric, p_fixed boolean default false)
returns void language sql as $$
 insert into public.expense_entries(id,budget_id,period_id,category_id,label_id,recorded_by_member_id,amount,spent_on,description,schedule_id,scheduled_for)
 values (('d8000000-0000-0000-0000-00000000000'||p_id)::uuid,'d2000000-0000-0000-0000-000000000001',
  ('d4000000-0000-0000-0000-00000000000'||extract(month from p_on))::uuid,
  ('d5000000-0000-0000-0000-00000000000'||p_kind)::uuid,('d6000000-0000-0000-0000-00000000000'||p_kind)::uuid,
  'd3000000-0000-0000-0000-000000000001',p_amount,p_on,'Expense '||p_id,
  case when p_fixed then 'd7000000-0000-0000-0000-000000000001'::uuid end, case when p_fixed then p_on end)$$;
select pg_temp.spend(1,'2026-08-01',1,500,true);
select pg_temp.spend(2,'2026-08-10',2,40);
select pg_temp.spend(3,'2026-08-11',2,60);
select pg_temp.spend(4,'2026-09-01',1,500,true);
select pg_temp.spend(5,'2026-09-02',2,30);
select pg_temp.spend(6,'2026-09-03',2,20);
select pg_temp.spend(7,'2026-09-10',2,15);
select pg_temp.spend(8,'2026-09-10',2,10);
select pg_temp.spend(9,'2026-09-20',2,99);
-- Expense 5 really cost 5, and 7 was given to the category.
insert into public.budget_adjustments(budget_id,period_id,category_id,corrected_expense_entry_id,recorded_by_member_id,amount_delta,reason,occurred_on) values
 ('d2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000009','d5000000-0000-0000-0000-000000000002','d8000000-0000-0000-0000-000000000005','d3000000-0000-0000-0000-000000000001',25,'Refund','2026-09-02'),
 ('d2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000009','d5000000-0000-0000-0000-000000000002',null,'d3000000-0000-0000-0000-000000000001',7,'Extra','2026-09-02');

create function pg_temp.overview(p_month integer, p_today date) returns jsonb language sql as
 $$select public.budget_statistics_overview('d2000000-0000-0000-0000-000000000001',('d4000000-0000-0000-0000-00000000000'||p_month)::uuid,p_today)$$;
create function pg_temp.to_day(p jsonb, p_position integer) returns jsonb language sql as
 $$select jsonb_agg(jsonb_build_array(x->>'label_name',(x->>'amount')::numeric::integer,(x->>'amount_to_day')::numeric::integer,x->'is_fixed'))
     from jsonb_array_elements(p->'periods'->p_position->'spending') x$$;

select ok(not has_function_privilege('anon','public.budget_statistics_overview(uuid,uuid,date)','execute'),
 'Anonymous users cannot read statistics');

set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
select set_config('request.jwt.claim.sub','d1000000-0000-0000-0000-000000000002',true);
select is(pg_temp.overview(9,'2026-09-10'),'{"elapsed_days":null,"periods":[]}'::jsonb,'Outsiders get nothing');

select set_config('request.jwt.claim.sub','d1000000-0000-0000-0000-000000000001',true);
select is((select jsonb_agg(x->>'starts_on') from jsonb_array_elements(pg_temp.overview(9,'2026-09-10')->'periods') x),
 '["2026-03-01","2026-04-01","2026-05-01","2026-06-01","2026-07-01","2026-08-01","2026-09-01"]'::jsonb,
 'Returns the period and the six before it, oldest first');
select is(pg_temp.overview(9,'2026-09-10')->'elapsed_days','10'::jsonb,'Counts today as a day of the period');
select is(pg_temp.to_day(pg_temp.overview(9,'2026-09-10'),5),'[["Rent",500,500,true],["Groceries",100,40,false]]'::jsonb,
 'The period before is also counted up to the same day');
select is(pg_temp.to_day(pg_temp.overview(9,'2026-09-10'),6),'[["Rent",500,500,true],["Groceries",149,50,false]]'::jsonb,
 'Later expenses are not in the amount to day, and corrections are applied');
select is((pg_temp.overview(9,'2026-09-10')#>>'{periods,6,expense}')::numeric,649::numeric,'The total has every expense');
select is((pg_temp.overview(9,'2026-09-10')#>>'{periods,6,adjustment}')::numeric,7::numeric,'Corrections are not counted as adjustments');
select is((select jsonb_agg(x->>'description') from jsonb_array_elements(pg_temp.overview(9,'2026-09-10')#>'{periods,6,biggest}') x),
 '["Expense 6","Expense 7","Expense 8"]'::jsonb,'The biggest leave out fixed costs and future expenses, at corrected amounts');
select is(pg_temp.to_day(pg_temp.overview(8,'2026-09-10'),6),'[["Rent",500,500,true],["Groceries",100,100,false]]'::jsonb,
 'Without a period going on, everything is counted');
select is((select jsonb_agg(x->>'description') from jsonb_array_elements(pg_temp.overview(9,'2026-09-05')#>'{periods,5,biggest}') x),
 '["Expense 3","Expense 2"]'::jsonb,'A finished period has all of its biggest expenses');
select is(jsonb_array_length(pg_temp.overview(1,'2026-09-10')->'periods'),1,'The first period has none before it');

reset role;
select * from finish();
rollback;
