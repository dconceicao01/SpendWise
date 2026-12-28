-- Groups debts by person, so that each person has one balance, and lets one
-- payment cover several debts at once.
--
-- People are only names in the owner's private list, never accounts. The
-- functions that existed before keep their signatures, so an API published
-- before this migration keeps working.

create table private.debt_people (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    name text not null check (name = btrim(name) and length(name) between 1 and 80),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (id, user_id)
);
create unique index debt_people_name_idx on private.debt_people (user_id, lower(name));

alter table private.debt_people enable row level security;
revoke all on private.debt_people from public, anon, authenticated, service_role;

-- Existing debts are grouped by name, ignoring upper and lower case. The most
-- recent spelling is kept.
insert into private.debt_people (user_id, name)
select distinct on (d.user_id, lower(btrim(d.person_name))) d.user_id, btrim(d.person_name)
  from private.debts d
 order by d.user_id, lower(btrim(d.person_name)), d.created_at desc, d.id;

alter table private.debts add column person_id uuid;
update private.debts d
   set person_id = person.id
  from private.debt_people person
 where person.user_id = d.user_id and lower(person.name) = lower(btrim(d.person_name));
alter table private.debts
    alter column person_id set not null,
    add constraint debts_person_fkey foreign key (person_id, user_id)
        references private.debt_people (id, user_id) on delete cascade,
    drop column person_name;
create index debts_person_idx on private.debts (person_id, user_id);

-- Payments with the same joint_id were recorded together, as one payment.
alter table private.debt_payments add column joint_id uuid;
create index debt_payments_joint_idx on private.debt_payments (joint_id) where joint_id is not null;

create function private.has_joint_payment(p_debt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    select exists (
        select 1 from private.debt_payments p where p.debt_id = p_debt_id and p.joint_id is not null
    )
$function$;

-- Callers already hold the write limit's lock per person, so the check and the
-- insert cannot race with another request of the same owner.
create function private.find_or_add_debt_person(p_user_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    found_id uuid;
begin
    select person.id into found_id from private.debt_people person
     where person.user_id = p_user_id and lower(person.name) = lower(btrim(p_name));
    if found_id is not null then
        return found_id;
    end if;
    if (select count(*) from private.debt_people person where person.user_id = p_user_id) >= 1000 then
        raise exception using errcode = '23514', message = 'People limit reached';
    end if;
    insert into private.debt_people (user_id, name) values (p_user_id, btrim(p_name))
    returning id into found_id;
    return found_id;
end;
$function$;

-- Someone else's person looks like a missing one.
create function private.require_own_debt_person(p_person_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor_id uuid := private.require_debt_owner();
begin
    perform 1 from private.debt_people person
     where person.id = p_person_id and person.user_id = actor_id
       for update;
    if not found then
        raise exception using errcode = 'P0002', message = 'Person not found';
    end if;
    return actor_id;
end;
$function$;

revoke all on function private.has_joint_payment(uuid)
    from public, anon, authenticated, service_role;
revoke all on function private.find_or_add_debt_person(uuid, text)
    from public, anon, authenticated, service_role;
revoke all on function private.require_own_debt_person(uuid)
    from public, anon, authenticated, service_role;

create function public.list_debt_people()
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
        select jsonb_agg(jsonb_build_object('id', person.id, 'name', person.name)
                         order by lower(person.name), person.id)
          from private.debt_people person
         where person.user_id = actor_id
    ), '[]'::jsonb);
end;
$function$;

-- Without an id, adds a person. With one, renames an existing person.
create function public.save_debt_person(p_person_id uuid, p_name text)
returns uuid
language plpgsql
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
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    if coalesce(length(btrim(p_name)), 0) not between 1 and 80 then
        raise exception using errcode = '22023', message = 'The name is invalid';
    end if;
    if p_person_id is not null then
        perform private.require_own_debt_person(p_person_id);
    end if;
    if exists (
        select 1 from private.debt_people person
         where person.user_id = actor_id and lower(person.name) = lower(btrim(p_name))
           and person.id is distinct from p_person_id
    ) then
        raise exception using errcode = '23505', message = 'This person is already in the list';
    end if;
    if p_person_id is null then
        return private.find_or_add_debt_person(actor_id, p_name);
    end if;
    update private.debt_people person set name = btrim(p_name), updated_at = now()
     where person.id = p_person_id;
    return p_person_id;
end;
$function$;

-- Removes a person together with their debts and payments.
create function public.delete_debt_person(p_person_id uuid)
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
    perform private.require_own_debt_person(p_person_id);
    delete from private.debt_people person where person.id = p_person_id;
    return p_person_id;
end;
$function$;

-- Records one payment for everything between the owner and a person in one
-- currency. p_direction says who still owes after both sides are weighed up:
-- OWED_TO_ME when the person pays the owner. The oldest debts are covered first.
-- Paying the whole balance also closes the debts on the other side. When both
-- sides already cancel out, an amount of zero closes them all.
create function public.record_debt_person_payment(
    p_person_id uuid,
    p_direction text,
    p_currency_code text,
    p_amount numeric,
    p_paid_on date
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    joint uuid := gen_random_uuid();
    balance numeric;
    amount_left numeric := p_amount;
    part numeric;
    debt record;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.require_debt_owner();
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    if p_direction is null or p_direction not in ('OWED_TO_ME', 'I_OWE')
       or coalesce(p_currency_code, '') !~ '^[A-Z]{3}$'
       or p_amount is null or p_amount < 0 or p_amount <> trunc(p_amount, 4)
       or p_paid_on is null then
        raise exception using errcode = '22023', message = 'Payment details are invalid';
    end if;
    perform private.require_own_debt_person(p_person_id);

    select sum(case when d.direction = p_direction then 1 else -1 end
               * (d.amount - private.debt_paid_amount(d.id)))
      into balance
      from private.debts d
     where d.person_id = p_person_id and d.currency_code = p_currency_code
       and d.amount > private.debt_paid_amount(d.id);
    if balance is null or p_amount > balance or (p_amount = 0 and balance <> 0) then
        raise exception using errcode = '23514', message = 'Payment exceeds what is left';
    end if;

    for debt in
        select d.id, d.amount - private.debt_paid_amount(d.id) as remaining
          from private.debts d
         where d.person_id = p_person_id and d.currency_code = p_currency_code
           and d.amount > private.debt_paid_amount(d.id)
           and (d.direction = p_direction or p_amount = balance)
         order by d.incurred_on, d.created_at, d.id
           for update of d
    loop
        part := case when p_amount = balance then debt.remaining
                     else least(debt.remaining, amount_left) end;
        exit when part <= 0;
        if (select count(*) from private.debt_payments p where p.debt_id = debt.id) >= 200 then
            raise exception using errcode = '23514', message = 'Payment limit reached';
        end if;
        insert into private.debt_payments (debt_id, amount, paid_on, joint_id)
        values (debt.id, part, p_paid_on, joint);
        amount_left := amount_left - part;
    end loop;
    -- A payment that only covers one debt is an ordinary payment of that debt.
    if (select count(*) from private.debt_payments p where p.joint_id = joint) = 1 then
        update private.debt_payments p set joint_id = null where p.joint_id = joint;
    end if;
    return p_person_id;
end;
$function$;

do $grants$
declare
    signature text;
begin
    foreach signature in array array[
        'public.list_debt_people()',
        'public.save_debt_person(uuid, text)',
        'public.delete_debt_person(uuid)',
        'public.record_debt_person_payment(uuid, text, text, numeric, date)'
    ] loop
        execute format('revoke all on function %s from public, anon, authenticated, service_role', signature);
        execute format('grant execute on function %s to authenticated', signature);
    end loop;
end;
$grants$;

-- The functions below existed before. They now read the name from the person.
create or replace function public.list_debts()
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
                   'person_id', d.person_id,
                   'person_name', person.name,
                   'currency_code', d.currency_code,
                   'amount', d.amount,
                   'remaining', d.amount - private.debt_paid_amount(d.id),
                   'incurred_on', d.incurred_on,
                   'due_on', d.due_on,
                   'note', d.note,
                   'payments', coalesce((
                       select jsonb_agg(jsonb_build_object(
                                  'id', p.id, 'amount', p.amount, 'paid_on', p.paid_on,
                                  'joint_id', p.joint_id
                              ) order by p.paid_on desc, p.created_at desc, p.id)
                         from private.debt_payments p where p.debt_id = d.id
                   ), '[]'::jsonb)
               ) order by d.incurred_on desc, d.created_at desc, d.id)
          from private.debts d
          join private.debt_people person on person.id = d.person_id
         where d.user_id = actor_id
    ), '[]'::jsonb);
