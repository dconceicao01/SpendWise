-- The same date limits written flat. Nested BETWEEN conditions change their text
-- after a backup and restore, and the restored copy then looks different.
alter table public.budgets
    drop constraint budgets_reasonable_dates,
    add constraint budgets_reasonable_dates check (
        period_anchor_start >= date '2000-01-01' and period_anchor_start <= date '2199-12-31'
        and period_end_on >= date '2000-01-01' and period_end_on <= date '2199-12-31'
    );
alter table public.income_schedules
    drop constraint income_schedules_reasonable_dates,
    add constraint income_schedules_reasonable_dates check (
        start_date >= date '2000-01-01' and start_date <= date '2199-12-31'
        and end_date >= date '2000-01-01' and end_date <= date '2199-12-31'
    );
alter table public.expense_schedules
    drop constraint expense_schedules_reasonable_dates,
    add constraint expense_schedules_reasonable_dates check (
        start_date >= date '2000-01-01' and start_date <= date '2199-12-31'
        and end_date >= date '2000-01-01' and end_date <= date '2199-12-31'
    );
