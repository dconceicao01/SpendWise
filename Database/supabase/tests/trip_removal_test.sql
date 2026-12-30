-- Deleting, archiving and leaving a trip, and deleting one of its expenses.
begin;
select no_plan();

create function pg_temp.act_as(p_user int) returns void language sql as $$
    select set_config('request.jwt.claim.sub', 'c1000000-0000-0000-0000-00000000000' || p_user, true);
$$;
create function pg_temp.trip(p_name text) returns uuid language sql security definer as $$
    select id from private.trips where name = p_name;
$$;
create function pg_temp.member(p_trip text, p_user int) returns uuid language sql security definer as $$
    select m.id from private.trip_members m join private.trips t on t.id = m.trip_id
     where t.name = p_trip and m.user_id = ('c1000000-0000-0000-0000-00000000000' || p_user)::uuid
     order by m.removed_at nulls first limit 1;
$$;
create function pg_temp.op(p_action text, p_trip text, p_more jsonb default '{}') returns jsonb language sql as $$
    select public.trip_operation(p_action, jsonb_build_object('tripId', pg_temp.trip(p_trip)) || p_more);
$$;
create function pg_temp.join_trip(p_trip text, p_owner int, p_user int) returns void language plpgsql as $$
declare v_token text;
begin
    perform pg_temp.act_as(p_owner);
    v_token := pg_temp.op('invite', p_trip)->>'token';
    perform pg_temp.act_as(p_user);
    perform public.trip_operation('accept', jsonb_build_object('token', v_token));
end;
$$;
-- Paid by p_payer, with p_mine of the 100 for user 1 and the rest for user 2.
create function pg_temp.spend(p_trip text, p_payer int, p_mine numeric default 50) returns uuid language sql as $$
    select (pg_temp.op('saveExpense', p_trip, jsonb_build_object(
        'paidBy', pg_temp.member(p_trip, p_payer), 'date', current_date, 'category', 'Hotel',
        'description', 'Stay', 'amount', 100, 'shares', jsonb_build_array(
            jsonb_build_object('memberId', pg_temp.member(p_trip, 1), 'amount', p_mine),
            jsonb_build_object('memberId', pg_temp.member(p_trip, 2), 'amount', 100 - p_mine))))->>'id')::uuid;
$$;

insert into auth.users (id, aud, role, email)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'authenticated', 'authenticated',
       'removal-' || n || '@example.invalid' from generate_series(1, 3) n;
insert into public.profiles (user_id, full_name)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Traveller ' || n from generate_series(1, 3) n
on conflict (user_id) do nothing;
insert into public.budgets (id, name, budget_type, currency_code, owner_member_id) values
 ('c2000000-0000-0000-0000-000000000001', 'Removal', 'PERSONAL', 'EUR', 'c3000000-0000-0000-0000-000000000001');
insert into public.budget_members (id, budget_id, user_id, role) values
 ('c3000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001',
  'c1000000-0000-0000-0000-000000000001', 'OWNER');
insert into public.budget_periods (budget_id, starts_on, ends_on) values
 ('c2000000-0000-0000-0000-000000000001', current_date - 1, current_date + 1);
insert into public.budget_categories (id, budget_id, name, created_by_member_id) values
 ('c5000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'Travel',
  'c3000000-0000-0000-0000-000000000001');
insert into public.expense_labels (id, budget_id, category_id, created_by_member_id, name) values
 ('c6000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001',
  'c5000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000001', 'Travel');

select ok(not has_function_privilege('anon', 'private.manage_trip(text,jsonb)', 'execute'),
    'Anonymous users cannot manage trips');
select ok(not has_function_privilege('authenticated', 'private.trip_can_delete(uuid,uuid)', 'execute'),
    'Clients cannot ask about trips of other people');

set local role authenticated;
select pg_temp.act_as(1);
select public.trip_operation('create', jsonb_build_object('name', n, 'currency', 'EUR'))
  from unnest(array['Solo', 'Shared', 'Empty', 'Left']) n;

