-- Deleting an account must work whatever the person did in Trips: trips on
-- their own, trips everyone else left, and trips copied to a personal budget.
begin;
select no_plan();

create function pg_temp.act_as(p_user text) returns void language sql as $$
    select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-00000000000' || p_user, true);
$$;
create function pg_temp.trip(p_name text) returns uuid language sql security definer as $$
    select id from private.trips where name = p_name;
$$;
create function pg_temp.member(p_trip text, p_user text) returns uuid language sql security definer as $$
    select m.id from private.trip_members m join private.trips t on t.id = m.trip_id
     where t.name = p_trip and m.user_id = ('b1000000-0000-0000-0000-00000000000' || p_user)::uuid;
$$;
create function pg_temp.budget(p_user text) returns uuid language sql as $$
    select ('b2000000-0000-0000-0000-00000000000' || p_user)::uuid;
$$;
create function pg_temp.join_trip(p_trip text, p_owner text, p_user text) returns void language plpgsql as $$
declare v_token text;
begin
    perform pg_temp.act_as(p_owner);
    v_token := public.trip_operation('invite', jsonb_build_object('tripId', pg_temp.trip(p_trip)))->>'token';
    perform pg_temp.act_as(p_user);
    perform public.trip_operation('accept', jsonb_build_object('token', v_token));
end;
$$;
create function pg_temp.link_budget(p_trip text, p_user text) returns void language plpgsql as $$
begin
    perform pg_temp.act_as(p_user);
    perform public.trip_operation('link', jsonb_build_object('tripId', pg_temp.trip(p_trip),
        'budgetId', pg_temp.budget(p_user),
        'categoryId', 'b5000000-0000-0000-0000-00000000000' || p_user,
        'labelId', 'b6000000-0000-0000-0000-00000000000' || p_user));
end;
$$;

-- 1 travels alone, 2 is left alone by 3, 4 owns a trip that 5 only joins.
insert into auth.users (id, aud, role, email)
select ('b1000000-0000-0000-0000-00000000000' || n)::uuid, 'authenticated', 'authenticated',
       'leaving-' || n || '@example.invalid' from generate_series(1, 5) n;
