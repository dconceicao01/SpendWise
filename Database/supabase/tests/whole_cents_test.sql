begin;
select plan(10);

insert into auth.users (id, aud, role, email) values
    ('30000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'cents@example.invalid');

create function pg_temp.new_budget(p_name text, p_currency text, p_points integer[]) returns uuid
language plpgsql as $$
declare
    budget uuid;
    items jsonb := '[]';
    points integer;
begin
    budget := public.create_budget(p_name, 'PERSONAL', p_currency);
    foreach points in array p_points loop
        items := items || jsonb_build_object(
            'category_id', public.create_budget_category(budget, p_name || ' ' || jsonb_array_length(items)),
            'percentage_basis_points', points);
    end loop;
    perform public.activate_budget_allocation_set(budget, public.create_budget_allocation_draft(budget, items));
    insert into public.budget_periods (budget_id, starts_on, ends_on)
    values (budget, current_date - 30, current_date);
    return budget;
end $$;
create function pg_temp.income(p_budget uuid, p_amount numeric) returns uuid language sql as $$
    select public.record_income(p_budget,
        (select id from public.budget_periods where budget_id = p_budget), p_amount, current_date) $$;
create function pg_temp.correction(p_income uuid, p_amount numeric) returns uuid language sql as $$
    select public.record_income_correction(i.budget_id, i.id, i.period_id, p_amount, current_date, 'Test')
      from public.income_entries i where i.id = p_income $$;
create function pg_temp.parts(p_entry uuid) returns text language sql as $$
    select string_agg(trim_scale(s.allocated_amount)::text, ' ' order by c.name)
      from (select category_id, allocated_amount from public.income_allocation_snapshots
             where income_entry_id = p_entry
             union all
            select category_id, allocated_amount from public.income_correction_allocation_snapshots
             where income_correction_id = p_entry) s
      join public.budget_categories c on c.id = s.category_id $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000001', true);

create temp table entries (name text primary key, id uuid);
insert into entries values
    ('euro', pg_temp.income(pg_temp.new_budget('Euro', 'EUR', '{3333,3333,3334}'), 1000.10)),
    ('cent', pg_temp.income(pg_temp.new_budget('Cent', 'EUR', '{5000,3000,2000}'), 0.01)),
    ('yen', pg_temp.income(pg_temp.new_budget('Yen', 'JPY', '{3333,3333,3334}'), 1000)),
    ('dinar', pg_temp.income(pg_temp.new_budget('Dinar', 'KWD', '{3333,6667}'), 1)),
    ('finer', pg_temp.income(pg_temp.new_budget('Finer', 'EUR', '{2500,7500}'), 0.0003));
insert into entries values
    ('less', pg_temp.correction((select id from entries where name = 'cent'), -0.01)),
    ('more', pg_temp.correction((select id from entries where name = 'euro'), 100.01));

-- 333.33333, 333.33333 and 333.43334: the cent left over goes to the largest remainder.
select is(pg_temp.parts((select id from entries where name = 'euro')), '333.33 333.33 333.44',
    'An income in euros is divided in whole cents');
select is(pg_temp.parts((select id from entries where name = 'cent')), '0.01 0 0',
    'One cent is not divided');
select is(pg_temp.parts((select id from entries where name = 'less')), '-0.01 0 0',
    'Taking the cent back uses the same category');
select is(pg_temp.parts((select id from entries where name = 'more')), '33.33 33.33 33.35',
    'A correction is divided in whole cents');
select is(pg_temp.parts((select id from entries where name = 'yen')), '333 333 334',
    'Yen have no decimals');
select is(pg_temp.parts((select id from entries where name = 'dinar')), '0.333 0.667',
    'Kuwaiti dinars have three decimals');
select is(pg_temp.parts((select id from entries where name = 'finer')), '0.0001 0.0002',
    'An amount finer than a cent still adds up');
select lives_ok('set constraints all immediate', 'Every division passes the checks of the database');

reset role;
select is(private.currency_decimals('EUR'), 2, 'Euros have two decimals');

set constraints all deferred;
-- A closed period saves whole cents, and never more than there is.
insert into public.budget_periods (id, budget_id, starts_on, ends_on)
select '30000000-0000-0000-0000-00000000000a', budget_id, current_date - 90, current_date - 60
  from public.income_entries where id = (select id from entries where name = 'euro');
set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000001', true);
insert into public.savings_goals (budget_id, name, automatic_percentage)
select i.budget_id, 'Half ' || n, 50
  from public.income_entries i cross join generate_series(1, 2) n
 where i.id = (select id from entries where name = 'euro');
reset role;
update private.savings_goal_versions set effective_on = current_date - 90;
insert into public.income_entries
    (budget_id, period_id, income_member_id, recorded_by_member_id, allocation_set_id, amount, occurred_on)
select budget_id, '30000000-0000-0000-0000-00000000000a', income_member_id, recorded_by_member_id,
       allocation_set_id, 10.01, current_date - 70
  from public.income_entries where id = (select id from entries where name = 'euro');
select private.reconcile_savings_reservations(budget_id)
  from public.income_entries where id = (select id from entries where name = 'euro');
select is(
    (select string_agg(trim_scale(amount)::text, ' ') from public.savings_goal_reservations
      where period_id = '30000000-0000-0000-0000-00000000000a'),
    '5 5',
    'Two goals of 50% of 10.01 do not save 5.005 each'
);

select * from finish();
rollback;
