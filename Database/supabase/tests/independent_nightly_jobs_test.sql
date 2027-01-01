begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(11);

-- Person 1 has the broken or oversized data; person 2 is a normal person.
insert into auth.users (id, aud, role, email) values
    ('71000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'jobs-first@example.invalid'),
    ('71000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'jobs-second@example.invalid');

create function pg_temp.today() returns date language sql stable as $$
    select (clock_timestamp() at time zone 'UTC')::date
$$;
create function pg_temp.sign_in(p_user integer) returns void language sql as $$
    select set_config('request.jwt.claims', jsonb_build_object(
        'sub', '71000000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated')::text, true),
           set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-00000000000' || p_user, true)
$$;
create temporary table made (person integer, kind text, budget uuid, member uuid, category uuid, label uuid);
create function pg_temp.make_budget(p_person integer, p_kind text) returns void language plpgsql as $$
declare
    b uuid; m uuid; c uuid; l uuid; s uuid;
begin
    perform pg_temp.sign_in(p_person);
    select budget_id into b from public.create_budget('Jobs', 'PERSONAL', 'EUR');
    select id into m from public.budget_members where budget_id = b;
    select category_id into c from public.create_budget_category(b, 'Food');
    l := public.create_expense_label(b, c, 'Lunch');
    select allocation_set_id into s from public.create_budget_allocation_draft(
        b, jsonb_build_array(jsonb_build_object('category_id', c, 'percentage_basis_points', 10000)));
    perform public.activate_budget_allocation_set(b, s);
    insert into made values (p_person, p_kind, b, m, c, l);
end;
$$;
create function pg_temp.made_budget(p_person integer, p_kind text) returns uuid language sql as $$
    select budget from made where person = p_person and kind = p_kind
$$;
select pg_temp.make_budget(1, 'periods'), pg_temp.make_budget(2, 'periods'),
       pg_temp.make_budget(1, 'schedules'), pg_temp.make_budget(2, 'schedules'),
       pg_temp.make_budget(1, 'savings'), pg_temp.make_budget(2, 'savings');

-- Dates
select pg_temp.sign_in(1);
select throws_ok(
    format($$update public.budgets set period_frequency = 'MONTHLY', period_anchor_start = '-infinity' where id = %L$$,
        pg_temp.made_budget(1, 'periods')), '23514', null, 'a budget needs a real start date');
select throws_ok(
    format($$insert into public.budget_periods (budget_id, starts_on, ends_on) values (%L, '0001-01-01', '2026-01-01')$$,
        pg_temp.made_budget(1, 'periods')), '23514', null, 'a period needs real dates');
select throws_ok(
    format($$select public.create_expense_schedule(%L, %L, %L, 1, 'WEEKLY', '0001-01-01', null, 'LAST_DAY', 'x')$$,
        budget, category, label), '23514', null, 'a recurring expense needs a real start date')
  from made where person = 1 and kind = 'schedules';

select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);

-- One budget that fails does not stop the periods of the others.
update public.budgets set period_frequency = 'MONTHLY', period_anchor_start = date_trunc('month', pg_temp.today())::date
 where id in (pg_temp.made_budget(1, 'periods'), pg_temp.made_budget(2, 'periods'));
create function pg_temp.fail_one() returns trigger language plpgsql as $$
begin
    if new.budget_id = pg_temp.made_budget(1, 'periods') then raise exception 'broken budget'; end if;
    return new;
end;
$$;
create trigger fail_one before insert on public.budget_periods for each row execute function pg_temp.fail_one();
select lives_ok('select private.process_recurring_budget_periods()', 'a budget that fails does not stop the job');
select is((select count(*)::integer from public.budget_periods where budget_id = pg_temp.made_budget(2, 'periods')), 1,
    'the other person still gets the new period');
drop trigger fail_one on public.budget_periods;

-- A long backlog waits for its own turn, and the others are not affected.
insert into public.budget_periods (budget_id, starts_on, ends_on)
select budget, '2000-01-01', pg_temp.today() + 30 from made where kind = 'schedules';
insert into public.expense_schedules (budget_id, category_id, label_id, created_by_member_id, amount, frequency,
    monthly_short_month_behavior, start_date, next_occurrence_on, status)
select budget, category, label, member, 1, 'WEEKLY', 'LAST_DAY', d, d, 'ACTIVE'
  from made cross join lateral (select case person when 1 then date '2000-01-01' else pg_temp.today() end as d) x
 where kind = 'schedules';
insert into public.income_schedules (budget_id, income_member_id, created_by_member_id, amount, frequency,
    monthly_short_month_behavior, start_date, next_occurrence_on, status)
select budget, member, member, 1, 'WEEKLY', 'LAST_DAY', d, d, 'ACTIVE'
  from made cross join lateral (select case person when 1 then date '2000-01-01' else pg_temp.today() end as d) x
 where kind = 'schedules';
select private.process_due_expense_schedules(), private.process_due_income_schedules();
select results_eq(
    $$select person, (select count(*)::integer from public.expense_entries e where e.budget_id = budget)
        from made where kind = 'schedules' order by person$$,
    $$values (1, 500), (2, 1)$$, 'each person has their own limit of recurring expenses in a run');
select results_eq(
    $$select person, (select count(*)::integer from public.income_entries e where e.budget_id = budget)
        from made where kind = 'schedules' order by person$$,
    $$values (1, 500), (2, 1)$$, 'each person has their own limit of recurring income in a run');

-- Amounts that together are too large only affect their own budget.
insert into public.budget_periods (budget_id, starts_on, ends_on)
select budget, pg_temp.today() - 1, pg_temp.today() from made where kind = 'savings';
do $$
declare
    row_ record;
begin
    for row_ in select * from made where kind = 'savings' loop
        perform pg_temp.sign_in(row_.person);
        for i in 1..2 loop
            perform public.record_income(row_.budget,
                (select id from public.budget_periods where budget_id = row_.budget),
                case row_.person when 1 then 900000000000000 else 100 end, pg_temp.today() - 1);
        end loop;
    end loop;
    perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
end;
$$;
update public.budget_periods set ends_on = pg_temp.today() - 1
 where budget_id in (select budget from made where kind = 'savings');
select lives_ok('select private.reconcile_all_savings_reservations()', 'savings of one budget do not stop the others');
select is((select command from cron.job where jobname = 'spendwise-reconcile-savings-goals'),
    'select private.reconcile_all_savings_reservations();', 'the nightly job uses it');

-- Rights
select ok(not has_table_privilege('anon', 'public.expense_labels', 'select, insert, update, delete, truncate'),
    'visitors have no rights over labels');
select ok(has_table_privilege('authenticated', 'public.expense_labels', 'select')
      and has_table_privilege('authenticated', 'public.expense_labels', 'insert')
      and not has_table_privilege('authenticated', 'public.expense_labels', 'update, delete, truncate')
      and has_table_privilege('authenticated', 'public.budget_annual_label_statistics', 'select')
      and not has_table_privilege('authenticated', 'public.budget_annual_label_statistics', 'insert, update, delete, truncate'),
    'signed-in people keep only the rights that are used');

select * from finish();
rollback;
