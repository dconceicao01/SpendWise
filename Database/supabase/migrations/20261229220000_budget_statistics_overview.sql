-- What a period and the six before it cost, for the statistics screen. One
-- period more than the chart shows, so the oldest can be compared as well.
-- "amount_to_day" counts each period only up to the same day as the period of
-- p_today, because one still going on always looks cheaper than a finished one.
-- A corrected expense counts at its corrected amount. Fixed costs are the
-- expenses recorded by a schedule.
create function public.budget_statistics_overview(
    p_budget_id uuid,
    p_period_id uuid,
    p_today date
)
returns jsonb
language sql
stable
security invoker
set search_path = pg_catalog
as $function$
    with shown as materialized (
        select p.id, p.starts_on, p.ends_on
          from public.budget_periods p
         where p.budget_id = p_budget_id
           and p.starts_on <= (
               select last.starts_on from public.budget_periods last
                where last.budget_id = p_budget_id and last.id = p_period_id)
         order by p.starts_on desc
         limit 7
    ), progress as materialized (
        select max(p_today - starts_on) as elapsed
          from shown where p_today between starts_on and ends_on
    ), corrections as materialized (
        select a.corrected_expense_entry_id as expense_id, sum(a.amount_delta) as amount
          from public.budget_adjustments a
         where a.budget_id = p_budget_id
           and a.period_id in (select id from shown)
           and a.corrected_expense_entry_id is not null
         group by a.corrected_expense_entry_id
    ), expenses as materialized (
        select e.id, e.period_id, e.category_id, e.label_id, e.spent_on, e.created_at,
               e.description, e.schedule_id is not null as is_fixed,
               e.amount - coalesce(c.amount, 0) as amount,
               coalesce(e.spent_on - s.starts_on <= progress.elapsed, true) as is_to_day,
               coalesce(p_today between s.starts_on and s.ends_on, false) as is_current
          from shown s
          cross join progress
          join public.expense_entries e on e.budget_id = p_budget_id and e.period_id = s.id
          left join corrections c on c.expense_id = e.id
    )
    select jsonb_build_object(
        'elapsed_days', (select elapsed + 1 from progress),
        'periods', coalesce(jsonb_agg(jsonb_build_object(
            'period_id', s.id,
            'starts_on', s.starts_on,
            'ends_on', s.ends_on,
            'income',
                (select coalesce(sum(i.amount), 0) from public.income_entries i
                  where i.budget_id = p_budget_id and i.period_id = s.id)
                + (select coalesce(sum(i.amount_delta), 0) from public.income_corrections i
                    where i.budget_id = p_budget_id and i.period_id = s.id),
            'expense', (select coalesce(sum(e.amount), 0) from expenses e where e.period_id = s.id),
            'adjustment',
                (select coalesce(sum(a.amount_delta), 0) from public.budget_adjustments a
                  where a.budget_id = p_budget_id and a.period_id = s.id
                    and a.corrected_expense_entry_id is null),
            'spending', (
                select coalesce(jsonb_agg(jsonb_build_object(
                           'category_id', g.category_id, 'category_name', c.name,
                           'label_id', g.label_id, 'label_name', l.name, 'is_fixed', g.is_fixed,
                           'amount', g.amount, 'amount_to_day', g.amount_to_day
                       ) order by g.amount desc, g.label_id, g.is_fixed), '[]'::jsonb)
                  from (
                      select e.category_id, e.label_id, e.is_fixed, sum(e.amount) as amount,
                             coalesce(sum(e.amount) filter (where e.is_to_day), 0) as amount_to_day
                        from expenses e
                       where e.period_id = s.id
                       group by e.category_id, e.label_id, e.is_fixed
                      having sum(e.amount) <> 0
                  ) g
                  join public.budget_categories c on c.budget_id = p_budget_id and c.id = g.category_id
                  join public.expense_labels l on l.budget_id = p_budget_id and l.id = g.label_id),
            'biggest', (
                select coalesce(jsonb_agg(jsonb_build_object(
                           'id', b.id, 'spent_on', b.spent_on, 'description', b.description,
                           'category_name', c.name, 'label_name', l.name, 'amount', b.amount
                       ) order by b.amount desc, b.spent_on desc, b.id), '[]'::jsonb)
                  from (
                      select e.* from expenses e
                       where e.period_id = s.id and not e.is_fixed and e.amount > 0
                         and (e.is_to_day or not e.is_current)
                       order by e.amount desc, e.spent_on desc, e.id
                       limit 3
                  ) b
                  join public.budget_categories c on c.budget_id = p_budget_id and c.id = b.category_id
                  join public.expense_labels l on l.budget_id = p_budget_id and l.id = b.label_id)
        ) order by s.starts_on), '[]'::jsonb))
      from shown s
$function$;

revoke all on function public.budget_statistics_overview(uuid, uuid, date)
    from public, anon, authenticated, service_role;
grant execute on function public.budget_statistics_overview(uuid, uuid, date) to authenticated;
