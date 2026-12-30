-- Money is kept in amounts that exist in its currency.
-- Dividing an income by percentages used to keep four decimals, so a category
-- could receive 411.4755 euros. Now the division is made in cents, and the cents
-- left over go to the largest remainders, so the parts still add up exactly.

-- The decimals of a currency (ISO 4217), the same ones the app writes.
create function private.currency_decimals(p_currency_code text)
returns integer
language sql
immutable
set search_path = pg_catalog
as $function$
    select case
        when p_currency_code in ('BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW',
            'PYG', 'RWF', 'UGX', 'UYI', 'VND', 'VUV', 'XAF', 'XOF', 'XPF') then 0
        when p_currency_code in ('BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND') then 3
        when p_currency_code in ('CLF', 'UYW') then 4
        else 2
    end
$function$;

-- Divides an amount, which may be negative, by the percentages of an allocation
-- set. An amount finer than the currency, recorded before the app refused it,
-- keeps the four decimals it needs to add up.
create function private.split_by_percentage(
    p_budget_id uuid,
    p_allocation_set_id uuid,
    p_amount numeric
)
returns table (category_id uuid, percentage_basis_points integer, allocated_amount numeric)
language sql
stable
security invoker
set search_path = pg_catalog
as $function$
    with currency as (
        select private.currency_decimals(b.currency_code) as decimals
          from public.budgets b
         where b.id = p_budget_id
    ), scale as (
        select case when p_amount = trunc(p_amount, c.decimals) then c.decimals else 4 end as decimals
          from currency c
    ), shares as (
        select i.category_id, i.percentage_basis_points, s.decimals,
               p_amount * i.percentage_basis_points / 10000 as exact_amount,
               trunc(p_amount * i.percentage_basis_points / 10000, s.decimals) as base_amount
          from public.budget_allocation_items i
         cross join scale s
         where i.budget_id = p_budget_id and i.allocation_set_id = p_allocation_set_id
    ), ranked as (
        select shares.*,
               row_number() over (
                   order by abs(exact_amount - base_amount) desc, category_id
               ) as remainder_rank,
               abs(p_amount - sum(base_amount) over ()) * power(10::numeric, decimals) as units_left
          from shares
    )
    select r.category_id, r.percentage_basis_points,
           r.base_amount + case
               when r.remainder_rank <= r.units_left
                   then sign(p_amount) * power(10::numeric, -r.decimals)
               else 0
           end
      from ranked r
$function$;

revoke all on function private.currency_decimals(text) from public, anon, authenticated, service_role;
revoke all on function private.split_by_percentage(uuid, uuid, numeric)
    from public, anon, authenticated, service_role;
-- Recording income runs with the permissions of the person who records it.
grant execute on function private.currency_decimals(text) to authenticated;
grant execute on function private.split_by_percentage(uuid, uuid, numeric) to authenticated;

create or replace function private.assert_income_snapshots_reconcile()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
declare
    v_entry_id uuid;
    v_entry_budget_id uuid;
    v_entry_amount numeric(19, 4);
    v_allocation_set_id uuid;
    snapshot_count bigint;
    total_basis_points bigint;
    total_allocated numeric(19, 4);
    item_count bigint;
