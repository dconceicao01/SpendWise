-- Who paid each shared expense, how it is split, and the payments members record
-- between themselves. All amounts are virtual records; no real money is moved.
--
-- This migration only adds objects. Expenses without a payer were paid from the
-- shared pot and never enter the balances, so existing budgets do not change.
-- The API keeps working without these objects and reports the feature as unavailable.

create table private.expense_payments (
    expense_id uuid primary key,
    budget_id uuid not null,
    paid_by_member_id uuid not null,
    -- What the shares add up to: the cost of the expense when it was split.
    amount numeric(19, 4) not null check (amount > 0),
    updated_by_member_id uuid not null,
    updated_at timestamptz not null default now(),
    unique (budget_id, expense_id),
    foreign key (budget_id, expense_id)
        references public.expense_entries (budget_id, id) on delete cascade,
    foreign key (budget_id, paid_by_member_id)
        references public.budget_members (budget_id, id),
    foreign key (budget_id, updated_by_member_id)
        references public.budget_members (budget_id, id)
);
create index expense_payments_payer_idx
    on private.expense_payments (budget_id, paid_by_member_id);

create table private.expense_shares (
    budget_id uuid not null,
    expense_id uuid not null,
    member_id uuid not null,
    amount numeric(19, 4) not null check (amount > 0),
    primary key (expense_id, member_id),
    foreign key (budget_id, expense_id)
        references private.expense_payments (budget_id, expense_id) on delete cascade,
    foreign key (budget_id, member_id)
        references public.budget_members (budget_id, id)
);
create index expense_shares_member_idx
    on private.expense_shares (budget_id, member_id);

create table private.budget_settlements (
    id uuid primary key default gen_random_uuid(),
    budget_id uuid not null references public.budgets (id) on delete cascade,
    from_member_id uuid not null,
    to_member_id uuid not null,
    amount numeric(19, 4) not null check (amount > 0),
    recorded_by_member_id uuid not null,
    created_at timestamptz not null default now(),
    voided_by_member_id uuid,
    voided_at timestamptz,
    check (from_member_id <> to_member_id),
    check ((voided_at is null) = (voided_by_member_id is null)),
    foreign key (budget_id, from_member_id)
        references public.budget_members (budget_id, id),
    foreign key (budget_id, to_member_id)
        references public.budget_members (budget_id, id),
    foreign key (budget_id, recorded_by_member_id)
        references public.budget_members (budget_id, id),
    foreign key (budget_id, voided_by_member_id)
        references public.budget_members (budget_id, id)
);
create index budget_settlements_budget_idx
    on private.budget_settlements (budget_id, created_at desc);

-- No direct access: every read and write goes through the checked functions below.
alter table private.expense_payments enable row level security;
alter table private.expense_shares enable row level security;
alter table private.budget_settlements enable row level security;
revoke all on private.expense_payments, private.expense_shares, private.budget_settlements
    from public, anon, authenticated, service_role;

-- The caller's active membership in a shared budget, or an error. The public
-- functions also check the caller's MFA assurance before using it.
create function private.require_settlement_member(p_budget_id uuid, p_write boolean)
returns public.budget_members
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    member public.budget_members%rowtype;
begin
    select m.* into member
      from public.budget_members m
     where m.id = private.current_budget_member_id(p_budget_id);
    if not found or (p_write and member.role not in ('OWNER', 'CONTRIBUTOR')) then
        raise exception using errcode = '42501', message = 'Budget access denied';
    end if;
    if not exists (
        select 1 from public.budgets b
         where b.id = p_budget_id and b.budget_type = 'SHARED'
    ) then
        raise exception using errcode = '22023', message = 'Only shared budgets have balances between members';
    end if;
    return member;
end;
$function$;

-- What an expense cost after its corrections.
create function private.corrected_expense_amount(p_expense_id uuid)
returns numeric
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    select greatest(e.amount - coalesce((
               select sum(a.amount_delta)
                 from public.budget_adjustments a
                where a.budget_id = e.budget_id and a.corrected_expense_entry_id = e.id
           ), 0), 0)
      from public.expense_entries e
     where e.id = p_expense_id
