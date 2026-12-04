-- Virtual savings goals reserve unspent budget-period capacity. They do not
-- create expenses, move money, or carry category balances between periods.
create table public.savings_goals (
    id uuid primary key default gen_random_uuid(),
    budget_id uuid not null references public.budgets (id) on delete cascade,
    created_by_member_id uuid not null,
    name text not null check (length(btrim(name)) between 1 and 120),
    target_amount numeric(19, 4) not null check (target_amount > 0),
    target_date date,
    automatic_percentage numeric(5, 2)
        check (automatic_percentage is null or automatic_percentage between 0.01 and 100),
    archived_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (budget_id, id),
    foreign key (budget_id, created_by_member_id)
        references public.budget_members (budget_id, id) on delete restrict
);

create index savings_goals_budget_active_idx
    on public.savings_goals (budget_id, created_at) where archived_at is null;

create table public.savings_goal_reservations (
    id uuid primary key default gen_random_uuid(),
    budget_id uuid not null,
    goal_id uuid not null,
    period_id uuid not null,
    created_by_member_id uuid,
    reservation_type text not null check (reservation_type in ('MANUAL', 'AUTOMATIC')),
    amount numeric(19, 4) not null check (amount >= 0),
    percentage_snapshot numeric(5, 2)
        check (percentage_snapshot is null or percentage_snapshot between 0.01 and 100),
    created_at timestamptz not null default now(),
    unique (budget_id, id),
    foreign key (budget_id, goal_id)
        references public.savings_goals (budget_id, id) on delete cascade,
    foreign key (budget_id, period_id)
        references public.budget_periods (budget_id, id) on delete cascade,
    foreign key (budget_id, created_by_member_id)
        references public.budget_members (budget_id, id) on delete set null (created_by_member_id),
    check ((reservation_type = 'AUTOMATIC') = (percentage_snapshot is not null))
);

create unique index savings_goal_one_automatic_reservation_per_period_idx
    on public.savings_goal_reservations (budget_id, goal_id, period_id)
    where reservation_type = 'AUTOMATIC';
create index savings_goal_reservations_period_idx
    on public.savings_goal_reservations (budget_id, period_id, goal_id);
create index savings_goal_reservations_goal_idx
    on public.savings_goal_reservations (budget_id, goal_id, created_at);

alter table public.savings_goals enable row level security;
alter table public.savings_goal_reservations enable row level security;
revoke all on public.savings_goals, public.savings_goal_reservations from anon, authenticated;
grant select on public.savings_goals, public.savings_goal_reservations to authenticated;
grant insert (budget_id, name, target_amount, target_date, automatic_percentage)
    on public.savings_goals to authenticated;
grant update (name, target_amount, target_date, automatic_percentage, archived_at)
    on public.savings_goals to authenticated;
grant insert (budget_id, goal_id, period_id, reservation_type, amount)
    on public.savings_goal_reservations to authenticated;

create policy savings_goals_select_active_member
    on public.savings_goals for select to authenticated
    using ((select private.current_budget_member_role(budget_id)) is not null);
create policy savings_goals_insert_contributor
    on public.savings_goals for insert to authenticated
    with check (
        (select private.current_budget_member_role(budget_id)) in ('OWNER', 'CONTRIBUTOR')
        and created_by_member_id = (select private.current_budget_member_id(budget_id))
    );
create policy savings_goals_update_contributor
    on public.savings_goals for update to authenticated
    using ((select private.current_budget_member_role(budget_id)) in ('OWNER', 'CONTRIBUTOR'))
    with check ((select private.current_budget_member_role(budget_id)) in ('OWNER', 'CONTRIBUTOR'));
create policy savings_reservations_select_active_member
    on public.savings_goal_reservations for select to authenticated
    using ((select private.current_budget_member_role(budget_id)) is not null);
create policy savings_reservations_insert_contributor
    on public.savings_goal_reservations for insert to authenticated
    with check (
        reservation_type = 'MANUAL'
        and percentage_snapshot is null
        and amount > 0
        and (select private.current_budget_member_role(budget_id)) in ('OWNER', 'CONTRIBUTOR')
        and created_by_member_id = (select private.current_budget_member_id(budget_id))
    );

create function private.validate_savings_goal_write()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
    total_percentage numeric(7, 2);
begin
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