-- A trip on their own, copied to a budget.
select pg_temp.op('saveExpense', 'Solo', jsonb_build_object('paidBy', pg_temp.member('Solo', 1),
    'date', current_date, 'category', 'Hotel', 'description', 'Alone', 'amount', 30, 'shares',
    jsonb_build_array(jsonb_build_object('memberId', pg_temp.member('Solo', 1), 'amount', 30))));
select pg_temp.op('link', 'Solo', '{"budgetId":"c2000000-0000-0000-0000-000000000001",
    "categoryId":"c5000000-0000-0000-0000-000000000001","labelId":"c6000000-0000-0000-0000-000000000001"}');
select is(pg_temp.op('get', 'Solo')->'canDelete', 'true'::jsonb, 'A trip without other people can be deleted');
select pg_temp.act_as(2);
select throws_ok($$select pg_temp.op('delete', 'Solo')$$, '42501', null, 'Outsiders cannot delete a trip');
select throws_ok($$select pg_temp.op('archive', 'Solo')$$, '42501', null, 'Outsiders cannot archive a trip');
select pg_temp.act_as(1);
select lives_ok($$select pg_temp.op('delete', 'Solo')$$, 'The owner deletes a trip with expenses and a budget');
select is(pg_temp.trip('Solo'), null, 'The trip is gone');
reset role;
select is((select sum(amount) from public.expense_entries where budget_id = 'c2000000-0000-0000-0000-000000000001'),
    30::numeric, 'The expense stays in the budget');
set local role authenticated;

-- Joining without records does not stop the owner; records do.
select pg_temp.join_trip('Empty', 1, 2);
select throws_ok($$select pg_temp.op('delete', 'Empty')$$, '42501', null, 'Members cannot delete a trip');
select pg_temp.act_as(1);
select pg_temp.spend('Empty', 1, 100);
select lives_ok($$select pg_temp.op('delete', 'Empty')$$, 'A member with a share of zero has no records');

select pg_temp.join_trip('Shared', 1, 2);
select pg_temp.join_trip('Shared', 1, 3);
select pg_temp.act_as(1);
select set_config('test.expense', pg_temp.spend('Shared', 1)::text, true);
select is(pg_temp.op('get', 'Shared')->'canDelete', 'false'::jsonb, 'A trip with records of others cannot be deleted');
select throws_ok($$select pg_temp.op('delete', 'Shared')$$, '22023', null, 'The database refuses it too');

-- Archived: nothing new, but what is owed can still be settled.
select set_config('test.token', pg_temp.op('invite', 'Shared')->>'token', true);
select pg_temp.act_as(2);
select throws_ok($$select pg_temp.op('archive', 'Shared')$$, '42501', null, 'Members cannot archive');
select pg_temp.act_as(1);
select lives_ok($$select pg_temp.op('archive', 'Shared')$$, 'The owner archives');
select pg_temp.act_as(2);
select ok((select x->>'archivedAt' is not null from jsonb_array_elements(public.trip_operation('list', '{}')) x
    where x->>'name' = 'Shared'), 'It is archived for the other members');
select throws_ok($$select pg_temp.spend('Shared', 2)$$, '22023', null, 'No new expenses');
select throws_ok($$select pg_temp.op('setDates', 'Shared')$$, '22023', 'The trip is archived', 'No new dates');
select throws_ok($$select pg_temp.op('restore', 'Shared')$$, '42501', null, 'Members cannot restore');
select pg_temp.act_as(1);
select throws_ok($$select pg_temp.op('invite', 'Shared')$$, '22023', 'The trip is archived', 'No new invitations');
select throws_ok($$select pg_temp.op('deleteExpense', 'Shared',
    jsonb_build_object('expenseId', current_setting('test.expense')))$$, '22023', 'The trip is archived',
    'Expenses stay as they were');
