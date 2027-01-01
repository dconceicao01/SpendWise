-- The nightly jobs work through everybody's budgets. Each person is now handled
-- on their own, so nobody's data can delay or stop anybody else's.

-- Dates that a budget can really have. Existing rows were checked before this was written.
alter table public.budgets add constraint budgets_reasonable_dates check (
    period_anchor_start between date '2000-01-01' and date '2199-12-31'
    and period_end_on between date '2000-01-01' and date '2199-12-31'
);
alter table public.budget_periods add constraint budget_periods_reasonable_dates check (
    starts_on >= date '2000-01-01' and ends_on <= date '2199-12-31'
);
alter table public.income_schedules add constraint income_schedules_reasonable_dates check (
    start_date between date '2000-01-01' and date '2199-12-31'
    and end_date between date '2000-01-01' and date '2199-12-31'
);
alter table public.expense_schedules add constraint expense_schedules_reasonable_dates check (
    start_date between date '2000-01-01' and date '2199-12-31'
    and end_date between date '2000-01-01' and date '2199-12-31'
);

CREATE OR REPLACE FUNCTION private.process_recurring_budget_periods()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
    budget_row public.budgets%rowtype;
    period_index integer;
    period_start date;
    next_period_start date;
    period_end date;
    created_count integer := 0;
    failure_state text;
    today_utc date := (clock_timestamp() at time zone 'UTC')::date;
begin
    for budget_row in
        select b.*
          from public.budgets b
         where b.archived_at is null
           and b.period_frequency <> 'CUSTOM'
           and b.period_anchor_start is not null
         order by b.id
    loop
        if not pg_try_advisory_xact_lock(
            hashtextextended(budget_row.id::text || ':recurring-budget-periods', 0)
        ) then
            continue;
        end if;

        -- A budget that fails keeps its periods as they were and stops no other.
        begin
            period_index := 0;
            loop
                exit when period_index >= 1200;
                period_start := private.budget_period_start(
                    budget_row.period_anchor_start,
                    budget_row.period_frequency,
                    period_index
                );
                exit when period_start > today_utc;
                exit when budget_row.period_end_on is not null
                    and period_start > budget_row.period_end_on;

                next_period_start := private.budget_period_start(
                    budget_row.period_anchor_start,
                    budget_row.period_frequency,
                    period_index + 1
                );
                period_end := next_period_start - 1;
                if budget_row.period_end_on is not null then
                    period_end := least(period_end, budget_row.period_end_on);
                end if;

                if not exists (
                    select 1 from public.budget_periods p
                     where p.budget_id = budget_row.id
                       and p.starts_on = period_start
                       and p.ends_on = period_end
                ) then
                    if exists (
                        select 1 from public.budget_periods p
                         where p.budget_id = budget_row.id
                           and daterange(p.starts_on, p.ends_on, '[]')
                               && daterange(period_start, period_end, '[]')
                    ) then
                        raise warning 'Recurring budget % has a conflicting period beginning %',
                            budget_row.id, period_start;
                        exit;
                    end if;

                    insert into public.budget_periods (budget_id, starts_on, ends_on)
                    values (budget_row.id, period_start, period_end);
                    created_count := created_count + 1;
                end if;
                period_index := period_index + 1;
            end loop;
        exception when others then
            get stacked diagnostics failure_state = returned_sqlstate;
            raise warning 'Recurring budget % was skipped (%)', budget_row.id, failure_state;
        end;
    end loop;

    return created_count;
end;
$function$;

-- At most 500 occurrences for each person in a run. The rest follow the next night.
CREATE OR REPLACE FUNCTION private.process_due_expense_schedules()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
    schedule record;
    -- How many occurrences each person already had in this run.
    used jsonb := '{}'::jsonb;
    person_count integer;
    target_period_id uuid;
    occurrence_date date;
    following_date date;
    failure_state text;
    failure_message text;
    today_utc date := (clock_timestamp() at time zone 'UTC')::date;
    processed_count integer := 0;
begin
    for schedule in
        select s.*, m.user_id as person_id
          from public.expense_schedules s
          join public.budgets b on b.id = s.budget_id and b.archived_at is null
          join public.budget_categories c
            on c.budget_id = s.budget_id and c.id = s.category_id and c.archived_at is null
          join public.budget_members m
            on m.budget_id = s.budget_id and m.id = s.created_by_member_id
           and m.removed_at is null and m.role in ('OWNER', 'CONTRIBUTOR')
         where s.status = 'ACTIVE'
           and s.next_occurrence_on <= today_utc
         order by s.next_occurrence_on, s.id
         for update of s skip locked
    loop
        occurrence_date := schedule.next_occurrence_on;
        person_count := coalesce((used ->> schedule.person_id::text)::integer, 0);

        -- Catch up due occurrences, but stop at the first one without a
        -- matching period. It remains pending on its original date.
        while occurrence_date <= today_utc and person_count < 500 loop
            select p.id into target_period_id
              from public.budget_periods p
             where p.budget_id = schedule.budget_id
               and occurrence_date between p.starts_on and p.ends_on
             limit 1;
            if not found then
                exit;
            end if;

            begin
                insert into public.expense_entries (
                    budget_id, period_id, category_id, label_id, recorded_by_member_id,
                    amount, spent_on, description, schedule_id, scheduled_for
                ) values (
                    schedule.budget_id, target_period_id, schedule.category_id,
                    schedule.label_id, schedule.created_by_member_id, schedule.amount,
                    occurrence_date, schedule.description, schedule.id, occurrence_date
                )
                on conflict (schedule_id, scheduled_for) where schedule_id is not null
                do nothing;
            exception when others then
                get stacked diagnostics
                    failure_state = returned_sqlstate,
                    failure_message = message_text;
                raise warning 'Recurring expense schedule % remains pending (%): %',
                    schedule.id, failure_state, failure_message;
                exit;
            end;
            processed_count := processed_count + 1;
            person_count := person_count + 1;
            following_date := private.next_income_occurrence(
                occurrence_date, schedule.start_date, schedule.frequency,
                schedule.monthly_short_month_behavior
            );

            if schedule.end_date is not null and following_date > schedule.end_date then
                update public.expense_schedules
                   set status = 'COMPLETED'
                 where id = schedule.id and budget_id = schedule.budget_id;
                exit;
            end if;

            update public.expense_schedules
               set next_occurrence_on = following_date
             where id = schedule.id and budget_id = schedule.budget_id;
            occurrence_date := following_date;
        end loop;
        used := used || jsonb_build_object(schedule.person_id::text, person_count);
    end loop;

    return processed_count;