revoke all on function private.validate_savings_goal_write()
    from public, anon, authenticated, service_role;
create trigger savings_goals_validate_write
    before insert or update on public.savings_goals
    for each row execute function private.validate_savings_goal_write();

create function private.validate_manual_savings_reservation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    period_row public.budget_periods%rowtype;
    net_amount numeric(19, 4);
    already_reserved numeric(19, 4);
    goal_target numeric(19, 4);
    goal_reserved numeric(19, 4);
begin
    if new.reservation_type <> 'MANUAL' then
        raise exception using errcode = '23514', message = 'Automatic reservations are internal';
    end if;
    new.created_by_member_id := private.current_budget_member_id(new.budget_id);
    perform pg_advisory_xact_lock(hashtextextended(new.budget_id::text || ':' || new.period_id::text || ':savings', 0));
    select * into period_row from public.budget_periods
     where budget_id = new.budget_id and id = new.period_id;
    if not found then
        raise exception using errcode = '23503', message = 'Budget period is unavailable';
    end if;
    select target_amount into goal_target from public.savings_goals
     where budget_id = new.budget_id and id = new.goal_id and archived_at is null;
    if not found then
        raise exception using errcode = '23503', message = 'Savings goal is unavailable';
    end if;
    select coalesce((select sum(amount) from public.income_entries where budget_id = new.budget_id and period_id = new.period_id), 0)
         + coalesce((select sum(amount_delta) from public.income_corrections where budget_id = new.budget_id and period_id = new.period_id), 0)
         - coalesce((select sum(amount) from public.expense_entries where budget_id = new.budget_id and period_id = new.period_id), 0)
         + coalesce((select sum(amount_delta) from public.budget_adjustments where budget_id = new.budget_id and period_id = new.period_id), 0)
      into net_amount;
    select coalesce(sum(amount), 0) into already_reserved
      from public.savings_goal_reservations
     where budget_id = new.budget_id and period_id = new.period_id;
    select coalesce(sum(amount), 0) into goal_reserved
      from public.savings_goal_reservations
     where budget_id = new.budget_id and goal_id = new.goal_id;
    if new.amount > greatest(net_amount - already_reserved, 0) then
        raise exception using errcode = '23514', message = 'Reservation exceeds the unspent amount in this period';
    end if;
    if goal_reserved + new.amount > goal_target then
        raise exception using errcode = '23514', message = 'Reservation exceeds the savings goal target';
    end if;
    return new;
end;
$function$;

revoke all on function private.validate_manual_savings_reservation()
    from public, anon, authenticated, service_role;
create trigger savings_reservations_validate_manual
    before insert on public.savings_goal_reservations
    for each row when (new.reservation_type = 'MANUAL')
    execute function private.validate_manual_savings_reservation();

create function private.reconcile_savings_reservations(p_budget_id uuid)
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
                greatest(goal_row.target_amount - prior_amount, 0)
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

revoke all on function private.reconcile_savings_reservations(uuid)
    from public, anon, authenticated, service_role;

create function private.refresh_savings_reservations_after_movement()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
    perform private.reconcile_savings_reservations(coalesce(new.budget_id, old.budget_id));
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$function$;
revoke all on function private.refresh_savings_reservations_after_movement()
    from public, anon, authenticated, service_role;

create trigger income_entries_reconcile_savings
    after insert or update or delete on public.income_entries
    for each row execute function private.refresh_savings_reservations_after_movement();
create trigger income_corrections_reconcile_savings
    after insert or update or delete on public.income_corrections
    for each row execute function private.refresh_savings_reservations_after_movement();
create trigger expenses_reconcile_savings
    after insert or update or delete on public.expense_entries
    for each row execute function private.refresh_savings_reservations_after_movement();
create trigger adjustments_reconcile_savings
    after insert or update or delete on public.budget_adjustments
    for each row execute function private.refresh_savings_reservations_after_movement();
create trigger manual_savings_reservations_reconcile
    after insert on public.savings_goal_reservations
    for each row when (new.reservation_type = 'MANUAL')
    execute function private.refresh_savings_reservations_after_movement();

select cron.schedule(
    'spendwise-reconcile-savings-goals',
    '10 0 * * *',
    $job$select private.reconcile_savings_reservations(b.id) from public.budgets b where b.archived_at is null;$job$
);