begin
    if tg_table_name = 'income_entries' then
        if tg_op = 'DELETE' then
            return null;
        end if;
        v_entry_id := new.id;
        v_entry_budget_id := new.budget_id;
    elsif tg_op = 'DELETE' then
        v_entry_id := old.income_entry_id;
        v_entry_budget_id := old.budget_id;
    else
        v_entry_id := new.income_entry_id;
        v_entry_budget_id := new.budget_id;
    end if;

    select ie.amount, ie.allocation_set_id
      into v_entry_amount, v_allocation_set_id
      from public.income_entries
       as ie
     where ie.id = v_entry_id and ie.budget_id = v_entry_budget_id;

    if not found then
        return null;
    end if;

    select count(*), coalesce(sum(percentage_basis_points), 0),
           coalesce(sum(allocated_amount), 0)
      into snapshot_count, total_basis_points, total_allocated
      from public.income_allocation_snapshots
     where income_entry_id = v_entry_id and budget_id = v_entry_budget_id;

    select count(*) into item_count
      from public.budget_allocation_items i
     where i.budget_id = v_entry_budget_id
       and i.allocation_set_id = v_allocation_set_id;

    if snapshot_count = 0 or total_basis_points <> 10000
       or total_allocated <> v_entry_amount or snapshot_count <> item_count then
        raise exception using
            errcode = '23514',
            message = 'Income snapshots must reconcile to the amount and allocation set';
    end if;

    if exists (
        select 1
          from public.budget_allocation_items i
          left join public.income_allocation_snapshots s
            on s.income_entry_id = v_entry_id
           and s.budget_id = i.budget_id
           and s.category_id = i.category_id
         where i.budget_id = v_entry_budget_id
           and i.allocation_set_id = v_allocation_set_id
           and (s.income_entry_id is null
                or s.percentage_basis_points <> i.percentage_basis_points)
    ) then
        raise exception using
            errcode = '23514',
            message = 'Income snapshots must match the selected allocation set';
    end if;

    if exists (
        select 1
          from private.split_by_percentage(v_entry_budget_id, v_allocation_set_id, v_entry_amount) r
          join public.income_allocation_snapshots s
            on s.income_entry_id = v_entry_id
           and s.budget_id = v_entry_budget_id
           and s.category_id = r.category_id
         where s.allocated_amount <> r.allocated_amount
    ) then
        raise exception using
            errcode = '23514',
            message = 'Income snapshots must use deterministic remainder allocation';
    end if;

    return null;
end;
$function$;

