begin;
select plan(19);

insert into auth.users (id, aud, role, email) values
    ('d0000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'savings-owner@example.invalid'),
    ('d0000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'savings-viewer@example.invalid');
insert into public.budgets (id, name, budget_type, currency_code, owner_member_id) values
    ('d1000000-0000-0000-0000-000000000001', 'Savings test', 'SHARED', 'EUR', 'd2000000-0000-0000-0000-000000000001');
insert into public.budget_members (id, budget_id, user_id, role) values
    ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'OWNER'),
    ('d2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000002', 'VIEWER');
insert into public.budget_periods (id, budget_id, starts_on, ends_on) values
    ('d3000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', current_date - 10, current_date - 1);
insert into public.budget_categories (id, budget_id, name, created_by_member_id) values
    ('d4000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Geral', 'd2000000-0000-0000-0000-000000000001');
insert into public.budget_allocation_sets (id, budget_id, version, status, created_by_member_id) values
    ('d5000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 1, 'DRAFT', 'd2000000-0000-0000-0000-000000000001');
insert into public.budget_allocation_items (budget_id, allocation_set_id, category_id, percentage_basis_points) values
    ('d1000000-0000-0000-0000-000000000001', 'd5000000-0000-0000-0000-000000000001', 'd4000000-0000-0000-0000-000000000001', 10000);

select ok(not has_table_privilege('anon', 'public.savings_goals', 'select'), 'Anonymous role has no savings-goal access');
select ok(has_table_privilege('authenticated', 'public.savings_goals', 'select'), 'Authenticated members can read goals subject to RLS');
select ok(not has_function_privilege('authenticated', 'private.reconcile_savings_reservations(uuid)', 'execute'), 'Clients cannot execute the automatic reservation routine');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-0000-0000-000000000001', true);
select lives_ok($$select public.activate_budget_allocation_set('d1000000-0000-0000-0000-000000000001', 'd5000000-0000-0000-0000-000000000001')$$, 'Owner can activate the test allocation');
select lives_ok($$select public.record_income('d1000000-0000-0000-0000-000000000001', 'd3000000-0000-0000-0000-000000000001', 100, current_date - 2)$$, 'Owner can record virtual income for the closed period');
select lives_ok($$insert into public.savings_goals (budget_id, name, target_amount, automatic_percentage) values ('d1000000-0000-0000-0000-000000000001', 'Férias', 500, 30)$$, 'Owner can create an automatic savings goal');
select throws_ok($$insert into public.savings_goals (budget_id, name, target_amount, automatic_percentage) values ('d1000000-0000-0000-0000-000000000001', 'Reserva', 500, 71)$$, '23514', null, 'Automatic goal percentages cannot exceed 100 percent');
select lives_ok($$insert into public.savings_goal_reservations (budget_id, goal_id, period_id, reservation_type, amount) select g.budget_id, g.id, 'd3000000-0000-0000-0000-000000000001', 'MANUAL', 20 from public.savings_goals g where g.name = 'Férias'$$, 'Owner can reserve a one-off amount from unspent funds');
select is((select count(*)::integer from public.savings_goal_reservations where reservation_type = 'AUTOMATIC'), 0, 'New goals do not create reservations in older periods');
select throws_ok($$insert into public.savings_goal_reservations (budget_id, goal_id, period_id, reservation_type, amount) select g.budget_id, g.id, 'd3000000-0000-0000-0000-000000000001', 'MANUAL', 81 from public.savings_goals g where g.name = 'Férias'$$, '23514', null, 'A reservation cannot exceed the remaining amount available in the period');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.savings_goals where budget_id = 'd1000000-0000-0000-0000-000000000001'), 1, 'Viewer can read shared goals');
select throws_ok($$insert into public.savings_goals (budget_id, name, target_amount, automatic_percentage) values ('d1000000-0000-0000-0000-000000000001', 'Viewer goal', 5, 5)$$, '42501', null, 'Viewer cannot create savings goals');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-0000-0000-000000000001', true);
select lives_ok($$insert into public.savings_goals (budget_id, name, target_amount, automatic_percentage) values ('d1000000-0000-0000-0000-000000000001', 'Sem limite', null, 5)$$, 'A goal can have no target amount');
select throws_ok($$insert into public.savings_goals (budget_id, name, target_amount, automatic_percentage) values ('d1000000-0000-0000-0000-000000000001', 'Sem percentagem', 100, null)$$, '23514', null, 'New goals require a percentage');
reset role;
-- Simulate goals already in force when this historical period began.
update private.savings_goal_versions set effective_on = current_date - 10
 where budget_id = 'd1000000-0000-0000-0000-000000000001';
select lives_ok($$select private.reconcile_savings_reservations('d1000000-0000-0000-0000-000000000001')$$, 'Open-ended goals can be reconciled');
select is((select r.amount from public.savings_goal_reservations r join public.savings_goals g on g.id = r.goal_id where g.name = 'Férias' and r.reservation_type = 'AUTOMATIC'), 24::numeric, 'Automatic percentage uses the remainder after manual reservations');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-0000-0000-000000000001', true);
select lives_ok($$update public.savings_goals set automatic_percentage = 20 where name = 'Férias'$$, 'Owner can change a future percentage');
reset role;
select is((select r.percentage_snapshot from public.savings_goal_reservations r join public.savings_goals g on g.id = r.goal_id where g.name = 'Férias' and r.reservation_type = 'AUTOMATIC'), 30::numeric, 'Closed period retains its original percentage');
select is((select r.amount from public.savings_goal_reservations r join public.savings_goals g on g.id = r.goal_id where g.name = 'Sem limite' and r.reservation_type = 'AUTOMATIC'), 4::numeric, 'Open-ended goal receives its percentage without a target cap');
select * from finish();
rollback;