end;
$function$;

-- A new name adds the person to the list.
create or replace function public.save_debt(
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
    owner_person_id uuid;
    debt private.debts%rowtype;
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
        owner_person_id := private.find_or_add_debt_person(actor_id, p_person_name);
        insert into private.debts (
            user_id, direction, person_id, currency_code, amount, incurred_on, due_on, note
        ) values (
            actor_id, p_direction, owner_person_id, p_currency_code, p_amount,
            p_incurred_on, p_due_on, clean_note
        ) returning id into saved_id;
        return saved_id;
    end if;

    debt := private.lock_own_debt(p_debt_id);
    if p_amount < private.debt_paid_amount(p_debt_id) then
        raise exception using errcode = '23514', message = 'The debt is lower than what was already paid';
    end if;
    owner_person_id := private.find_or_add_debt_person(actor_id, p_person_name);
    if (debt.direction, debt.person_id, debt.currency_code)
           is distinct from (p_direction, owner_person_id, p_currency_code)
       and private.has_joint_payment(p_debt_id) then
        raise exception using errcode = '23514', message = 'A joint payment covers this debt';
    end if;
    update private.debts d
       set direction = p_direction, person_id = owner_person_id,
           currency_code = p_currency_code, amount = p_amount,
           incurred_on = p_incurred_on, due_on = p_due_on, note = clean_note,
           updated_at = now()
     where d.id = p_debt_id;
    return p_debt_id;
end;
$function$;

-- A joint payment has to be removed before one of its debts, so that it always
-- adds up to what was paid.
create or replace function public.delete_debt(p_debt_id uuid)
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
    if private.has_joint_payment(p_debt_id) then
        raise exception using errcode = '23514', message = 'A joint payment covers this debt';
    end if;
    delete from private.debts d where d.id = p_debt_id;
    return p_debt_id;
end;
$function$;

-- Removing part of a joint payment removes all of it.
create or replace function public.delete_debt_payment(p_debt_id uuid, p_payment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    joint uuid;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.require_debt_owner();
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    perform private.lock_own_debt(p_debt_id);
    delete from private.debt_payments p where p.id = p_payment_id and p.debt_id = p_debt_id
    returning p.joint_id into joint;
    if not found then
        raise exception using errcode = 'P0002', message = 'Payment not found';
    end if;
    delete from private.debt_payments p where p.joint_id = joint;
    return p_payment_id;
end;
$function$;

create or replace function private.delete_debts_of_leaving_account()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
    delete from private.debt_people person where person.user_id = new.user_id;
    return new;
end;
$function$;