create or replace function public.record_income(
    p_budget_id uuid,
    p_period_id uuid,
    p_amount numeric,
    p_occurred_on date,
    p_schedule_id uuid default null,
    p_scheduled_for date default null,
    p_recorder_member_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
    actor_member_id uuid;
    actor_role text;
    income_member_id uuid;
    schedule public.income_schedules%rowtype;
    allocation_id uuid;
    income_id uuid;
    total_basis_points bigint;
    item_count bigint;
begin
    if p_amount is null or p_amount <= 0 or p_amount <> trunc(p_amount, 4) then
        raise exception using errcode = '22023', message = 'Income amount must be positive with at most four decimal places';
    end if;

    if auth.uid() is null then
        if current_user <> 'postgres'
           or p_schedule_id is null
           or p_scheduled_for is null
           or p_recorder_member_id is null
           or p_occurred_on <> p_scheduled_for then
            raise exception using errcode = '42501', message = 'Authentication is required';
        end if;

        select * into schedule
          from public.income_schedules s
         where s.budget_id = p_budget_id
           and s.id = p_schedule_id
           and s.status = 'ACTIVE'
           and s.next_occurrence_on = p_scheduled_for
           and s.amount = p_amount
           and s.created_by_member_id = p_recorder_member_id
           and s.income_member_id = p_recorder_member_id
         for update;
        if not found then
            raise exception using errcode = '42501', message = 'Scheduled income is no longer active';
        end if;
        actor_member_id := schedule.created_by_member_id;
        income_member_id := schedule.income_member_id;
    else
        if p_schedule_id is not null or p_scheduled_for is not null or p_recorder_member_id is not null then
            raise exception using errcode = '42501', message = 'Scheduled income is processed only by the system';
        end if;
        select id, role into actor_member_id, actor_role
          from public.budget_members
         where budget_id = p_budget_id
           and user_id = auth.uid()
           and removed_at is null;
        if not found or actor_role not in ('OWNER', 'CONTRIBUTOR') then
            raise exception using errcode = '42501', message = 'The current member cannot record income';
        end if;
        income_member_id := actor_member_id;
    end if;

    if p_schedule_id is not null then
        select role into actor_role
          from public.budget_members
         where budget_id = p_budget_id
           and id = actor_member_id
           and removed_at is null;
        if not found or actor_role not in ('OWNER', 'CONTRIBUTOR') then
            raise exception using errcode = '42501', message = 'The schedule creator cannot record income';
        end if;
        select id into income_id
          from public.income_entries
         where budget_id = p_budget_id
           and schedule_id = p_schedule_id
           and scheduled_for = p_scheduled_for;
        if found then
            return income_id;
        end if;
    end if;

    perform pg_advisory_xact_lock(
        hashtextextended(p_budget_id::text || ':allocation-activation', 0)
    );

    select id into allocation_id
      from public.budget_allocation_sets
     where budget_id = p_budget_id and status = 'ACTIVE';
    if not found then
        raise exception using errcode = '23514', message = 'The budget has no active allocation set';
    end if;

    select count(*), coalesce(sum(i.percentage_basis_points), 0)
      into item_count, total_basis_points
      from public.budget_allocation_items i
      join public.budget_categories c
        on c.budget_id = i.budget_id and c.id = i.category_id
     where i.budget_id = p_budget_id
       and i.allocation_set_id = allocation_id
       and c.archived_at is null;
    if item_count = 0 or total_basis_points <> 10000 then
        raise exception using errcode = '23514', message = 'The active allocation set must total 100 percent';
    end if;

    insert into public.income_entries (
        budget_id, period_id, income_member_id, recorded_by_member_id,
        allocation_set_id, schedule_id, scheduled_for, amount, occurred_on
    ) values (
        p_budget_id, p_period_id, income_member_id, actor_member_id,
        allocation_id, p_schedule_id, p_scheduled_for, p_amount, p_occurred_on
    ) returning id into income_id;

    insert into public.income_allocation_snapshots (
        budget_id, income_entry_id, category_id, percentage_basis_points, allocated_amount
    )
    select p_budget_id, income_id, category_id, percentage_basis_points,
           allocated_amount
      from private.split_by_percentage(p_budget_id, allocation_id, p_amount);

    return income_id;
end;
$function$;

create or replace function private.assert_income_correction_consistent()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
declare
    correction_id uuid;
    correction_budget_id uuid;
    correction_income_id uuid;
    correction_allocation_id uuid;
    correction_delta numeric(19, 4);
    income_amount numeric(19, 4);
    snapshot_count bigint;
    allocation_item_count bigint;
    total_basis_points bigint;
    total_allocated numeric(19, 4);
begin
    if tg_table_name = 'income_corrections' then
        if tg_op = 'DELETE' then
            return null;
        end if;
        correction_id := new.id;
        correction_budget_id := new.budget_id;
    elsif tg_op = 'DELETE' then
        correction_id := old.income_correction_id;
        correction_budget_id := old.budget_id;
    else
        correction_id := new.income_correction_id;
        correction_budget_id := new.budget_id;
    end if;

    select c.income_entry_id, c.allocation_set_id, c.amount_delta
      into correction_income_id, correction_allocation_id, correction_delta
      from public.income_corrections c
     where c.budget_id = correction_budget_id and c.id = correction_id;
    if not found then
        return null;
    end if;

    select i.amount into income_amount
      from public.income_entries i
     where i.budget_id = correction_budget_id and i.id = correction_income_id;
    if not found then
        raise exception using errcode = '23514',
            message = 'An income correction must reference an income in the same budget';
    end if;
    if not exists (
        select 1 from public.budget_allocation_sets a
         where a.budget_id = correction_budget_id
           and a.id = correction_allocation_id
           and a.status = 'ACTIVE'
    ) then
        raise exception using errcode = '23514',
            message = 'An income correction must use the active allocation set';
    end if;

    if exists (
        select 1
          from public.income_corrections c
         where c.budget_id = correction_budget_id
           and c.income_entry_id = correction_income_id
         group by c.income_entry_id
        having income_amount + sum(c.amount_delta) < 0
    ) then
        raise exception using errcode = '23514',
            message = 'Income corrections cannot reduce an income below zero';
    end if;

    select count(*), coalesce(sum(s.percentage_basis_points), 0),
           coalesce(sum(s.allocated_amount), 0)
      into snapshot_count, total_basis_points, total_allocated
      from public.income_correction_allocation_snapshots s
     where s.budget_id = correction_budget_id
       and s.income_correction_id = correction_id;
    select count(*), coalesce(sum(i.percentage_basis_points), 0)
      into allocation_item_count, total_basis_points
      from public.budget_allocation_items i
      join public.budget_categories c
        on c.budget_id = i.budget_id and c.id = i.category_id
     where i.budget_id = correction_budget_id
       and i.allocation_set_id = correction_allocation_id
       and c.archived_at is null;
    if snapshot_count = 0 or snapshot_count <> allocation_item_count
       or total_basis_points <> 10000 or total_allocated <> correction_delta then
        raise exception using errcode = '23514',
            message = 'Income correction category allocations must reconcile to the correction amount';
    end if;

    if exists (
        select 1
          from private.split_by_percentage(
                   correction_budget_id, correction_allocation_id, correction_delta) r
          join public.budget_categories c
            on c.budget_id = correction_budget_id and c.id = r.category_id
           and c.archived_at is null
          left join public.income_correction_allocation_snapshots s
            on s.budget_id = correction_budget_id
           and s.income_correction_id = correction_id
           and s.category_id = r.category_id
         where s.income_correction_id is null
            or s.percentage_basis_points <> r.percentage_basis_points
            or s.allocated_amount <> r.allocated_amount
    ) then
        raise exception using errcode = '23514',
            message = 'Income correction allocations must match the original income allocation';
    end if;

    return null;
end;
$function$;

create or replace function public.record_income_correction(
    p_budget_id uuid,
    p_income_entry_id uuid,
    p_period_id uuid,
    p_amount_delta numeric,
    p_occurred_on date,
    p_reason text
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
    actor_member_id uuid;
    actor_role text;
    income_row public.income_entries%rowtype;
    allocation_id uuid;
    item_count bigint;
    total_basis_points bigint;
    correction_id uuid;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;
    if p_amount_delta is null or p_amount_delta = 0 or p_amount_delta <> trunc(p_amount_delta, 4) then
        raise exception using errcode = '22023', message = 'Correction must be non-zero with at most four decimal places';
    end if;
    if p_reason is null or length(btrim(p_reason)) not between 1 and 500 then
        raise exception using errcode = '22023', message = 'Correction reason is required and cannot exceed 500 characters';
    end if;
    if p_occurred_on is null then
        raise exception using errcode = '22023', message = 'Correction date is required';
    end if;

    select id, role into actor_member_id, actor_role
      from public.budget_members
     where budget_id = p_budget_id
       and user_id = auth.uid()
       and removed_at is null;
    if not found or actor_role not in ('OWNER', 'CONTRIBUTOR') then
        raise exception using errcode = '42501', message = 'The current member cannot correct income';
    end if;

    perform pg_advisory_xact_lock(
        hashtextextended(p_budget_id::text || ':income-correction:' || p_income_entry_id::text, 0)
    );
    select * into income_row
      from public.income_entries i
     where i.budget_id = p_budget_id and i.id = p_income_entry_id;
    if not found then
        raise exception using errcode = '23503', message = 'Income entry does not exist in this budget';
    end if;
    perform pg_advisory_xact_lock(
        hashtextextended(p_budget_id::text || ':allocation-activation', 0)
    );
    select id into allocation_id
      from public.budget_allocation_sets
     where budget_id = p_budget_id and status = 'ACTIVE';
    if not found then
        raise exception using errcode = '23514', message = 'The budget has no active allocation set';
    end if;
    select count(*), coalesce(sum(i.percentage_basis_points), 0)
      into item_count, total_basis_points
      from public.budget_allocation_items i
      join public.budget_categories c
        on c.budget_id = i.budget_id and c.id = i.category_id
     where i.budget_id = p_budget_id
       and i.allocation_set_id = allocation_id
       and c.archived_at is null;
    if item_count = 0 or total_basis_points <> 10000 then
        raise exception using errcode = '23514', message = 'The active allocation set must total 100 percent';
    end if;
    if income_row.amount + coalesce((
        select sum(c.amount_delta)
          from public.income_corrections c
         where c.budget_id = p_budget_id and c.income_entry_id = p_income_entry_id
    ), 0) + p_amount_delta < 0 then
        raise exception using errcode = '22023', message = 'Corrections cannot reduce income below zero';
    end if;

    insert into public.income_corrections (
        budget_id, income_entry_id, period_id, allocation_set_id, recorded_by_member_id,
        amount_delta, reason, occurred_on
    ) values (
        p_budget_id, p_income_entry_id, p_period_id, allocation_id, actor_member_id,
        p_amount_delta, btrim(p_reason), p_occurred_on
    ) returning id into correction_id;

    insert into public.income_correction_allocation_snapshots (
        budget_id, income_correction_id, category_id,
        percentage_basis_points, allocated_amount
    )
    select p_budget_id, correction_id, r.category_id, r.percentage_basis_points,
           r.allocated_amount
      from private.split_by_percentage(p_budget_id, allocation_id, p_amount_delta) r
      join public.budget_categories c
        on c.budget_id = p_budget_id and c.id = r.category_id
     where c.archived_at is null;

    return correction_id;
end;
$function$;

create or replace function private.reconcile_savings_reservations(p_budget_id uuid)
returns integer language plpgsql security definer set search_path = pg_catalog
as $function$
declare
    period_row record;
    goal_row record;
    net_amount numeric(19,4);
    available_amount numeric(19,4);
    manual_amount numeric(19,4);
    prior_amount numeric(19,4);
    reserve_amount numeric(19,4);
    changed_count integer := 0;
    decimals integer;
begin
    select private.currency_decimals(b.currency_code) into decimals
      from public.budgets b where b.id = p_budget_id;
    for period_row in
        select p.* from public.budget_periods p
         where p.budget_id = p_budget_id and p.ends_on < (clock_timestamp() at time zone 'UTC')::date
         order by p.starts_on
    loop
        perform pg_advisory_xact_lock(hashtextextended(p_budget_id::text || ':' || period_row.id::text || ':savings', 0));
        select coalesce((select sum(amount) from public.income_entries where budget_id = p_budget_id and period_id = period_row.id), 0)
             + coalesce((select sum(amount_delta) from public.income_corrections where budget_id = p_budget_id and period_id = period_row.id), 0)
             - coalesce((select sum(amount) from public.expense_entries where budget_id = p_budget_id and period_id = period_row.id), 0)
             + coalesce((select sum(amount_delta) from public.budget_adjustments where budget_id = p_budget_id and period_id = period_row.id), 0)
          into net_amount;
        select coalesce(sum(r.amount), 0) into manual_amount
          from public.savings_goal_reservations r
         where r.budget_id = p_budget_id and r.period_id = period_row.id and r.reservation_type = 'MANUAL';
        available_amount := greatest(net_amount - manual_amount, 0);
        for goal_row in
            select distinct on (v.goal_id) v.goal_id, v.target_amount, v.automatic_percentage, v.archived
              from private.savings_goal_versions v
             where v.budget_id = p_budget_id and v.effective_on <= period_row.ends_on
             order by v.goal_id, v.effective_on desc
        loop
            if goal_row.archived or goal_row.automatic_percentage is null then continue; end if;
            select coalesce(sum(r.amount), 0) into prior_amount
              from public.savings_goal_reservations r
              join public.budget_periods p on p.budget_id = r.budget_id and p.id = r.period_id
             where r.budget_id = p_budget_id and r.goal_id = goal_row.goal_id
               and (p.starts_on < period_row.starts_on
                    or (p.id = period_row.id and r.reservation_type = 'MANUAL'));
            -- Rounded down, so several goals never reserve more than there is.
            reserve_amount := trunc(available_amount * goal_row.automatic_percentage / 100, decimals);
            if goal_row.target_amount is not null then
                reserve_amount := least(reserve_amount, greatest(goal_row.target_amount - prior_amount, 0));
            end if;
            insert into public.savings_goal_reservations
                (budget_id, goal_id, period_id, reservation_type, amount, percentage_snapshot)
            values (p_budget_id, goal_row.goal_id, period_row.id, 'AUTOMATIC', reserve_amount, goal_row.automatic_percentage)
            on conflict (budget_id, goal_id, period_id) where reservation_type = 'AUTOMATIC'
            do update set amount = excluded.amount, percentage_snapshot = excluded.percentage_snapshot
              where savings_goal_reservations.amount is distinct from excluded.amount
                 or savings_goal_reservations.percentage_snapshot is distinct from excluded.percentage_snapshot;
            if found then changed_count := changed_count + 1; end if;
        end loop;
    end loop;
    return changed_count;
end;
$function$;

create or replace function private.budget_member_balances(p_budget_id uuid)
returns table (member_id uuid, balance numeric)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    with expenses as (
        select p.expense_id, p.paid_by_member_id, p.amount,
               private.corrected_expense_amount(p.expense_id) as corrected_amount
          from private.expense_payments p
         where p.budget_id = p_budget_id
    ), debts as (
        select s.member_id as debtor_id, e.paid_by_member_id as creditor_id,
               case when e.corrected_amount = e.amount then s.amount
                    else round(s.amount * e.corrected_amount / e.amount, (
                        select private.currency_decimals(b.currency_code)
                          from public.budgets b where b.id = p_budget_id))
               end as amount
          from expenses e
          join private.expense_shares s on s.expense_id = e.expense_id
         where s.member_id <> e.paid_by_member_id
        union all
        -- Paying someone back is a debt in the opposite direction.
        select t.to_member_id, t.from_member_id, t.amount
          from private.budget_settlements t
         where t.budget_id = p_budget_id and t.voided_at is null
    ), changes as (
        select d.creditor_id as member_id, d.amount from debts d
        union all
        select d.debtor_id, -d.amount from debts d
    )
    select m.id, coalesce(sum(c.amount), 0)
      from public.budget_members m
      left join changes c on c.member_id = m.id
     where m.budget_id = p_budget_id
     group by m.id
$function$;

-- Divide what is already recorded again. The totals do not change: only parts of
-- a cent move between the categories of the same income. The checks are paused
-- because an old correction may belong to percentages that are no longer active.
alter table public.income_allocation_snapshots disable trigger user;
alter table public.income_correction_allocation_snapshots disable trigger user;

update public.income_allocation_snapshots s
   set allocated_amount = r.allocated_amount
  from public.income_entries i
 cross join lateral private.split_by_percentage(i.budget_id, i.allocation_set_id, i.amount) r
 where s.budget_id = i.budget_id and s.income_entry_id = i.id
   and s.category_id = r.category_id
   and s.allocated_amount <> r.allocated_amount;

update public.income_correction_allocation_snapshots s
   set allocated_amount = r.allocated_amount
  from public.income_corrections c
 cross join lateral private.split_by_percentage(c.budget_id, c.allocation_set_id, c.amount_delta) r
 where s.budget_id = c.budget_id and s.income_correction_id = c.id
   and s.category_id = r.category_id
   and s.allocated_amount <> r.allocated_amount;

alter table public.income_allocation_snapshots enable trigger user;
alter table public.income_correction_allocation_snapshots enable trigger user;