insert into public.profiles (user_id, full_name)
select ('b1000000-0000-0000-0000-00000000000' || n)::uuid, 'Traveller ' || n from generate_series(1, 5) n
on conflict (user_id) do nothing;
insert into public.budgets (id, name, budget_type, currency_code, owner_member_id)
select pg_temp.budget(n::text), 'Leaving ' || n, 'PERSONAL', 'EUR',
       ('b3000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 5) n;
insert into public.budget_members (id, budget_id, user_id, role)
select ('b3000000-0000-0000-0000-00000000000' || n)::uuid, pg_temp.budget(n::text),
       ('b1000000-0000-0000-0000-00000000000' || n)::uuid, 'OWNER' from generate_series(1, 5) n;
insert into public.budget_periods (budget_id, starts_on, ends_on)
select pg_temp.budget(n::text), current_date - 1, current_date + 1 from generate_series(1, 5) n;
insert into public.budget_categories (id, budget_id, name, created_by_member_id)
select ('b5000000-0000-0000-0000-00000000000' || n)::uuid, pg_temp.budget(n::text), 'Travel',
       ('b3000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 5) n;
insert into public.expense_labels (id, budget_id, category_id, created_by_member_id, name)
select ('b6000000-0000-0000-0000-00000000000' || n)::uuid, pg_temp.budget(n::text),
       ('b5000000-0000-0000-0000-00000000000' || n)::uuid,
       ('b3000000-0000-0000-0000-00000000000' || n)::uuid, 'Travel' from generate_series(1, 5) n;

set local role authenticated;

-- A trip with a single member, with an expense that was corrected once.
select pg_temp.act_as('1');
select public.trip_operation('create', '{"name":"Alone","currency":"EUR"}');
select set_config('test.alone', public.trip_operation('saveExpense', jsonb_build_object(
    'tripId', pg_temp.trip('Alone'), 'paidBy', pg_temp.member('Alone', '1'), 'date', current_date,
    'category', 'Hotel', 'description', 'Stay', 'amount', 80, 'shares', jsonb_build_array(
        jsonb_build_object('memberId', pg_temp.member('Alone', '1'), 'amount', 80))))->>'id', true);
select public.trip_operation('saveExpense', jsonb_build_object(
    'tripId', pg_temp.trip('Alone'), 'expenseId', current_setting('test.alone'),
    'paidBy', pg_temp.member('Alone', '1'), 'date', current_date,
    'category', 'Hotel', 'description', 'Stay', 'amount', 70, 'shares', jsonb_build_array(
        jsonb_build_object('memberId', pg_temp.member('Alone', '1'), 'amount', 70))));
select lives_ok($$select public.request_account_deletion('[]'::jsonb)$$,
    'The only member of a trip with expenses can delete the account');

-- A trip whose other member settled up, linked their budget and was removed.
select pg_temp.act_as('2');
select public.trip_operation('create', '{"name":"Left alone","currency":"EUR"}');
select pg_temp.join_trip('Left alone', '2', '3');
select public.trip_operation('saveExpense', jsonb_build_object(
    'tripId', pg_temp.trip('Left alone'), 'paidBy', pg_temp.member('Left alone', '2'), 'date', current_date,
    'category', 'Food', 'description', 'Dinner', 'amount', 40, 'shares', jsonb_build_array(
        jsonb_build_object('memberId', pg_temp.member('Left alone', '2'), 'amount', 20),
        jsonb_build_object('memberId', pg_temp.member('Left alone', '3'), 'amount', 20))));
select pg_temp.link_budget('Left alone', '2');
select pg_temp.link_budget('Left alone', '3');
select public.trip_operation('settle', jsonb_build_object('tripId', pg_temp.trip('Left alone'),
    'from', pg_temp.member('Left alone', '3'), 'to', pg_temp.member('Left alone', '2'), 'amount', 20));
select pg_temp.act_as('2');
select public.trip_operation('removeMember', jsonb_build_object('tripId', pg_temp.trip('Left alone'),
    'memberId', pg_temp.member('Left alone', '3')));
select lives_ok($$select public.request_account_deletion('[]'::jsonb)$$,
    'The last person in a trip that others left can delete the account');

-- A trip that goes on without the member who leaves.
select pg_temp.act_as('4');
select public.trip_operation('create', '{"name":"Goes on","currency":"EUR"}');
select pg_temp.join_trip('Goes on', '4', '5');
select public.trip_operation('saveExpense', jsonb_build_object(
    'tripId', pg_temp.trip('Goes on'), 'paidBy', pg_temp.member('Goes on', '5'), 'date', current_date,
    'category', 'Food', 'description', 'Lunch', 'amount', 30, 'shares', jsonb_build_array(
        jsonb_build_object('memberId', pg_temp.member('Goes on', '4'), 'amount', 15),
        jsonb_build_object('memberId', pg_temp.member('Goes on', '5'), 'amount', 15))));
select pg_temp.link_budget('Goes on', '4');
select pg_temp.link_budget('Goes on', '5');
select pg_temp.act_as('4');
select throws_ok($$select public.request_account_deletion('[]'::jsonb)$$, '23514', null,
    'The owner of a trip with other people must transfer it first');
select pg_temp.act_as('5');
select lives_ok($$select public.request_account_deletion('[]'::jsonb)$$,
    'A member with a personal budget linked to a trip can delete the account');

reset role;
select is((select count(*)::integer from private.trips where name in ('Alone', 'Left alone')), 0,
    'Trips without other people are deleted');
select is((select count(*)::integer from public.budgets
            where id in (pg_temp.budget('1'), pg_temp.budget('2'), pg_temp.budget('5'))), 0,
    'Personal budgets of the people who left are deleted');
select is((select sum(amount) from public.expense_entries where budget_id = pg_temp.budget('3')), 20::numeric,
    'The budget of someone who had left the trip keeps its expense');
select is((select sum(amount) from public.expense_entries where budget_id = pg_temp.budget('4')), 15::numeric,
    'The budget of the person who stays keeps its expense');
select is((select sum(s.amount) from private.trip_shares s where s.trip_id = pg_temp.trip('Goes on')), 30::numeric,
    'The shared trip keeps its expense and every share');
select is((select count(*)::integer from private.trip_members
            where trip_id = pg_temp.trip('Goes on') and user_id is null and removed_at is not null), 1,
    'The person who left the shared trip is anonymous');
select is((select count(*)::integer from private.trip_links where trip_id = pg_temp.trip('Goes on')), 1,
    'Only the link of the deleted budget is gone');

select * from finish();
rollback;
