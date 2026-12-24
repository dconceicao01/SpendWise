begin;
select plan(38);

insert into auth.users (id, aud, role, email) values
    ('41000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'expenses-owner@example.invalid'),
    ('41000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'expenses-contributor@example.invalid'),
    ('41000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'expenses-outsider@example.invalid');

select ok((select p.prosecdef and p.proconfig @> array['search_path=pg_catalog'] from pg_proc p
    where p.oid = 'private.process_due_expense_schedules()'::regprocedure),
    'The processor is SECURITY DEFINER with a fixed search_path');
select ok(not has_function_privilege('anon', 'private.process_due_expense_schedules()', 'execute')
    and not has_function_privilege('authenticated', 'private.process_due_expense_schedules()', 'execute')
    and not has_function_privilege('service_role', 'private.process_due_expense_schedules()', 'execute'),
    'No application role can execute the processor');
select ok(not has_function_privilege('anon',
    'public.create_expense_schedule(uuid,uuid,uuid,numeric,text,date,date,text,text)', 'execute'),
    'Anonymous users cannot create schedules');
select ok(not has_table_privilege('anon', 'public.expense_schedules', 'select'),
    'Anonymous users cannot read schedules');
select is((select count(*)::integer from cron.job where jobname = 'spendwise-process-recurring-expenses'), 1,
    'One daily recurring-expense job is scheduled');

-- Shortcuts to the identifiers this test uses again and again.
create function pg_temp.budget() returns uuid language sql stable as
    $$select id from public.budgets where name = 'Recurring expenses test'$$;
create function pg_temp.category(p_name text) returns uuid language sql stable as
    $$select id from public.budget_categories where budget_id = pg_temp.budget() and name = p_name$$;
create function pg_temp.label(p_name text) returns uuid language sql stable as
    $$select id from public.expense_labels where budget_id = pg_temp.budget() and name = p_name$$;
create function pg_temp.schedule(p_description text) returns public.expense_schedules language sql stable as
    $$select s from public.expense_schedules s where budget_id = pg_temp.budget() and description = p_description$$;
create function pg_temp.recorded(p_description text) returns integer language sql stable as
    $$select count(*)::integer from public.expense_entries
       where budget_id = pg_temp.budget() and description = p_description and schedule_id is not null$$;
create function pg_temp.act_as(p_user integer) returns void language sql as
    $$select set_config('request.jwt.claim.sub',
        '41000000-0000-0000-0000-00000000000' || p_user, true)$$;
create function pg_temp.act_as_system() returns void language sql as
    $$select set_config('request.jwt.claim.sub', '', true)$$;

set local role authenticated;
select pg_temp.act_as(1);
select public.create_budget('Recurring expenses test', 'SHARED', 'EUR');
select public.create_budget_category(pg_temp.budget(), 'Casa');
select public.create_budget_category(pg_temp.budget(), 'Lazer');
select public.create_expense_label(pg_temp.budget(), pg_temp.category('Casa'), 'Renda');
select public.create_expense_label(pg_temp.budget(), pg_temp.category('Lazer'), 'Ginásio');
insert into public.budget_periods (budget_id, starts_on, ends_on)
    values (pg_temp.budget(), current_date - 30, current_date + 30);

select lives_ok($$select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'),
    pg_temp.label('Renda'), 650, 'MONTHLY', current_date, null, 'LAST_DAY', '  Renda da casa ')$$,
    'Owner can create a recurring expense without an income allocation');
select is((pg_temp.schedule('Renda da casa')).next_occurrence_on, current_date,
    'The first occurrence is the start date and the description is trimmed');
select throws_ok($$select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'),
    pg_temp.label('Ginásio'), 10, 'MONTHLY', current_date)$$,
    '22023', null, 'The label must belong to the category');
select throws_ok($$select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'),
    pg_temp.label('Renda'), 10, 'MONTHLY', current_date, current_date - 1)$$,
    '22023', null, 'The end date cannot precede the start date');
select throws_ok($$select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'),
    pg_temp.label('Renda'), 0, 'MONTHLY', current_date)$$,
    '22023', null, 'The amount must be positive');
select throws_ok($$insert into public.expense_entries (budget_id, period_id, category_id, label_id,
        recorded_by_member_id, amount, spent_on, schedule_id, scheduled_for)
    select s.budget_id, p.id, s.category_id, s.label_id, s.created_by_member_id, 1, current_date, s.id, current_date
      from public.expense_schedules s join public.budget_periods p on p.budget_id = s.budget_id$$,
    '42501', null, 'People cannot link an expense to a schedule themselves');
select throws_ok($$update public.expense_schedules set amount = 1$$,
    '42501', null, 'Only the status of a schedule can be changed');

reset role;
select pg_temp.act_as_system();
select is(private.process_due_expense_schedules(), 1, 'The processor records the due occurrence');
select results_eq($$select e.amount, e.spent_on, e.category_id, e.label_id, e.scheduled_for, e.invoice_status
        from public.expense_entries e where e.budget_id = pg_temp.budget()$$,
    $$select 650.0000::numeric, current_date, pg_temp.category('Casa'), pg_temp.label('Renda'),
        current_date, 'NOT_REQUESTED'::text$$,
    'The recorded expense copies the schedule');
select ok((pg_temp.schedule('Renda da casa')).next_occurrence_on > current_date,
    'The next occurrence advances');
select is(private.process_due_expense_schedules(), 0, 'Running again records nothing');
select is(pg_temp.recorded('Renda da casa'), 1, 'An occurrence is never duplicated');

