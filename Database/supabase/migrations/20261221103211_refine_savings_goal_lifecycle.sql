-- Goals may have no target. Configuration versions protect closed periods.
alter table public.savings_goals alter column target_amount drop not null;
alter table public.savings_goals add column configuration_effective_on date;
update public.savings_goals set configuration_effective_on = (created_at at time zone 'UTC')::date;
alter table public.savings_goals alter column configuration_effective_on set not null;

create function private.set_savings_goal_effective_date()
returns trigger language plpgsql security invoker set search_path = pg_catalog
as $function$
declare
    today date := (clock_timestamp() at time zone 'UTC')::date;
begin
    if tg_op = 'INSERT' then
        new.configuration_effective_on := (new.created_at at time zone 'UTC')::date;
    elsif row(new.target_amount, new.automatic_percentage, new.archived_at)
          is distinct from row(old.target_amount, old.automatic_percentage, old.archived_at) then
        select coalesce(max(ends_on) + 1, today) into new.configuration_effective_on
          from public.budget_periods
         where budget_id = new.budget_id and starts_on <= today and ends_on >= today;
    end if;
    return new;
end;
$function$;
revoke all on function private.set_savings_goal_effective_date() from public, anon, authenticated, service_role;
create trigger savings_goals_effective_date before insert or update on public.savings_goals
    for each row execute function private.set_savings_goal_effective_date();

create table private.savings_goal_versions (
    budget_id uuid not null,
    goal_id uuid not null,
    effective_on date not null,
    target_amount numeric(19,4) check (target_amount > 0),
    automatic_percentage numeric(5,2) check (automatic_percentage between 0.01 and 100),
    archived boolean not null,
    primary key (goal_id, effective_on),
    foreign key (budget_id, goal_id) references public.savings_goals (budget_id, id) on delete cascade
);
revoke all on private.savings_goal_versions from public, anon, authenticated, service_role;
create index savings_goal_versions_budget_date_idx on private.savings_goal_versions (budget_id, effective_on);

insert into private.savings_goal_versions
    (budget_id, goal_id, effective_on, target_amount, automatic_percentage, archived)
select budget_id, id, (created_at at time zone 'UTC')::date, target_amount,
       automatic_percentage, archived_at is not null
from public.savings_goals;

create function private.version_savings_goal()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $function$
declare
    effective date;
begin
    if new.automatic_percentage is null and
       (tg_op = 'INSERT' or old.automatic_percentage is distinct from new.automatic_percentage) then
        raise exception using errcode = '23514', message = 'An automatic percentage is required';
    end if;
    if new.target_amount is not null and new.target_amount <
       (select coalesce(sum(amount), 0) from public.savings_goal_reservations
         where budget_id = new.budget_id and goal_id = new.id) then
        raise exception using errcode = '23514', message = 'Target is below the reserved amount';
    end if;
    if tg_op = 'INSERT' then
        effective := new.configuration_effective_on;
    else
        if row(new.target_amount, new.automatic_percentage, new.archived_at)
           is not distinct from row(old.target_amount, old.automatic_percentage, old.archived_at) then
            return new;
        end if;
        -- Changes take effect after the current period. With no current
        -- period, the next period starts using the new configuration.
        effective := new.configuration_effective_on;
    end if;
    insert into private.savings_goal_versions
        (budget_id, goal_id, effective_on, target_amount, automatic_percentage, archived)
    values (new.budget_id, new.id, effective, new.target_amount,
            new.automatic_percentage, new.archived_at is not null)
    on conflict (goal_id, effective_on) do update
       set target_amount = excluded.target_amount,
           automatic_percentage = excluded.automatic_percentage, archived = excluded.archived;

    -- Check the effective configuration, including other pending changes.
    if exists (
        select 1 from (
            select distinct effective_on from private.savings_goal_versions
             where budget_id = new.budget_id and effective_on >= effective
        ) dates
        where (select coalesce(sum(v.automatic_percentage), 0) from (
            select distinct on (goal_id) goal_id, automatic_percentage, archived
              from private.savings_goal_versions
             where budget_id = new.budget_id and effective_on <= dates.effective_on
             order by goal_id, effective_on desc
        ) v where not v.archived) > 100
    ) then
        raise exception using errcode = '23514', message = 'Automatic savings percentages cannot exceed 100 percent';
    end if;
    return new;
end;
$function$;
revoke all on function private.version_savings_goal() from public, anon, authenticated, service_role;
create trigger savings_goals_version_configuration
    after insert or update on public.savings_goals
    for each row execute function private.version_savings_goal();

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
begin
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
            reserve_amount := round(available_amount * goal_row.automatic_percentage / 100, 4);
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
revoke all on function private.reconcile_savings_reservations(uuid) from public, anon, authenticated, service_role;