reset role;
insert into auth.users (id, aud, role, email) values
 ('c1000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'removal-4@example.invalid');
insert into public.profiles (user_id, full_name) values
 ('c1000000-0000-0000-0000-000000000004', 'Late') on conflict (user_id) do nothing;
set local role authenticated;
select pg_temp.act_as(4);
select throws_ok($$select public.trip_operation('accept', jsonb_build_object('token', current_setting('test.token')))$$,
    '22023', 'The trip is archived', 'Nobody joins an archived trip');

-- Leaving.
select pg_temp.act_as(2);
select throws_ok($$select pg_temp.op('leave', 'Shared')$$, '22023', null, 'Who owes cannot leave');
select lives_ok($$select pg_temp.op('settle', 'Shared', jsonb_build_object('from', pg_temp.member('Shared', 2),
    'to', pg_temp.member('Shared', 1), 'amount', 50))$$, 'An archived trip can be settled');
select lives_ok($$select pg_temp.op('leave', 'Shared')$$, 'Who is settled leaves');
select throws_ok($$select pg_temp.op('get', 'Shared')$$, '42501', null, 'Who left no longer sees the trip');
select pg_temp.act_as(1);
select throws_ok($$select pg_temp.op('leave', 'Shared')$$, '22023', null, 'The owner cannot leave');
select lives_ok($$select pg_temp.op('restore', 'Shared')$$, 'The owner restores');
select is(pg_temp.op('get', 'Shared')->'canDelete', 'false'::jsonb, 'Records of who left still count');
select throws_ok($$select pg_temp.op('deleteExpense', 'Shared',
    jsonb_build_object('expenseId', current_setting('test.expense')))$$, '22023', null,
    'An expense with someone who left cannot be deleted');
select throws_ok($$select pg_temp.op('saveExpense', 'Shared', jsonb_build_object(
    'expenseId', current_setting('test.expense'), 'paidBy', pg_temp.member('Shared', 1), 'date', current_date,
    'category', 'Hotel', 'description', 'Stay', 'amount', 100, 'shares',
    jsonb_build_array(jsonb_build_object('memberId', pg_temp.member('Shared', 1), 'amount', 100))))$$,
    '22023', 'The expense includes someone who left the trip', 'Nor changed');
select lives_ok($$select pg_temp.op('transfer', 'Shared', jsonb_build_object('memberId', pg_temp.member('Shared', 3)))$$,
    'The owner transfers the trip');
select lives_ok($$select pg_temp.op('leave', 'Shared')$$, 'And leaves');

-- Deleting an expense: its author or the owner.
select pg_temp.join_trip('Left', 1, 2);
select pg_temp.join_trip('Left', 1, 3);
select pg_temp.act_as(1);
select pg_temp.op('link', 'Left', '{"budgetId":"c2000000-0000-0000-0000-000000000001",
    "categoryId":"c5000000-0000-0000-0000-000000000001","labelId":"c6000000-0000-0000-0000-000000000001"}');
select pg_temp.act_as(2);
select set_config('test.expense', pg_temp.spend('Left', 1)::text, true);
select pg_temp.act_as(3);
select throws_ok($$select pg_temp.op('deleteExpense', 'Left',
    jsonb_build_object('expenseId', current_setting('test.expense')))$$, '42501', null,
    'Another member cannot delete it');
select pg_temp.act_as(2);
select throws_ok($$select pg_temp.op('deleteExpense', 'Left',
    jsonb_build_object('expenseId', gen_random_uuid()))$$, '42501', null, 'Only expenses of the trip');
select lives_ok($$select pg_temp.op('deleteExpense', 'Left',
    jsonb_build_object('expenseId', current_setting('test.expense')))$$, 'The author deletes it');
select is((pg_temp.op('get', 'Left')->'statistics'->>'total')::numeric, 0::numeric, 'The total follows');
select lives_ok($$select pg_temp.op('leave', 'Left')$$, 'Nothing is owed any more');
reset role;
select is((select sum(amount) from public.expense_entries where budget_id = 'c2000000-0000-0000-0000-000000000001'),
    80::numeric, 'The copy in the budget stays');
select * from finish();
rollback;
