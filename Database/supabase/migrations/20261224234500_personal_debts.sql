-- Money lent to and borrowed from other people, kept privately by one person.
-- The other person is only a name typed by the owner, never an account. Amounts
-- are virtual records: no real money is moved and budgets are not affected.
--
-- This migration only adds objects. The API keeps working without them and
-- reports the feature as unavailable.

create table private.debts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    direction text not null check (direction in ('OWED_TO_ME', 'I_OWE')),
    person_name text not null check (length(btrim(person_name)) between 1 and 80),
    currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
    amount numeric(19, 4) not null check (amount > 0),
    incurred_on date not null,
    due_on date,
    note text check (length(btrim(note)) between 1 and 240),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (due_on >= incurred_on)
);
create index debts_user_idx on private.debts (user_id, incurred_on desc);

create table private.debt_payments (
    id uuid primary key default gen_random_uuid(),
    debt_id uuid not null references private.debts (id) on delete cascade,
    amount numeric(19, 4) not null check (amount > 0),
    paid_on date not null,
    created_at timestamptz not null default now()
);
create index debt_payments_debt_idx on private.debt_payments (debt_id, paid_on desc);

-- No direct access: every read and write goes through the checked functions below.
alter table private.debts enable row level security;
alter table private.debt_payments enable row level security;
revoke all on private.debts, private.debt_payments
    from public, anon, authenticated, service_role;

create function private.require_debt_owner()
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    actor_id uuid := auth.uid();
begin
    if actor_id is null or private.account_deletion_pending() then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;
    return actor_id;
end;
$function$;

-- Locks one of the caller's debts. Someone else's debt looks like a missing one.
create function private.lock_own_debt(p_debt_id uuid)
returns private.debts
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    debt private.debts%rowtype;
begin
    select d.* into debt from private.debts d
     where d.id = p_debt_id and d.user_id = private.require_debt_owner()
       for update;
    if not found then
        raise exception using errcode = 'P0002', message = 'Debt not found';
    end if;
    return debt;
end;
$function$;

create function private.debt_paid_amount(p_debt_id uuid)
returns numeric
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    select coalesce(sum(p.amount), 0) from private.debt_payments p where p.debt_id = p_debt_id
$function$;

revoke all on function private.require_debt_owner()
    from public, anon, authenticated, service_role;
revoke all on function private.lock_own_debt(uuid)
    from public, anon, authenticated, service_role;
revoke all on function private.debt_paid_amount(uuid)
    from public, anon, authenticated, service_role;

create function public.list_debts()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    actor_id uuid;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    actor_id := private.require_debt_owner();
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                   'id', d.id,
                   'direction', d.direction,
                   'person_name', d.person_name,
                   'currency_code', d.currency_code,
                   'amount', d.amount,
                   'remaining', d.amount - private.debt_paid_amount(d.id),
                   'incurred_on', d.incurred_on,
                   'due_on', d.due_on,
                   'note', d.note,
                   'payments', coalesce((
                       select jsonb_agg(jsonb_build_object(
                                  'id', p.id, 'amount', p.amount, 'paid_on', p.paid_on
                              ) order by p.paid_on desc, p.created_at desc, p.id)
                         from private.debt_payments p where p.debt_id = d.id
                   ), '[]'::jsonb)
               ) order by d.incurred_on desc, d.created_at desc, d.id)
          from private.debts d
         where d.user_id = actor_id
    ), '[]'::jsonb);
end;
$function$;