$function$;

-- Positive: the others owe this member. Negative: this member owes the others.
-- Each debt is credited to the payer for exactly the amount charged to the other
-- member, so the balances of a budget always add up to zero. A correction made
-- after the split changes every share in proportion.
create function private.budget_member_balances(p_budget_id uuid)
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
                    else round(s.amount * e.corrected_amount / e.amount, 2)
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

create function private.lock_budget_settlement(p_budget_id uuid)
returns void
language sql
security definer
set search_path = pg_catalog
as $function$
    select pg_advisory_xact_lock(hashtextextended(p_budget_id::text || ':settlement', 0))
$function$;

revoke all on function private.require_settlement_member(uuid, boolean)
    from public, anon, authenticated, service_role;
revoke all on function private.corrected_expense_amount(uuid)
    from public, anon, authenticated, service_role;
revoke all on function private.budget_member_balances(uuid)
    from public, anon, authenticated, service_role;
revoke all on function private.lock_budget_settlement(uuid)
    from public, anon, authenticated, service_role;

create function public.get_budget_settlement(p_budget_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    actor public.budget_members%rowtype;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    actor := private.require_settlement_member(p_budget_id, false);
    return jsonb_build_object(
        'my_member_id', actor.id,
        'in_use', exists (
            select 1 from private.expense_payments p where p.budget_id = p_budget_id
        ),
        'members', (
            select jsonb_agg(jsonb_build_object(
                       'member_id', m.id,
                       'display_name', coalesce(profile.full_name,
                           nullif(left(btrim(account.raw_user_meta_data ->> 'full_name'), 120), '')),
                       'role', m.role,
                       'active', m.removed_at is null,
                       'balance', b.balance
                   ) order by m.joined_at, m.id)
              from public.budget_members m
              join private.budget_member_balances(p_budget_id) b on b.member_id = m.id
              left join public.profiles profile on profile.user_id = m.user_id
              left join auth.users account on account.id = m.user_id
             where m.budget_id = p_budget_id
               -- People who left stay visible only while the shared history needs them.
               and (m.removed_at is null
                 or exists (select 1 from private.expense_payments p
                             where p.budget_id = p_budget_id and p.paid_by_member_id = m.id)
                 or exists (select 1 from private.expense_shares s
                             where s.budget_id = p_budget_id and s.member_id = m.id)
                 or exists (select 1 from private.budget_settlements t
                             where t.budget_id = p_budget_id
                               and m.id in (t.from_member_id, t.to_member_id)))
        ),
        'settlements', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', t.id,
                       'from_member_id', t.from_member_id,
                       'to_member_id', t.to_member_id,
                       'recorded_by_member_id', t.recorded_by_member_id,
                       'amount', t.amount,
                       'created_at', t.created_at,
                       'voided_at', t.voided_at
                   ) order by t.created_at desc, t.id)
              from (select x.* from private.budget_settlements x
                     where x.budget_id = p_budget_id
                     order by x.created_at desc, x.id
                     limit 200) t
        ), '[]'::jsonb)
    );
end;
$function$;

-- Without a period, the payments of the whole budget.
create function public.list_expense_payments(p_budget_id uuid, p_period_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.require_settlement_member(p_budget_id, false);
    return jsonb_build_object(
        'payments', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'expense_id', p.expense_id,
                       'paid_by_member_id', p.paid_by_member_id,
                       'shares', (
                           select jsonb_agg(jsonb_build_object(
                                      'member_id', s.member_id, 'amount', s.amount) order by s.member_id)
                             from private.expense_shares s where s.expense_id = p.expense_id
                       )))
              from private.expense_payments p
              join public.expense_entries e on e.id = p.expense_id
             where p.budget_id = p_budget_id and (p_period_id is null or e.period_id = p_period_id)
        ), '[]'::jsonb),
        -- Trips already settles these between its own participants.
        'trip_expense_ids', coalesce((
            select jsonb_agg(y.budget_expense_id)
              from private.trip_syncs y
              join public.expense_entries e on e.id = y.budget_expense_id
             where e.budget_id = p_budget_id and (p_period_id is null or e.period_id = p_period_id)
        ), '[]'::jsonb)
    );
