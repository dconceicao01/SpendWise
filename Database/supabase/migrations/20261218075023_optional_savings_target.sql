-- Allow open-ended goals without rewriting historical goals. New goals require a percentage.
alter table public.savings_goals alter column target_amount drop not null;

create or replace function private.validate_savings_goal_write()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
    total_percentage numeric(7, 2);
begin
    -- Preserve legacy manual-only goals until they are explicitly updated.
    if tg_op = 'INSERT' then
        if new.automatic_percentage is null then
            raise exception using errcode = '23514', message = 'Automatic percentage is required';
        end if;
    elsif old.automatic_percentage is not null and new.automatic_percentage is null then
        raise exception using errcode = '23514', message = 'Automatic percentage is required';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(new.budget_id::text || ':savings-goals', 0));
    if tg_op = 'INSERT' then
        new.created_by_member_id := private.current_budget_member_id(new.budget_id);
    end if;
    if tg_op = 'UPDATE' then
        if new.budget_id <> old.budget_id or new.created_by_member_id <> old.created_by_member_id then
            raise exception using errcode = '23514', message = 'Savings goal ownership cannot be changed';
        end if;
        if row(new.name, new.target_amount, new.target_date, new.automatic_percentage, new.archived_at)
           is not distinct from row(old.name, old.target_amount, old.target_date, old.automatic_percentage, old.archived_at) then
            return new;
        end if;
    end if;
    select coalesce(sum(g.automatic_percentage), 0)
      into total_percentage
      from public.savings_goals g
     where g.budget_id = new.budget_id and g.archived_at is null
       and g.automatic_percentage is not null
       and (tg_op <> 'UPDATE' or g.id <> new.id);
    if new.archived_at is null then
        total_percentage := total_percentage + coalesce(new.automatic_percentage, 0);
    end if;
    if total_percentage > 100 then
        raise exception using errcode = '23514', message = 'Automatic savings percentages cannot exceed 100 percent';
    end if;
    new.name := btrim(new.name);
    new.updated_at := now();
    return new;
end;
$function$;

create or replace function private.reconcile_savings_reservations(p_budget_id uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    period_row record;
    goal_row record;
    net_amount numeric(19, 4);
    available_amount numeric(19, 4);
    manual_amount numeric(19, 4);
    prior_amount numeric(19, 4);
    reserve_amount numeric(19, 4);
    pct numeric(5, 2);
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
          left join public.savings_goals g on g.budget_id = r.budget_id and g.id = r.goal_id
         where r.budget_id = p_budget_id and r.period_id = period_row.id
           and (r.reservation_type = 'MANUAL'
                or g.archived_at is not null
                or g.automatic_percentage is null);
        available_amount := greatest(net_amount - manual_amount, 0);
        for goal_row in
            select g.* from public.savings_goals g
             where g.budget_id = p_budget_id and g.archived_at is null
               and g.automatic_percentage is not null
             order by g.created_at, g.id
        loop
            select coalesce(r.percentage_snapshot, goal_row.automatic_percentage)
              into pct from public.savings_goal_reservations r
             where r.budget_id = p_budget_id and r.goal_id = goal_row.id
               and r.period_id = period_row.id and r.reservation_type = 'AUTOMATIC';
            pct := coalesce(pct, goal_row.automatic_percentage);
            select coalesce(sum(r.amount), 0) into prior_amount
              from public.savings_goal_reservations r
              join public.budget_periods p on p.budget_id = r.budget_id and p.id = r.period_id
             where r.budget_id = p_budget_id and r.goal_id = goal_row.id
               and (
                    p.starts_on < period_row.starts_on
                    or (p.id = period_row.id and r.reservation_type = 'MANUAL')
               );
            reserve_amount := least(
                round(available_amount * pct / 100, 4),
                case when goal_row.target_amount is null then round(available_amount * pct / 100, 4) else greatest(goal_row.target_amount - prior_amount, 0) end
            );
            insert into public.savings_goal_reservations
                (budget_id, goal_id, period_id, reservation_type, amount, percentage_snapshot)
            values (p_budget_id, goal_row.id, period_row.id, 'AUTOMATIC', reserve_amount, pct)
            on conflict (budget_id, goal_id, period_id) where reservation_type = 'AUTOMATIC'
            do update set amount = excluded.amount
            where savings_goal_reservations.amount is distinct from excluded.amount;
            if found then changed_count := changed_count + 1; end if;
        end loop;
    end loop;
    return changed_count;
end;
$function$;
