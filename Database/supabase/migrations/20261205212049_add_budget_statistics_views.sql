-- Aggregated read models keep statistics on the database and preserve the
-- row-level security of every source table through SECURITY INVOKER views.

create index income_corrections_annual_idx
    on public.income_corrections (budget_id, occurred_on);

create view public.budget_monthly_movement_statistics
with (security_invoker = true)
as
select
    movements.budget_id,
    date_trunc('month', movements.movement_date)::date as month_start,
    sum(movements.income_amount)::numeric(19, 4) as income_amount,
    sum(movements.expense_amount)::numeric(19, 4) as expense_amount,
    sum(movements.adjustment_amount)::numeric(19, 4) as adjustment_amount
from (
    select budget_id, occurred_on as movement_date, amount as income_amount,
           0::numeric as expense_amount, 0::numeric as adjustment_amount
      from public.income_entries
    union all
    select budget_id, occurred_on, amount_delta, 0::numeric, 0::numeric
      from public.income_corrections
    union all
    select budget_id, spent_on, 0::numeric, amount, 0::numeric
      from public.expense_entries
    union all
    select budget_id, occurred_on, 0::numeric, 0::numeric, amount_delta
      from public.budget_adjustments
) movements
group by movements.budget_id, date_trunc('month', movements.movement_date)::date;

create view public.budget_period_movement_statistics
with (security_invoker = true)
as
select
    movements.budget_id,
    movements.period_id,
    sum(movements.income_amount)::numeric(19, 4) as income_amount,
    sum(movements.expense_amount)::numeric(19, 4) as expense_amount,
    sum(movements.adjustment_amount)::numeric(19, 4) as adjustment_amount
from (
    select budget_id, period_id, amount as income_amount,
           0::numeric as expense_amount, 0::numeric as adjustment_amount
      from public.income_entries
    union all
    select budget_id, period_id, amount_delta, 0::numeric, 0::numeric
      from public.income_corrections
    union all
    select budget_id, period_id, 0::numeric, amount, 0::numeric
      from public.expense_entries
    union all
    select budget_id, period_id, 0::numeric, 0::numeric, amount_delta
      from public.budget_adjustments
) movements
group by movements.budget_id, movements.period_id;

create view public.budget_period_category_statistics
with (security_invoker = true)
as
with allocations as (
    select i.budget_id, i.period_id, s.category_id,
           sum(s.allocated_amount)::numeric(19, 4) as allocated_amount
      from public.income_entries i
      join public.income_allocation_snapshots s
        on s.budget_id = i.budget_id and s.income_entry_id = i.id
     group by i.budget_id, i.period_id, s.category_id
    union all
    select c.budget_id, c.period_id, s.category_id,
           sum(s.allocated_amount)::numeric(19, 4)
      from public.income_corrections c
      join public.income_correction_allocation_snapshots s
        on s.budget_id = c.budget_id and s.income_correction_id = c.id
     group by c.budget_id, c.period_id, s.category_id
), allocation_totals as (
    select budget_id, period_id, category_id,
           sum(allocated_amount)::numeric(19, 4) as allocated_amount
      from allocations
     group by budget_id, period_id, category_id
), expenses as (
    select budget_id, period_id, category_id,
           sum(amount)::numeric(19, 4) as spent_amount
      from public.expense_entries
     group by budget_id, period_id, category_id
), adjustments as (
    select budget_id, period_id, category_id,
           sum(amount_delta)::numeric(19, 4) as adjusted_amount
      from public.budget_adjustments
     group by budget_id, period_id, category_id
), scopes as (
    select budget_id, period_id, category_id from allocation_totals
    union
    select budget_id, period_id, category_id from expenses
    union
    select budget_id, period_id, category_id from adjustments
)
select scopes.budget_id, scopes.period_id, scopes.category_id,
       coalesce(allocation_totals.allocated_amount, 0)::numeric(19, 4) as allocated_amount,
       coalesce(expenses.spent_amount, 0)::numeric(19, 4) as spent_amount,
       coalesce(adjustments.adjusted_amount, 0)::numeric(19, 4) as adjusted_amount,
       (coalesce(allocation_totals.allocated_amount, 0)
        - coalesce(expenses.spent_amount, 0)
        + coalesce(adjustments.adjusted_amount, 0))::numeric(19, 4) as balance_amount
  from scopes
  left join allocation_totals using (budget_id, period_id, category_id)
  left join expenses using (budget_id, period_id, category_id)
  left join adjustments using (budget_id, period_id, category_id);

create view public.budget_period_label_statistics
with (security_invoker = true)
as
select e.budget_id, e.period_id, e.category_id, e.label_id,
       l.name as label_name,
       sum(e.amount)::numeric(19, 4) as spent_amount
  from public.expense_entries e
  join public.expense_labels l
    on l.budget_id = e.budget_id
   and l.category_id = e.category_id
   and l.id = e.label_id
 group by e.budget_id, e.period_id, e.category_id, e.label_id, l.name;

create view public.budget_annual_category_statistics
with (security_invoker = true)
as
select e.budget_id, extract(year from e.spent_on)::integer as year,
       e.category_id, sum(e.amount)::numeric(19, 4) as spent_amount
  from public.expense_entries e
 group by e.budget_id, extract(year from e.spent_on)::integer, e.category_id;

create view public.budget_annual_label_statistics
with (security_invoker = true)
as
select e.budget_id, extract(year from e.spent_on)::integer as year,
       e.category_id, e.label_id, l.name as label_name,
       sum(e.amount)::numeric(19, 4) as spent_amount
  from public.expense_entries e
  join public.expense_labels l
    on l.budget_id = e.budget_id
   and l.category_id = e.category_id
   and l.id = e.label_id
 group by e.budget_id, extract(year from e.spent_on)::integer,
          e.category_id, e.label_id, l.name;

create view public.budget_savings_goal_totals
with (security_invoker = true)
as
select budget_id, goal_id, sum(amount)::numeric(19, 4) as reserved_amount
  from public.savings_goal_reservations
 group by budget_id, goal_id;

create view public.budget_period_savings_reservation_totals
with (security_invoker = true)
as
select budget_id, period_id, sum(amount)::numeric(19, 4) as reserved_amount
  from public.savings_goal_reservations
 group by budget_id, period_id;

revoke all on public.budget_monthly_movement_statistics,
    public.budget_period_movement_statistics,
    public.budget_period_category_statistics,
    public.budget_period_label_statistics,
    public.budget_annual_category_statistics,
    public.budget_annual_label_statistics,
    public.budget_savings_goal_totals,
    public.budget_period_savings_reservation_totals
    from public, anon;
grant select on public.budget_monthly_movement_statistics,
    public.budget_period_movement_statistics,
    public.budget_period_category_statistics,
    public.budget_period_label_statistics,
    public.budget_annual_category_statistics,
    public.budget_annual_label_statistics,
    public.budget_savings_goal_totals,
    public.budget_period_savings_reservation_totals
    to authenticated;