end;
$function$;

-- Sets who paid an expense and how it is split. Without a payer the expense goes
-- back to the shared pot. Only its author or the budget owner can change it.
create function public.set_expense_payment(
    p_budget_id uuid,
    p_expense_id uuid,
    p_paid_by_member_id uuid,
    p_shares jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor public.budget_members%rowtype;
    expense public.expense_entries%rowtype;
    cost numeric;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    actor := private.require_settlement_member(p_budget_id, true);
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    perform private.lock_budget_settlement(p_budget_id);

    select e.* into expense from public.expense_entries e
     where e.id = p_expense_id and e.budget_id = p_budget_id;
    if not found then
        raise exception using errcode = 'P0002', message = 'Expense not found';
    end if;
    if actor.role <> 'OWNER' and expense.recorded_by_member_id <> actor.id then
        raise exception using errcode = '42501', message = 'Only the author or the owner can change who paid';
    end if;
    if exists (select 1 from private.trip_syncs y where y.budget_expense_id = p_expense_id) then
        raise exception using errcode = '22023', message = 'Trip expenses are settled in the trip';
    end if;

    if p_paid_by_member_id is null then
        delete from private.expense_payments p where p.expense_id = p_expense_id;
        return p_expense_id;
    end if;

    cost := private.corrected_expense_amount(p_expense_id);
    if p_shares is null or jsonb_typeof(p_shares) <> 'array'
       or jsonb_array_length(p_shares) not between 1 and 100 then
        raise exception using errcode = '22023', message = 'Expense shares are required';
    end if;
    if exists (
        select 1 from jsonb_to_recordset(p_shares) as s(member_id uuid, amount numeric)
         where s.member_id is null or s.amount is null
            or s.amount <= 0 or s.amount <> trunc(s.amount, 4)
    ) or (
        select count(*) <> count(distinct s.member_id) or sum(s.amount) <> cost
          from jsonb_to_recordset(p_shares) as s(member_id uuid, amount numeric)
    ) then
        raise exception using errcode = '22023', message = 'Shares must be positive and add up to the expense';
    end if;
    -- People who left can only stay where they already were.
    if exists (
        select 1
          from (select p_paid_by_member_id as member_id
                union
                select s.member_id
                  from jsonb_to_recordset(p_shares) as s(member_id uuid, amount numeric)) involved
         where not exists (
             select 1 from public.budget_members m
              where m.id = involved.member_id and m.budget_id = p_budget_id
                and (m.removed_at is null
                  or exists (select 1 from private.expense_payments p
                              where p.expense_id = p_expense_id and p.paid_by_member_id = m.id)
                  or exists (select 1 from private.expense_shares x
                              where x.expense_id = p_expense_id and x.member_id = m.id))
         )
    ) then
        raise exception using errcode = '22023', message = 'Payer and shares must belong to budget members';
    end if;

    insert into private.expense_payments (
        expense_id, budget_id, paid_by_member_id, amount, updated_by_member_id
    ) values (p_expense_id, p_budget_id, p_paid_by_member_id, cost, actor.id)
    on conflict (expense_id) do update
       set paid_by_member_id = excluded.paid_by_member_id,
           amount = excluded.amount,
           updated_by_member_id = excluded.updated_by_member_id,
           updated_at = now();
    delete from private.expense_shares s where s.expense_id = p_expense_id;
    insert into private.expense_shares (budget_id, expense_id, member_id, amount)
    select p_budget_id, p_expense_id, s.member_id, s.amount
      from jsonb_to_recordset(p_shares) as s(member_id uuid, amount numeric);
    return p_expense_id;
end;
$function$;

-- Records an expense and who paid it in one transaction. record_expense keeps
-- enforcing every rule of the expense itself.
create function public.record_shared_expense(
    p_budget_id uuid,
    p_period_id uuid,
    p_category_id uuid,
    p_label_id uuid,
    p_amount numeric,
    p_spent_on date,
    p_description text,
    p_invoice_status text,
    p_supplier_nipc text,
    p_paid_by_member_id uuid,
    p_shares jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
    expense_id uuid;
begin
    if p_paid_by_member_id is null then
        raise exception using errcode = '22023', message = 'The member who paid is required';
    end if;
    expense_id := public.record_expense(
        p_budget_id => p_budget_id,
        p_period_id => p_period_id,
        p_category_id => p_category_id,
        p_label_id => p_label_id,
        p_amount => p_amount,
        p_spent_on => p_spent_on,
        p_description => p_description,
        p_invoice_status => p_invoice_status,
        p_supplier_nipc => p_supplier_nipc
    );
    return public.set_expense_payment(p_budget_id, expense_id, p_paid_by_member_id, p_shares);
end;
$function$;

create function public.record_budget_settlement(
    p_budget_id uuid,
    p_from_member_id uuid,
    p_to_member_id uuid,
    p_amount numeric
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor public.budget_members%rowtype;
    debt numeric;
    credit numeric;
    settlement_id uuid;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    actor := private.require_settlement_member(p_budget_id, true);
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    perform private.lock_budget_settlement(p_budget_id);

    if p_amount is null or p_amount <= 0 or p_amount <> trunc(p_amount, 4)
       or p_from_member_id is null or p_to_member_id is null
       or p_from_member_id = p_to_member_id then
        raise exception using errcode = '22023', message = 'Settlement details are invalid';
    end if;
    if actor.role <> 'OWNER' and actor.id not in (p_from_member_id, p_to_member_id) then
        raise exception using errcode = '42501', message = 'Only the people involved or the owner can settle up';
    end if;
    select -b.balance into debt from private.budget_member_balances(p_budget_id) b
     where b.member_id = p_from_member_id;
    select b.balance into credit from private.budget_member_balances(p_budget_id) b
     where b.member_id = p_to_member_id;
    if debt is null or credit is null then
        raise exception using errcode = '22023', message = 'Settlement members are invalid';
    end if;
    if p_amount > debt or p_amount > credit then
        raise exception using errcode = '23514', message = 'Settlement exceeds the balance';
    end if;

    insert into private.budget_settlements (
        budget_id, from_member_id, to_member_id, amount, recorded_by_member_id
    ) values (p_budget_id, p_from_member_id, p_to_member_id, p_amount, actor.id)
    returning id into settlement_id;
    return settlement_id;
end;
$function$;

-- Undoing keeps the record in the history and restores the balances.
create function public.void_budget_settlement(p_budget_id uuid, p_settlement_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor public.budget_members%rowtype;
    settlement private.budget_settlements%rowtype;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    actor := private.require_settlement_member(p_budget_id, true);
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    perform private.lock_budget_settlement(p_budget_id);

    select t.* into settlement from private.budget_settlements t
     where t.id = p_settlement_id and t.budget_id = p_budget_id;
    if not found then
        raise exception using errcode = 'P0002', message = 'Settlement not found';
    end if;
    if actor.role <> 'OWNER' and settlement.recorded_by_member_id <> actor.id then
        raise exception using errcode = '42501', message = 'Only its author or the owner can undo a settlement';
    end if;
    update private.budget_settlements t
       set voided_at = now(), voided_by_member_id = actor.id
     where t.id = p_settlement_id and t.voided_at is null;
    return p_settlement_id;
end;
$function$;

do $grants$
declare
    signature text;
begin
    foreach signature in array array[
        'public.get_budget_settlement(uuid)',
        'public.list_expense_payments(uuid, uuid)',
        'public.set_expense_payment(uuid, uuid, uuid, jsonb)',
        'public.record_shared_expense(uuid, uuid, uuid, uuid, numeric, date, text, text, text, uuid, jsonb)',
        'public.record_budget_settlement(uuid, uuid, uuid, numeric)',
        'public.void_budget_settlement(uuid, uuid)'
    ] loop
        execute format('revoke all on function %s from public, anon, authenticated, service_role', signature);
        execute format('grant execute on function %s to authenticated', signature);
    end loop;
end;
$grants$;
