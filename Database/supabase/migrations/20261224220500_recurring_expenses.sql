-- Recurring virtual expenses, such as rent and bills. They follow the recurring
-- income rules: nothing is paid or connected to a bank, and a private daily job
-- records ordinary expense rows.

create table public.expense_schedules (
    id uuid primary key default gen_random_uuid(),
    budget_id uuid not null references public.budgets (id) on delete cascade,
    category_id uuid not null,
    label_id uuid not null,
    created_by_member_id uuid not null,
    amount numeric(19, 4) not null check (amount > 0),
    description text check (description is null or char_length(description) <= 500),
    frequency text not null check (frequency in ('WEEKLY', 'FORTNIGHTLY', 'MONTHLY')),
    monthly_short_month_behavior text not null default 'LAST_DAY'
        check (monthly_short_month_behavior in ('LAST_DAY', 'SKIP')),
    start_date date not null,
    end_date date,
    next_occurrence_on date not null,
    status text not null default 'ACTIVE'
        check (status in ('ACTIVE', 'PAUSED', 'CANCELLED', 'COMPLETED')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (budget_id, id),
    foreign key (budget_id, category_id, label_id)
        references public.expense_labels (budget_id, category_id, id) on delete restrict,
    foreign key (budget_id, created_by_member_id)
        references public.budget_members (budget_id, id) on delete restrict,
    check (end_date is null or end_date >= start_date),
    check (next_occurrence_on >= start_date),
    check (end_date is null or next_occurrence_on <= end_date)
);

create index expense_schedules_due_idx
    on public.expense_schedules (next_occurrence_on, budget_id)
    where status = 'ACTIVE';
create index expense_schedules_creator_idx
    on public.expense_schedules (budget_id, created_by_member_id);
create index expense_schedules_label_idx
    on public.expense_schedules (budget_id, category_id, label_id);

alter table public.expense_entries
    add column schedule_id uuid,
    add column scheduled_for date,
    add constraint expense_entries_schedule_fk
        foreign key (budget_id, schedule_id)
        references public.expense_schedules (budget_id, id) on delete restrict,
    add constraint expense_entries_schedule_check
        check ((schedule_id is null) = (scheduled_for is null));

create unique index expense_entries_schedule_occurrence_idx
    on public.expense_entries (schedule_id, scheduled_for)
    where schedule_id is not null;
create index expense_entries_schedule_idx
    on public.expense_entries (budget_id, schedule_id)
    where schedule_id is not null;

-- Access: active members read; contributors and owners manage schedules.
alter table public.expense_schedules enable row level security;
revoke all on public.expense_schedules from public, anon, authenticated;
grant select on public.expense_schedules to authenticated;
grant insert (
    budget_id, category_id, label_id, created_by_member_id, amount, description,
    frequency, monthly_short_month_behavior, start_date, end_date,
    next_occurrence_on, status
) on public.expense_schedules to authenticated;
grant update (status) on public.expense_schedules to authenticated;

create policy require_mfa_assurance
    on public.expense_schedules as restrictive for all to authenticated
    using ((select private.mfa_assurance_satisfied()))
    with check ((select private.mfa_assurance_satisfied()));
create policy expense_schedules_select_active_member
    on public.expense_schedules for select to authenticated
    using ((select private.current_budget_member_role(budget_id)) is not null);
create policy expense_schedules_insert_contributor
    on public.expense_schedules for insert to authenticated
    with check (
        (select private.current_budget_member_role(budget_id)) in ('OWNER', 'CONTRIBUTOR')
        and created_by_member_id = (select private.current_budget_member_id(budget_id))
        and status = 'ACTIVE'
        and next_occurrence_on = start_date
        and exists (
            select 1 from public.budget_categories c
             where c.budget_id = expense_schedules.budget_id
               and c.id = expense_schedules.category_id
               and c.archived_at is null
        )
    );
create policy expense_schedules_update_owner_or_creator
    on public.expense_schedules for update to authenticated
    using (
        (select private.current_budget_member_role(budget_id)) = 'OWNER'
        or (
            (select private.current_budget_member_role(budget_id)) = 'CONTRIBUTOR'
            and created_by_member_id = (select private.current_budget_member_id(budget_id))
        )
    )
    with check (
        (select private.current_budget_member_role(budget_id)) = 'OWNER'
        or (
            (select private.current_budget_member_role(budget_id)) = 'CONTRIBUTOR'
            and created_by_member_id = (select private.current_budget_member_id(budget_id))
        )
    );

-- Only the daily job may link an expense to a schedule.
create policy expense_entries_schedule_system_only
    on public.expense_entries as restrictive for insert to authenticated
    with check (schedule_id is null);

create trigger expense_schedules_write_rate_limit
    before insert or update or delete on public.expense_schedules
    for each row execute function private.enforce_authenticated_write_limit();
create trigger expense_schedules_selectable_label_check
    before insert on public.expense_schedules
    for each row execute function private.require_selectable_expense_label();

create function private.validate_expense_schedule_update()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    today_utc date := (clock_timestamp() at time zone 'UTC')::date;
    resumed_on date;
begin
    if auth.uid() is not null and new.status <> old.status and not (
        (old.status = 'ACTIVE' and new.status in ('PAUSED', 'CANCELLED'))
        or (old.status = 'PAUSED' and new.status in ('ACTIVE', 'CANCELLED'))
    ) then
        raise exception using errcode = '42501', message = 'Invalid expense schedule status transition';
    end if;

    if old.status = 'PAUSED' and new.status = 'ACTIVE' then
        if not exists (
            select 1 from public.budget_members m
             where m.budget_id = old.budget_id
               and m.id = old.created_by_member_id
               and m.removed_at is null
               and m.role in ('OWNER', 'CONTRIBUTOR')
        ) then
            raise exception using errcode = '42501', message = 'The schedule creator must be an active contributor or owner';
        end if;

        -- Nothing was spent while paused, so the missed dates are not recorded.
        resumed_on := old.next_occurrence_on;
        while resumed_on < today_utc loop
            resumed_on := private.next_income_occurrence(
                resumed_on, old.start_date, old.frequency, old.monthly_short_month_behavior
            );
        end loop;
        if old.end_date is not null and resumed_on > old.end_date then
            new.status := 'COMPLETED';
        else
            new.next_occurrence_on := resumed_on;
        end if;
    end if;

    new.updated_at := clock_timestamp();
    return new;
end;
$function$;

revoke all on function private.validate_expense_schedule_update()
    from public, anon, authenticated, service_role;

create trigger expense_schedules_validate_update
    before update on public.expense_schedules
    for each row execute function private.validate_expense_schedule_update();

create function private.pause_ineligible_member_expense_schedules()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
begin
    if (new.removed_at is not null or new.role = 'VIEWER')
       and (old.removed_at is null and old.role in ('OWNER', 'CONTRIBUTOR')) then
        update public.expense_schedules
           set status = 'PAUSED'
         where budget_id = new.budget_id
           and created_by_member_id = new.id
           and status = 'ACTIVE';
    end if;
    return new;
end;
$function$;

revoke all on function private.pause_ineligible_member_expense_schedules()
    from public, anon, authenticated, service_role;

create trigger budget_member_pause_expense_schedules
    after update of role, removed_at on public.budget_members
    for each row execute function private.pause_ineligible_member_expense_schedules();

create function public.create_expense_schedule(
    p_budget_id uuid,
    p_category_id uuid,
    p_label_id uuid,
    p_amount numeric,
    p_frequency text,
    p_start_date date,
    p_end_date date default null,
    p_monthly_short_month_behavior text default 'LAST_DAY',
    p_description text default null
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
    member_id uuid;
    member_role text;
    schedule_id uuid;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;
    if p_amount is null or p_amount <= 0 or p_amount <> trunc(p_amount, 4) then
        raise exception using errcode = '22023', message = 'Schedule amount must be positive with at most four decimal places';
    end if;
    if p_frequency is null or p_frequency not in ('WEEKLY', 'FORTNIGHTLY', 'MONTHLY') then
        raise exception using errcode = '22023', message = 'Schedule frequency is invalid';
    end if;
    if p_monthly_short_month_behavior is null
       or p_monthly_short_month_behavior not in ('LAST_DAY', 'SKIP') then
        raise exception using errcode = '22023', message = 'Monthly short-month behavior is invalid';
    end if;
    if p_start_date is null or (p_end_date is not null and p_end_date < p_start_date) then
        raise exception using errcode = '22023', message = 'Schedule date range is invalid';
    end if;
    if p_description is not null and char_length(btrim(p_description)) > 500 then
        raise exception using errcode = '22023', message = 'Expense description cannot exceed 500 characters';
    end if;

    select id, role into member_id, member_role
      from public.budget_members
     where budget_id = p_budget_id
       and user_id = auth.uid()
       and removed_at is null;
    if not found or member_role not in ('OWNER', 'CONTRIBUTOR') then
        raise exception using errcode = '42501', message = 'The current member cannot create an expense schedule';
    end if;
    if not exists (
        select 1 from public.budget_categories
         where budget_id = p_budget_id and id = p_category_id and archived_at is null
    ) then
        raise exception using errcode = '23503', message = 'An active category is required';
    end if;

    insert into public.expense_schedules (
        budget_id, category_id, label_id, created_by_member_id, amount, description,
        frequency, monthly_short_month_behavior, start_date, end_date,
        next_occurrence_on, status
    ) values (
        p_budget_id, p_category_id, p_label_id, member_id, p_amount,
        nullif(btrim(p_description), ''), p_frequency,
        case when p_frequency = 'MONTHLY' then p_monthly_short_month_behavior else 'LAST_DAY' end,
        p_start_date, p_end_date, p_start_date, 'ACTIVE'
    ) returning id into schedule_id;
    return schedule_id;
end;
$function$;

revoke all on function public.create_expense_schedule(uuid, uuid, uuid, numeric, text, date, date, text, text)
    from public, anon, authenticated, service_role;
grant execute on function public.create_expense_schedule(uuid, uuid, uuid, numeric, text, date, date, text, text)
    to authenticated;

create function public.update_expense_schedule_status(
    p_budget_id uuid,
    p_schedule_id uuid,
    p_status text
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;
    if p_status is null or p_status not in ('ACTIVE', 'PAUSED', 'CANCELLED') then
        raise exception using errcode = '22023', message = 'Schedule status is invalid';
    end if;

    -- The update policy limits this to the owner and the schedule's creator.
    update public.expense_schedules
       set status = p_status
     where budget_id = p_budget_id and id = p_schedule_id;
    if not found then
        raise exception using errcode = '42501', message = 'The current member cannot manage this expense schedule';
    end if;
    return p_schedule_id;
end;
$function$;

revoke all on function public.update_expense_schedule_status(uuid, uuid, text)
    from public, anon, authenticated, service_role;
grant execute on function public.update_expense_schedule_status(uuid, uuid, text)
    to authenticated;

create function private.process_due_expense_schedules()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    schedule public.expense_schedules%rowtype;
    target_period_id uuid;
    occurrence_date date;
    following_date date;
    failure_state text;
    failure_message text;
    today_utc date := (clock_timestamp() at time zone 'UTC')::date;
    processed_count integer := 0;
begin
    for schedule in
        select s.*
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

        -- Catch up due occurrences, but stop at the first one without a
        -- matching period. It remains pending on its original date.
        while occurrence_date <= today_utc and processed_count < 1000 loop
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
        if processed_count >= 1000 then
            exit;
        end if;
    end loop;

    return processed_count;
end;
$function$;

revoke all on function private.process_due_expense_schedules()
    from public, anon, authenticated, service_role;

-- Deleting an account removes its personal budgets; schedules must go after the
-- expenses that reference them and before their labels.
create or replace function private.cleanup_personal_budget_dependencies()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
begin
    if old.budget_type <> 'PERSONAL' then
        return old;
    end if;

    delete from public.budget_adjustments
     where budget_id = old.id;

    delete from public.income_corrections
     where budget_id = old.id;

    delete from public.expense_entries
     where budget_id = old.id;

    delete from public.expense_schedules
     where budget_id = old.id;

    delete from public.income_entries
     where budget_id = old.id;

    delete from public.income_schedules
     where budget_id = old.id;

    delete from public.budget_invitations
     where budget_id = old.id;

    delete from public.budget_allocation_items
     where budget_id = old.id;

    delete from public.expense_labels
     where budget_id = old.id;

    delete from public.budget_allocation_sets
     where budget_id = old.id;

    delete from public.budget_categories
     where budget_id = old.id;

    return old;
end;
$function$;

-- After the daily periods (00:00 UTC) and recurring income (00:15 UTC) jobs.
select cron.schedule(
    'spendwise-process-recurring-expenses',
    '20 0 * * *',
    'select private.process_due_expense_schedules();'
);