end;
$function$;

CREATE OR REPLACE FUNCTION private.process_due_income_schedules()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
    schedule record;
    -- How many occurrences each person already had in this run.
    used jsonb := '{}'::jsonb;
    person_count integer;
    target_period_id uuid;
    occurrence_date date;
    following_date date;
    failure_state text;
    failure_message text;
    today_utc date := (clock_timestamp() at time zone 'UTC')::date;
    processed_count integer := 0;
begin
    for schedule in
        select s.*, m.user_id as person_id
          from public.income_schedules s
          join public.budget_members m
            on m.budget_id = s.budget_id and m.id = s.created_by_member_id
           and m.removed_at is null and m.role in ('OWNER', 'CONTRIBUTOR')
         where s.status = 'ACTIVE'
           and s.next_occurrence_on <= today_utc
         order by s.next_occurrence_on, s.id
         for update of s skip locked
    loop
        occurrence_date := schedule.next_occurrence_on;
        person_count := coalesce((used ->> schedule.person_id::text)::integer, 0);

        while occurrence_date <= today_utc and person_count < 500 loop
            select p.id into target_period_id
              from public.budget_periods p
             where p.budget_id = schedule.budget_id
               and occurrence_date between p.starts_on and p.ends_on
             limit 1;
            if not found then
                exit;
            end if;

            begin
                perform set_config(
                    'spendwise.income_description',
                    coalesce(nullif(btrim(schedule.description), ''), ''),
                    true
                );
                perform public.record_income(
                    schedule.budget_id,
                    target_period_id,
                    schedule.amount,
                    occurrence_date,
                    schedule.id,
                    occurrence_date,
                    schedule.created_by_member_id
                );
            exception when others then
                get stacked diagnostics
                    failure_state = returned_sqlstate,
                    failure_message = message_text;
                raise warning 'Recurring income schedule % remains pending (%): %',
                    schedule.id, failure_state, failure_message;
                exit;
            end;
            processed_count := processed_count + 1;
            person_count := person_count + 1;
            following_date := private.next_income_occurrence(
                occurrence_date, schedule.start_date, schedule.frequency,
                schedule.monthly_short_month_behavior
            );

            if schedule.end_date is not null and following_date > schedule.end_date then
                update public.income_schedules
                   set status = 'COMPLETED', updated_at = clock_timestamp()
                 where id = schedule.id and budget_id = schedule.budget_id;
                exit;
            end if;

            update public.income_schedules
               set next_occurrence_on = following_date,
                   updated_at = clock_timestamp()
             where id = schedule.id and budget_id = schedule.budget_id;
            occurrence_date := following_date;
        end loop;
        used := used || jsonb_build_object(schedule.person_id::text, person_count);
    end loop;

    return processed_count;
end;
$function$;

create function private.reconcile_all_savings_reservations()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    budget_id uuid;
    failure_state text;
    processed_count integer := 0;
begin
    for budget_id in select b.id from public.budgets b where b.archived_at is null order by b.id loop
        begin
            perform private.reconcile_savings_reservations(budget_id);
            processed_count := processed_count + 1;
        exception when others then
            get stacked diagnostics failure_state = returned_sqlstate;
            raise warning 'Savings of budget % were skipped (%)', budget_id, failure_state;
        end;
    end loop;
    return processed_count;
end;
$function$;
revoke all on function private.reconcile_all_savings_reservations() from public, anon, authenticated, service_role;

-- The same name replaces the existing job.
select cron.schedule(
    'spendwise-reconcile-savings-goals',
    '10 0 * * *',
    'select private.reconcile_all_savings_reservations();'
);

-- Rights that nothing uses. Reading and adding labels stay as they were.
revoke all on public.expense_labels from anon;
revoke update, delete, truncate, references, trigger on public.expense_labels from authenticated;
do $views$
declare
    view_name text;
begin
    foreach view_name in array array[
        'budget_monthly_movement_statistics', 'budget_period_movement_statistics',
        'budget_period_category_statistics', 'budget_period_label_statistics',
        'budget_annual_category_statistics', 'budget_annual_label_statistics',
        'budget_savings_goal_totals', 'budget_period_savings_reservation_totals'
    ] loop
        execute format('revoke all on public.%I from anon, authenticated', view_name);
        execute format('grant select on public.%I to authenticated', view_name);
    end loop;
end;
$views$;