-- Without an id, records a new debt. With one, corrects an existing debt.
create function public.save_debt(
    p_debt_id uuid,
    p_direction text,
    p_person_name text,
    p_currency_code text,
    p_amount numeric,
    p_incurred_on date,
    p_due_on date,
    p_note text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor_id uuid;
    saved_id uuid;
    clean_note text := nullif(btrim(p_note), '');
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    actor_id := private.require_debt_owner();
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());

    if p_direction is null or p_direction not in ('OWED_TO_ME', 'I_OWE')
       or coalesce(length(btrim(p_person_name)), 0) not between 1 and 80
       or coalesce(p_currency_code, '') !~ '^[A-Z]{3}$'
       or p_amount is null or p_amount <= 0 or p_amount <> trunc(p_amount, 4)
       or p_amount >= 1000000000000000
       or p_incurred_on is null or p_due_on < p_incurred_on
       or length(clean_note) > 240 then
        raise exception using errcode = '22023', message = 'Debt details are invalid';
    end if;

    if p_debt_id is null then
        -- The write limit above holds a lock per person, so this count is exact.
        if (select count(*) from private.debts d where d.user_id = actor_id) >= 1000 then
            raise exception using errcode = '23514', message = 'Debt limit reached';
        end if;
        insert into private.debts (
            user_id, direction, person_name, currency_code, amount, incurred_on, due_on, note
        ) values (
            actor_id, p_direction, btrim(p_person_name), p_currency_code, p_amount,
            p_incurred_on, p_due_on, clean_note
        ) returning id into saved_id;
        return saved_id;
    end if;

    perform private.lock_own_debt(p_debt_id);
    if p_amount < private.debt_paid_amount(p_debt_id) then
        raise exception using errcode = '23514', message = 'The debt is lower than what was already paid';
    end if;
    update private.debts d
       set direction = p_direction, person_name = btrim(p_person_name),
           currency_code = p_currency_code, amount = p_amount,
           incurred_on = p_incurred_on, due_on = p_due_on, note = clean_note,
           updated_at = now()
     where d.id = p_debt_id;
    return p_debt_id;
end;
$function$;

create function public.delete_debt(p_debt_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.require_debt_owner();
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    perform private.lock_own_debt(p_debt_id);
    delete from private.debts d where d.id = p_debt_id;
    return p_debt_id;
end;
$function$;

create function public.record_debt_payment(p_debt_id uuid, p_amount numeric, p_paid_on date)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    debt private.debts%rowtype;
    payment_id uuid;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.require_debt_owner();
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    if p_amount is null or p_amount <= 0 or p_amount <> trunc(p_amount, 4) or p_paid_on is null then
        raise exception using errcode = '22023', message = 'Payment details are invalid';
    end if;
    debt := private.lock_own_debt(p_debt_id);
    if p_amount > debt.amount - private.debt_paid_amount(debt.id) then
        raise exception using errcode = '23514', message = 'Payment exceeds what is left';
    end if;
    if (select count(*) from private.debt_payments p where p.debt_id = debt.id) >= 200 then
        raise exception using errcode = '23514', message = 'Payment limit reached';
    end if;
    insert into private.debt_payments (debt_id, amount, paid_on)
    values (debt.id, p_amount, p_paid_on)
    returning id into payment_id;
    return payment_id;
end;
$function$;

create function public.delete_debt_payment(p_debt_id uuid, p_payment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.require_debt_owner();
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    perform private.lock_own_debt(p_debt_id);
    delete from private.debt_payments p where p.id = p_payment_id and p.debt_id = p_debt_id;
    if not found then
        raise exception using errcode = 'P0002', message = 'Payment not found';
    end if;
    return p_payment_id;
end;
$function$;

do $grants$
declare
    signature text;
begin
    foreach signature in array array[
        'public.list_debts()',
        'public.save_debt(uuid, text, text, text, numeric, date, date, text)',
        'public.delete_debt(uuid)',
        'public.record_debt_payment(uuid, numeric, date)',
        'public.delete_debt_payment(uuid, uuid)'
    ] loop
        execute format('revoke all on function %s from public, anon, authenticated, service_role', signature);
        execute format('grant execute on function %s to authenticated', signature);
    end loop;
end;
$grants$;

-- Asking to delete the account removes the debts at once, even if the Auth
-- account itself is only deleted later.
create function private.delete_debts_of_leaving_account()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
    delete from private.debts d where d.user_id = new.user_id;
    return new;
end;
$function$;
revoke all on function private.delete_debts_of_leaving_account()
    from public, anon, authenticated, service_role;
create trigger account_deletion_removes_debts
    after insert on private.account_deletion_requests
    for each row execute function private.delete_debts_of_leaving_account();