set local role authenticated;
select pg_temp.act_as(1);
select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'), pg_temp.label('Renda'),
    20, 'WEEKLY', current_date - 14, current_date + 3, 'LAST_DAY', 'Limpeza');
select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'), pg_temp.label('Renda'),
    30, 'WEEKLY', current_date - 60, null, 'LAST_DAY', 'Sem período');
select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Lazer'), pg_temp.label('Ginásio'),
    40, 'WEEKLY', current_date, null, 'LAST_DAY', 'Ginásio');
update public.budget_categories set archived_at = now() where id = pg_temp.category('Lazer');
select throws_ok($$select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Lazer'),
    pg_temp.label('Ginásio'), 40, 'WEEKLY', current_date)$$,
    '23503', null, 'An archived category cannot get a recurring expense');
reset role;
select pg_temp.act_as_system();
select is(private.process_due_expense_schedules(), 3, 'Missed occurrences are caught up');
select is(pg_temp.recorded('Limpeza'), 3, 'Each missed week is recorded once');
select is((pg_temp.schedule('Limpeza')).status, 'COMPLETED', 'A schedule completes at its end date');
select is((pg_temp.schedule('Sem período')).next_occurrence_on, current_date - 60,
    'An occurrence without a period stays pending');
select is(pg_temp.recorded('Ginásio'), 0, 'Nothing is recorded in an archived category');

-- Pausing: the dates that pass while paused are not charged afterwards.
set local role authenticated;
select pg_temp.act_as(1);
select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'), pg_temp.label('Renda'),
    50, 'WEEKLY', current_date - 10, null, 'LAST_DAY', 'Pausada');
select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'), pg_temp.label('Renda'),
    60, 'WEEKLY', current_date - 10, current_date - 1, 'LAST_DAY', 'Terminada');
select lives_ok($$select public.update_expense_schedule_status(pg_temp.budget(), s.id, 'PAUSED')
    from public.expense_schedules s where s.description in ('Pausada', 'Terminada')$$, 'Owner can pause');
select lives_ok($$select public.update_expense_schedule_status(pg_temp.budget(), s.id, 'ACTIVE')
    from public.expense_schedules s where s.description in ('Pausada', 'Terminada')$$, 'Owner can resume');
select is((pg_temp.schedule('Pausada')).next_occurrence_on, current_date + 4,
    'Resuming continues from the next date still to come');
select is((pg_temp.schedule('Terminada')).status, 'COMPLETED',
    'Resuming after the end date completes the schedule');
select lives_ok($$select public.update_expense_schedule_status(
    pg_temp.budget(), (pg_temp.schedule('Pausada')).id, 'CANCELLED')$$, 'Owner can cancel');
select throws_ok($$select public.update_expense_schedule_status(
    pg_temp.budget(), (pg_temp.schedule('Pausada')).id, 'ACTIVE')$$,
    '42501', null, 'A cancelled schedule cannot be resumed');

reset role;
insert into public.budget_members (budget_id, user_id, role)
    values (pg_temp.budget(), '41000000-0000-0000-0000-000000000002', 'CONTRIBUTOR');
set local role authenticated;
select pg_temp.act_as(2);
select lives_ok($$select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'),
    pg_temp.label('Renda'), 15, 'MONTHLY', current_date + 1, null, 'LAST_DAY', 'Internet')$$,
    'Contributor can create a recurring expense');
select throws_ok($$select public.update_expense_schedule_status(
    pg_temp.budget(), (pg_temp.schedule('Renda da casa')).id, 'PAUSED')$$,
    '42501', null, 'Contributor cannot manage a schedule created by someone else');
select pg_temp.act_as(3);
select is((select count(*)::integer from public.expense_schedules), 0,
    'People outside the budget cannot see its schedules');

select pg_temp.act_as(1);
update public.budget_members set role = 'VIEWER' where user_id = '41000000-0000-0000-0000-000000000002';
select is((pg_temp.schedule('Internet')).status, 'PAUSED',
    'A schedule pauses when its creator can no longer record movements');
select throws_ok($$select public.update_expense_schedule_status(
    pg_temp.budget(), (pg_temp.schedule('Internet')).id, 'ACTIVE')$$,
    '42501', null, 'It cannot be resumed while the creator is a viewer');
select pg_temp.act_as(2);
select throws_ok($$select public.create_expense_schedule(pg_temp.budget(), pg_temp.category('Casa'),
    pg_temp.label('Renda'), 15, 'MONTHLY', current_date)$$,
    '42501', null, 'Viewer cannot create a recurring expense');

-- Deleting an account removes a personal budget that has recorded schedules.
select pg_temp.act_as(3);
select public.create_budget('Recurring expenses personal', 'PERSONAL', 'EUR');
select public.create_budget_category(b.id, 'Pessoal') from public.budgets b;
select public.create_expense_label(c.budget_id, c.id, 'Telemóvel') from public.budget_categories c;
insert into public.budget_periods (budget_id, starts_on, ends_on)
    select id, current_date - 5, current_date + 5 from public.budgets;
select public.create_expense_schedule(l.budget_id, l.category_id, l.id, 12, 'MONTHLY', current_date)
    from public.expense_labels l where l.name = 'Telemóvel';
reset role;
select pg_temp.act_as_system();
select is(private.process_due_expense_schedules(), 1, 'The personal expense is recorded');
set local role authenticated;
select pg_temp.act_as(3);
select lives_ok($$select public.request_account_deletion('[]'::jsonb)$$,
    'Account deletion works with recurring expenses');
reset role;
select is((select count(*)::integer from public.budgets where name = 'Recurring expenses personal'), 0,
    'The personal budget is deleted');

select * from finish();
rollback;
