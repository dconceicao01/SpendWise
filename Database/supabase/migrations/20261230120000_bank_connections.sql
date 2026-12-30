-- Bank connections: read-only bank transactions that wait for their owner's
-- confirmation. Nothing here counts in a budget until it is confirmed, and then
-- it goes through the same functions as an entry made by hand.
--
-- This migration only adds objects. The API keeps working without them and
-- reports the feature as unavailable. No full account number is ever stored:
-- accounts and counterparties are compared by a keyed hash made by the API.

create extension if not exists pg_net;

-- Who may connect a bank. Rows are added by hand while this is a trial.
create table private.bank_access (
    user_id uuid primary key references auth.users (id) on delete cascade,
    granted_at timestamptz not null default now()
);

create table private.bank_authorizations (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    state_hash bytea not null unique,
    bank_name text not null check (length(btrim(bank_name)) between 1 and 120),
    bank_country text not null check (bank_country ~ '^[A-Z]{2}$'),
    created_at timestamptz not null default now(),
    claimed_at timestamptz
);
create index bank_authorizations_user_idx on private.bank_authorizations (user_id, created_at);

create table private.bank_connections (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    bank_name text not null,
    bank_country text not null,
    session_id text not null check (length(session_id) between 1 and 200),
    valid_until timestamptz not null,
    created_at timestamptz not null default now(),
    last_attempt_at timestamptz,
    last_synced_at timestamptz,
    retry_after timestamptz,
    expiry_notice_at timestamptz,
    unique (id, user_id)
);
create index bank_connections_user_idx on private.bank_connections (user_id);

create table private.bank_accounts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    connection_id uuid not null,
    account_key text not null check (length(account_key) between 16 and 128),
    provider_uid text not null check (length(provider_uid) between 1 and 200),
    name text not null check (length(btrim(name)) between 1 and 120),
    last_four text check (last_four ~ '^[0-9A-Z]{4}$'),
    currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
    -- Null until its owner chooses whether to connect it.
    enabled boolean,
    budget_id uuid references public.budgets (id) on delete set null,
    paid_by_me boolean not null default false,
    started_on date,
    last_synced_at timestamptz,
    unique (user_id, account_key),
    unique (id, user_id),
    foreign key (connection_id, user_id)
        references private.bank_connections (id, user_id) on delete cascade
);
create index bank_accounts_connection_idx on private.bank_accounts (connection_id, user_id);
create index bank_accounts_budget_idx on private.bank_accounts (budget_id);

create table private.bank_transactions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    account_id uuid not null,
    entry_key text not null check (length(entry_key) between 1 and 200),
    direction text not null check (direction in ('IN', 'OUT')),
    amount numeric(19, 4) not null check (amount > 0),
    currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
    occurred_on date not null,
    counterparty text not null check (length(btrim(counterparty)) between 1 and 120),
    counterparty_key text,
    is_cash boolean not null default false,
    -- Answered "it is another one", so the same question is not asked again.
    match_rejected boolean not null default false,
    status text not null default 'PENDING' check (status in ('PENDING', 'CONFIRMED', 'IGNORED')),
    -- What it became, or what it was already counted as.
    linked_kind text,
    linked_id uuid,
    linked_on date,
    created_at timestamptz not null default now(),
    resolved_at timestamptz,
    unique (account_id, entry_key),
    check ((status = 'PENDING') = (resolved_at is null)),
    foreign key (account_id, user_id)
        references private.bank_accounts (id, user_id) on delete cascade
);
create index bank_transactions_pending_idx
    on private.bank_transactions (user_id, occurred_on desc) where status = 'PENDING';
create index bank_transactions_linked_idx
    on private.bank_transactions (user_id, linked_id) where linked_id is not null;
create index bank_transactions_account_idx on private.bank_transactions (account_id, user_id);

-- Where a shop's transactions went the last time.
create table private.bank_rules (
    user_id uuid not null references auth.users (id) on delete cascade,
    direction text not null check (direction in ('IN', 'OUT')),
    merchant_key text not null check (length(merchant_key) between 1 and 120),
    budget_id uuid not null references public.budgets (id) on delete cascade,
    category_id uuid,
    label_id uuid,
    paid_by_member_id uuid,
    updated_at timestamptz not null default now(),
    primary key (user_id, direction, merchant_key)
);
create index bank_rules_budget_idx on private.bank_rules (budget_id);

create table private.bank_notice_preferences (
    user_id uuid primary key references auth.users (id) on delete cascade,
    frequency text not null default 'EACH' check (frequency in ('EACH', 'DAILY', 'NEVER')),
    hide_amounts boolean not null default false,
    -- Transactions received until then were already announced or seen.
    seen_until timestamptz not null default now()
);

-- One-time passwords between the scheduled job and the API.
create table private.bank_sync_runs (
    token_hash bytea primary key,
    created_at timestamptz not null default now(),
    claimed_at timestamptz
);

-- Where the scheduled job calls the API. Empty: no scheduled updates.
create table private.bank_settings (
    only_row boolean primary key default true check (only_row),
    sync_url text not null check (sync_url ~ '^https://[^ ?#]+$')
);

do $security$
declare
    table_name text;
begin
    foreach table_name in array array[
        'bank_access', 'bank_authorizations', 'bank_connections', 'bank_accounts',
        'bank_transactions', 'bank_rules', 'bank_notice_preferences', 'bank_sync_runs',
        'bank_settings'
    ] loop
        execute format('alter table private.%I enable row level security', table_name);
        execute format('revoke all on private.%I from public, anon, authenticated, service_role', table_name);
    end loop;
end;
$security$;

-- The signed-in person, or an error.
create function private.require_bank_user()
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := auth.uid();
begin
    if actor is null or private.account_deletion_pending() then
        raise exception using errcode = '42501', message = 'Authentication is required';
    end if;
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    return actor;
end;
$function$;

create function private.require_bank_access()
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
begin
    if not exists (select 1 from private.bank_access a where a.user_id = actor) then
        raise exception using errcode = '42501', message = 'Bank connections are not enabled for this account';
    end if;
    return actor;
end;
$function$;

-- Letters only, without accents: "CONTINENTE BOM DIA 0123" and "Continente Bom Dia" match.
create function private.bank_text_key(p_text text)
returns text
language sql
immutable
set search_path = pg_catalog
as $function$
    select btrim(left(regexp_replace(
        translate(lower(coalesce(p_text, '')),
            'áàâãäåéèêëíìîïóòôõöúùûüçñ', 'aaaaaaeeeeiiiiooooouuuucn'),
        '[^a-z]+', ' ', 'g'), 120))
$function$;

-- The first name of a person appears as a word in the bank's text.
create function private.bank_text_names(p_key text, p_name text)
returns boolean
language sql
immutable
set search_path = pg_catalog
as $function$
    select length(split_part(private.bank_text_key(p_name), ' ', 1)) >= 3
       and (' ' || p_key || ' ') like '% ' || split_part(private.bank_text_key(p_name), ' ', 1) || ' %'
$function$;

-- The person's membership and the period, when an entry can be recorded there.
create function private.bank_destination(
    p_user_id uuid, p_budget_id uuid, p_currency text, p_on date,
    out member_id uuid, out period_id uuid, out budget_name text, out is_shared boolean
)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    select m.id, p.id, b.name, b.budget_type = 'SHARED'
      from public.budgets b
      join public.budget_members m on m.budget_id = b.id
      join public.budget_periods p on p.budget_id = b.id
     where b.id = p_budget_id and b.archived_at is null and b.currency_code = p_currency
       and m.user_id = p_user_id and m.removed_at is null and m.role in ('OWNER', 'CONTRIBUTOR')
       and p_on between p.starts_on and p.ends_on
$function$;

-- What one waiting transaction most likely is. The order matters: money that only
-- moved, then what is already counted, then what is known, then a question.
create function private.bank_suggestion(p_transaction_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    t private.bank_transactions%rowtype;
    account private.bank_accounts%rowtype;
    rule private.bank_rules%rowtype;
    target record;
    found_entry record;
    merchant text;
    destination jsonb := '{}'::jsonb;
begin
    select x.* into t from private.bank_transactions x
     where x.id = p_transaction_id and x.user_id = auth.uid() and x.status = 'PENDING';
    if not found then
        return null;
    end if;
    select a.* into account from private.bank_accounts a where a.id = t.account_id;
    merchant := private.bank_text_key(t.counterparty);

    if t.counterparty_key is not null and exists (
        select 1 from private.bank_accounts a
         where a.user_id = t.user_id and a.account_key = t.counterparty_key
           and a.id <> t.account_id
    ) then
        return jsonb_build_object('kind', 'OWN_TRANSFER', 'ready', false);
    end if;

    -- The usual budget of the account, unless this shop went somewhere else.
    select r.* into rule from private.bank_rules r
     where r.user_id = t.user_id and r.direction = t.direction and r.merchant_key = merchant;
    select * into target
      from private.bank_destination(t.user_id, rule.budget_id, t.currency_code, t.occurred_on);
    if target.member_id is null then
        rule := null;
        select * into target
          from private.bank_destination(t.user_id, account.budget_id, t.currency_code, t.occurred_on);
        destination := jsonb_build_object('budget_id', account.budget_id);
    else
        destination := jsonb_build_object('budget_id', rule.budget_id);
    end if;
    destination := case when target.member_id is null then '{}'::jsonb
        else destination || jsonb_build_object(
            'budget_name', target.budget_name, 'is_shared', target.is_shared,
            'paid_by_member_id', case
                when not target.is_shared then null
                when rule.budget_id is not null then (
                    select m.id from public.budget_members m
                     where m.id = rule.paid_by_member_id and m.removed_at is null)
                when account.paid_by_me then target.member_id
            end)
        end;

    if t.is_cash then
        return destination || jsonb_build_object('kind', 'CASH', 'ready', false);
    end if;

    if t.direction = 'OUT' then
        if not t.match_rejected then
            -- Already in a budget: created by a recurring expense, by hand or by another member.
            select e.id, e.spent_on, e.schedule_id, coalesce(e.description, l.name) as title,
                   m.user_id = t.user_id as is_mine, b.id as budget_id, b.name as budget_name,
                   coalesce(profile.full_name, '') as member_name
              into found_entry
              from public.expense_entries e
              join public.budgets b on b.id = e.budget_id and b.archived_at is null
                                   and b.currency_code = t.currency_code
              join public.budget_members mine on mine.budget_id = b.id and mine.user_id = t.user_id
                                             and mine.removed_at is null
              join public.budget_members m on m.id = e.recorded_by_member_id
              join public.expense_labels l on l.id = e.label_id
              left join public.profiles profile on profile.user_id = m.user_id
             where private.corrected_expense_amount(e.id) = t.amount
               and e.spent_on between t.occurred_on - 3 and t.occurred_on + 3
               -- Another member's expense only matters where this account usually goes.
               and (m.user_id = t.user_id or e.schedule_id is not null or b.id = account.budget_id)
               and not exists (
                   select 1 from private.bank_transactions x
                    where x.user_id = t.user_id
                      and (x.linked_id = e.id
                        or (x.linked_id = e.schedule_id and x.linked_on = e.scheduled_for)))
             order by (e.schedule_id is not null) desc, m.user_id = t.user_id desc,
                      abs(e.spent_on - t.occurred_on), e.created_at
             limit 1;
            if found then
                return jsonb_build_object(
                    'kind', case when found_entry.schedule_id is not null then 'RECURRING'
                                 when found_entry.is_mine then 'DUPLICATE' else 'OTHER_MEMBER' end,
                    'ready', found_entry.schedule_id is not null,
                    'link_kind', 'EXPENSE', 'link_id', found_entry.id,
                    'match_title', found_entry.title, 'match_on', found_entry.spent_on,
                    'member_name', nullif(split_part(found_entry.member_name, ' ', 1), ''),
                    'budget_id', found_entry.budget_id, 'budget_name', found_entry.budget_name);
            end if;

            select e.id, e.spent_on, e.description as title into found_entry
              from private.trip_expenses e
              join private.trips trip on trip.id = e.trip_id and trip.currency = t.currency_code
              join private.trip_members m on m.id = e.author_id and m.user_id = t.user_id
             where e.amount = t.amount and e.spent_on between t.occurred_on - 3 and t.occurred_on + 3
               and not exists (select 1 from private.bank_transactions x
                                where x.user_id = t.user_id and x.linked_id = e.id)
             order by abs(e.spent_on - t.occurred_on), e.created_at limit 1;
            if found then
                return jsonb_build_object('kind', 'DUPLICATE', 'ready', false,
                    'link_kind', 'TRIP_EXPENSE', 'link_id', found_entry.id,
                    'match_title', found_entry.title, 'match_on', found_entry.spent_on);
            end if;

            -- A recurring expense that SpendWise will only add in the next days.
            select s.id, s.next_occurrence_on, coalesce(s.description, l.name) as title,
                   b.id as budget_id, b.name as budget_name
              into found_entry
              from public.expense_schedules s
              join public.budgets b on b.id = s.budget_id and b.archived_at is null
                                   and b.currency_code = t.currency_code
              join public.budget_members mine on mine.budget_id = b.id and mine.user_id = t.user_id
                                             and mine.removed_at is null
              join public.expense_labels l on l.id = s.label_id
             where s.status = 'ACTIVE' and s.amount = t.amount
               and s.next_occurrence_on between t.occurred_on and t.occurred_on + 3
               and not exists (select 1 from private.bank_transactions x
                                where x.user_id = t.user_id and x.linked_id = s.id
                                  and x.linked_on = s.next_occurrence_on)
             order by s.next_occurrence_on limit 1;
            if found then
                return jsonb_build_object('kind', 'RECURRING', 'ready', true,
                    'link_kind', 'SCHEDULE', 'link_id', found_entry.id,
                    'match_title', found_entry.title, 'match_on', found_entry.next_occurrence_on,
                    'budget_id', found_entry.budget_id, 'budget_name', found_entry.budget_name);
            end if;
        end if;
    elsif not t.match_rejected then
        select i.id, i.occurred_on, i.schedule_id, i.description as title,
               b.id as budget_id, b.name as budget_name
          into found_entry
          from public.income_entries i
          join public.budgets b on b.id = i.budget_id and b.archived_at is null
                               and b.currency_code = t.currency_code
          join public.budget_members m on m.id = i.income_member_id and m.user_id = t.user_id
                                      and m.removed_at is null
         where i.amount = t.amount
           and i.occurred_on between t.occurred_on - 3 and t.occurred_on + 3
           and not exists (select 1 from private.bank_transactions x
                            where x.user_id = t.user_id and x.linked_id = i.id)
         order by (i.schedule_id is not null) desc, abs(i.occurred_on - t.occurred_on), i.created_at
         limit 1;
        if found then
            return jsonb_build_object(
                'kind', case when found_entry.schedule_id is not null then 'RECURRING' else 'DUPLICATE' end,
                'ready', found_entry.schedule_id is not null,
                'link_kind', 'INCOME', 'link_id', found_entry.id,
                'match_title', found_entry.title, 'match_on', found_entry.occurred_on,
                'budget_id', found_entry.budget_id, 'budget_name', found_entry.budget_name);
        end if;

        -- Money back for something bought in the last 90 days at the same shop.
        select e.id, e.spent_on, private.corrected_expense_amount(e.id) as cost,
               b.id as budget_id, b.name as budget_name
          into found_entry
          from public.expense_entries e
          join public.budgets b on b.id = e.budget_id and b.archived_at is null
                               and b.currency_code = t.currency_code
          join public.budget_members m on m.id = e.recorded_by_member_id and m.user_id = t.user_id
                                      and m.removed_at is null and m.role in ('OWNER', 'CONTRIBUTOR')
          left join private.bank_transactions origin
            on origin.user_id = t.user_id and origin.linked_id = e.id
         where e.spent_on between t.occurred_on - 90 and t.occurred_on
           and private.corrected_expense_amount(e.id) >= t.amount
           and (private.bank_text_key(origin.counterparty) = merchant
             or private.bank_text_names(merchant, e.description))
         order by (private.corrected_expense_amount(e.id) = t.amount) desc, e.spent_on desc, e.created_at desc
         limit 1;
        if found then
            return jsonb_build_object('kind', 'REFUND', 'ready', false,
                'expense_id', found_entry.id, 'match_amount', found_entry.cost,
                'match_on', found_entry.spent_on,
                'budget_id', found_entry.budget_id, 'budget_name', found_entry.budget_name);
        end if;
    end if;

    if not t.match_rejected then
        -- A person in "Dívidas" whose name is in the bank's text.
        select person.id, person.name, owed.balance into found_entry
          from private.debt_people person
          cross join lateral (
              select sum(case when d.direction = case t.direction when 'IN' then 'OWED_TO_ME' else 'I_OWE' end
                              then 1 else -1 end * (d.amount - private.debt_paid_amount(d.id))) as balance
                from private.debts d
               where d.person_id = person.id and d.currency_code = t.currency_code
                 and d.amount > private.debt_paid_amount(d.id)) owed
         where person.user_id = t.user_id and owed.balance >= t.amount
           and private.bank_text_names(merchant, person.name)
         order by owed.balance = t.amount desc, owed.balance limit 1;
        if found then
            return destination || jsonb_build_object('kind', 'DEBT', 'ready', false,
                'person_id', found_entry.id, 'member_name', found_entry.name,
                'match_amount', found_entry.balance);
        end if;

        -- A member of a shared budget who has to settle up with this person.
        select b.id as budget_id, b.name as budget_name, other.id as member_id,
               split_part(profile.full_name, ' ', 1) as member_name,
               least(abs(theirs.balance), abs(my_balance.balance)) as balance
          into found_entry
          from public.budget_members mine
          join public.budgets b on b.id = mine.budget_id and b.budget_type = 'SHARED'
                               and b.archived_at is null and b.currency_code = t.currency_code
          join private.budget_member_balances(b.id) my_balance on my_balance.member_id = mine.id
          join private.budget_member_balances(b.id) theirs on theirs.member_id <> mine.id
          join public.budget_members other on other.id = theirs.member_id
          join public.profiles profile on profile.user_id = other.user_id
         where mine.user_id = t.user_id and mine.removed_at is null
           and mine.role in ('OWNER', 'CONTRIBUTOR')
           and case t.direction when 'IN' then my_balance.balance >= t.amount and -theirs.balance >= t.amount
                                else -my_balance.balance >= t.amount and theirs.balance >= t.amount end
           and private.bank_text_names(merchant, profile.full_name)
         limit 1;
        if found then
            return jsonb_build_object('kind', 'SETTLEMENT', 'ready', false,
                'member_id', found_entry.member_id, 'member_name', found_entry.member_name,
                'match_amount', found_entry.balance,
                'budget_id', found_entry.budget_id, 'budget_name', found_entry.budget_name);
        end if;
    end if;

    if target.member_id is null then
        return jsonb_build_object('kind', case t.direction when 'IN' then 'INCOME' else 'EXPENSE' end,
            'ready', false);
    end if;
    if t.direction = 'IN' then
        return destination || jsonb_build_object('kind', 'INCOME', 'ready',
            rule.budget_id is not null and exists (
                select 1 from public.budget_allocation_sets s
                 where s.budget_id = rule.budget_id and s.status = 'ACTIVE'));
    end if;

    if rule.budget_id is not null then
        select c.name as category_name, l.name as label_name into found_entry
          from public.expense_labels l
          join public.budget_categories c on c.budget_id = l.budget_id and c.id = l.category_id
         where l.budget_id = rule.budget_id and l.category_id = rule.category_id
           and l.id = rule.label_id and not l.is_system and c.archived_at is null;
        if found then
            return destination || jsonb_build_object('kind', 'EXPENSE', 'ready', true,
                'category_id', rule.category_id, 'category_name', found_entry.category_name,
                'label_id', rule.label_id, 'label_name', found_entry.label_name);
        end if;
    end if;
    -- The categories used most in the last 90 days. A label comes along only when
    -- it is the category's only one, because then there is nothing left to choose.
    return destination || jsonb_build_object('kind', 'EXPENSE', 'ready', false, 'options', coalesce((
        select jsonb_agg(jsonb_build_object('category_id', q.id, 'category_name', q.name,
                                            'label_id', q.only_label) order by q.uses desc, q.name)
          from (select c.id, c.name, count(e.id) as uses,
                       (select (array_agg(l.id))[1] from public.expense_labels l
                         where l.budget_id = c.budget_id and l.category_id = c.id and not l.is_system
                        having count(*) = 1) as only_label
                  from public.budget_categories c
                  left join public.expense_entries e
                    on e.budget_id = c.budget_id and e.category_id = c.id
                   and e.spent_on > t.occurred_on - 90
                 where c.budget_id = (destination ->> 'budget_id')::uuid and c.archived_at is null
                   and exists (select 1 from public.expense_labels l
                                where l.budget_id = c.budget_id and l.category_id = c.id and not l.is_system)
                 group by c.budget_id, c.id
                 order by uses desc, c.name limit 2) q), '[]'::jsonb));
end;
$function$;

-- Everything the app shows about the person's own bank connections.
create function public.get_bank_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    return jsonb_build_object(
        'has_access', exists (select 1 from private.bank_access a where a.user_id = actor),
        'connections', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', c.id, 'bank_name', c.bank_name, 'bank_country', c.bank_country,
                       'valid_until', c.valid_until, 'last_synced_at', c.last_synced_at,
                       'accounts', coalesce((
                           select jsonb_agg(jsonb_build_object(
                                      'id', a.id, 'name', a.name, 'last_four', a.last_four,
                                      'currency_code', a.currency_code, 'enabled', a.enabled,
                                      'budget_id', a.budget_id, 'paid_by_me', a.paid_by_me)
                                      order by a.name, a.id)
                             from private.bank_accounts a where a.connection_id = c.id), '[]'::jsonb))
                       order by c.created_at)
              from private.bank_connections c where c.user_id = actor), '[]'::jsonb),
        'notices', coalesce((
            select jsonb_build_object('frequency', p.frequency, 'hide_amounts', p.hide_amounts)
              from private.bank_notice_preferences p where p.user_id = actor),
            '{"frequency":"EACH","hide_amounts":false}'::jsonb),
        'transactions', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', q.id, 'direction', q.direction, 'amount', q.amount,
                       'currency_code', q.currency_code, 'occurred_on', q.occurred_on,
                       'counterparty', q.counterparty, 'account_name', q.account_name,
                       'suggestion', q.suggestion)
                       order by q.occurred_on desc, q.created_at desc, q.id)
              from (select t.*, a.name as account_name, private.bank_suggestion(t.id) as suggestion
                      from private.bank_transactions t
                      join private.bank_accounts a on a.id = t.account_id
                     where t.user_id = actor and t.status = 'PENDING'
                     order by t.occurred_on desc, t.created_at desc, t.id
                     limit 200) q), '[]'::jsonb)
    );
end;
$function$;

-- Connecting: a one-time state proves that the person who comes back from the
-- bank is the one who left.
create function public.begin_bank_authorization(p_bank_name text, p_bank_country text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_access();
    state text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    if (select count(*) from private.bank_authorizations a
         where a.user_id = actor and a.created_at > now() - interval '1 hour') >= 10 then
        raise exception using errcode = '23514', message = 'Too many attempts to connect a bank';
    end if;
    insert into private.bank_authorizations (user_id, state_hash, bank_name, bank_country)
    values (actor, sha256(convert_to(state, 'UTF8')), btrim(p_bank_name), p_bank_country);
    return state;
end;
$function$;

create function public.claim_bank_authorization(p_state text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_access();
    authorization_id uuid;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    update private.bank_authorizations a
       set claimed_at = now()
     where a.state_hash = sha256(convert_to(coalesce(p_state, ''), 'UTF8'))
       and a.user_id = actor and a.claimed_at is null
       and a.created_at > now() - interval '1 hour'
    returning a.id into authorization_id;
    if authorization_id is null then
        raise exception using errcode = 'P0002', message = 'This bank authorization is no longer valid';
    end if;
    return authorization_id;
end;
$function$;

-- Only the API may say what the bank answered, so these four use the service role.
create function public.save_bank_connection(
    p_authorization_id uuid, p_session_id text, p_valid_until timestamptz, p_accounts jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    origin private.bank_authorizations%rowtype;
    connection uuid;
    old_sessions jsonb;
begin
    delete from private.bank_authorizations a
     where a.id = p_authorization_id and a.claimed_at is not null
    returning a.* into origin;
    if origin.id is null or not exists (select 1 from private.bank_access x where x.user_id = origin.user_id) then
        raise exception using errcode = 'P0002', message = 'This bank authorization is no longer valid';
    end if;
    insert into private.bank_connections (user_id, bank_name, bank_country, session_id, valid_until)
    values (origin.user_id, origin.bank_name, origin.bank_country, p_session_id, p_valid_until)
    returning id into connection;
    -- The same account keeps its budget and its list when the permission is renewed.
    insert into private.bank_accounts (user_id, connection_id, account_key, provider_uid, name, last_four, currency_code)
    select distinct on (a.account_key) origin.user_id, connection, a.account_key, a.uid,
           left(btrim(a.name), 120), a.last_four, a.currency_code
      from jsonb_to_recordset(p_accounts)
           as a(account_key text, uid text, name text, last_four text, currency_code text)
    on conflict (user_id, account_key) do update
       set connection_id = excluded.connection_id, provider_uid = excluded.provider_uid;
    with replaced as (
        delete from private.bank_connections c
         where c.user_id = origin.user_id and c.id <> connection
           and not exists (select 1 from private.bank_accounts a where a.connection_id = c.id)
        returning c.session_id
    )
    select coalesce(jsonb_agg(r.session_id), '[]'::jsonb) into old_sessions from replaced r;
    return jsonb_build_object('connection_id', connection, 'old_sessions', old_sessions);
end;
$function$;

-- What to fetch now, for one person or, without one, for everybody. Marking the
-- attempt first keeps two updates from fetching the same thing.
create function public.begin_bank_sync(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = pg_catalog
as $function$
    with due as (
        update private.bank_connections c
           set last_attempt_at = clock_timestamp()
         where (p_user_id is null or c.user_id = p_user_id)
           and c.valid_until > now()
           and (c.retry_after is null or c.retry_after <= now())
           and (c.last_attempt_at is null or c.last_attempt_at < now() - interval '10 minutes')
           and exists (select 1 from private.bank_access x where x.user_id = c.user_id)
           and exists (select 1 from private.bank_accounts a where a.connection_id = c.id and a.enabled)
        returning c.id, c.bank_name, c.bank_country
    )
    select coalesce(jsonb_agg(jsonb_build_object(
               'connection_id', due.id, 'bank_name', due.bank_name, 'bank_country', due.bank_country,
               'accounts', (
                   select jsonb_agg(jsonb_build_object('id', a.id, 'uid', a.provider_uid,
                              -- Banks can take days to book a payment, so look back a little.
                              'from', greatest(a.started_on, a.last_synced_at::date - 7)))
                     from private.bank_accounts a where a.connection_id = due.id and a.enabled)
           )), '[]'::jsonb)
      from due
$function$;

create function public.save_bank_transactions(p_account_id uuid, p_transactions jsonb)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    account private.bank_accounts%rowtype;
    added integer;
begin
    select a.* into account from private.bank_accounts a where a.id = p_account_id and a.enabled for update;
    if not found then
        return 0;
    end if;
    insert into private.bank_transactions (
        user_id, account_id, entry_key, direction, amount, currency_code, occurred_on,
        counterparty, counterparty_key, is_cash
    )
    select account.user_id, account.id, t.entry_key, t.direction, t.amount, t.currency_code, t.occurred_on,
           left(btrim(t.counterparty), 120), t.counterparty_key, coalesce(t.is_cash, false)
      from jsonb_to_recordset(p_transactions) as t(
          entry_key text, direction text, amount numeric, currency_code text, occurred_on date,
          counterparty text, counterparty_key text, is_cash boolean)
     where t.occurred_on >= account.started_on
    on conflict (account_id, entry_key) do nothing;
    get diagnostics added = row_count;
    update private.bank_accounts a set last_synced_at = now() where a.id = account.id;
    return added;
end;
$function$;

create function public.finish_bank_sync(p_connection_id uuid, p_outcome text)
returns void
language sql
security definer
set search_path = pg_catalog
as $function$
    update private.bank_connections c
       set last_synced_at = case when p_outcome = 'OK' then now() else c.last_synced_at end,
           retry_after = case when p_outcome = 'RATE_LIMITED' then now() + interval '6 hours' end,
           valid_until = case when p_outcome = 'EXPIRED' then least(c.valid_until, now()) else c.valid_until end
     where c.id = p_connection_id
$function$;

-- Lets the API answer the scheduled job once per password.
create function public.claim_bank_sync_run(p_token text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
    update private.bank_sync_runs r set claimed_at = now()
     where r.token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'))
       and r.claimed_at is null and r.created_at > now() - interval '10 minutes';
    return found;
end;
$function$;

create function public.save_bank_accounts(p_connection_id uuid, p_accounts jsonb, p_include_past boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_access();
    today date := (now() at time zone 'Europe/Lisbon')::date;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    if not exists (select 1 from private.bank_connections c where c.id = p_connection_id and c.user_id = actor) then
        raise exception using errcode = 'P0002', message = 'Bank connection not found';
    end if;
    if exists (
        select 1 from jsonb_to_recordset(p_accounts) as i(id uuid, enabled boolean, budget_id uuid)
         where i.enabled is null
            or not exists (select 1 from private.bank_accounts a
                            where a.id = i.id and a.connection_id = p_connection_id)
            or (i.enabled and not exists (
                select 1 from public.budget_members m
                  join public.budgets b on b.id = m.budget_id
                 where m.budget_id = i.budget_id and m.user_id = actor and m.removed_at is null
                   and m.role in ('OWNER', 'CONTRIBUTOR') and b.archived_at is null))
    ) then
        raise exception using errcode = '22023', message = 'Bank account details are invalid';
    end if;
    update private.bank_accounts a
       set enabled = i.enabled,
           budget_id = case when i.enabled then i.budget_id else a.budget_id end,
           paid_by_me = coalesce(i.paid_by_me, false),
           started_on = case
               when not i.enabled then a.started_on
               when coalesce(p_include_past, false) then least(a.started_on, today - 30)
               -- Switched on again: what happened while it was off stays out.
               when a.enabled then coalesce(a.started_on, today)
               else today end
      from jsonb_to_recordset(p_accounts) as i(id uuid, enabled boolean, budget_id uuid, paid_by_me boolean)
     where a.id = i.id and a.connection_id = p_connection_id;
    delete from private.bank_transactions t
     using private.bank_accounts a
     where a.id = t.account_id and a.connection_id = p_connection_id
       and not a.enabled and t.status = 'PENDING';
    if coalesce(p_include_past, false) then
        update private.bank_accounts a set last_synced_at = null where a.connection_id = p_connection_id;
    end if;
    update private.bank_connections c set last_attempt_at = null where c.id = p_connection_id;
end;
$function$;

-- Disconnecting removes everything received from the bank. What was confirmed is
-- already an entry of its own and stays. Answers with the sessions to close.
create function public.delete_bank_connection(p_connection_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
    sessions jsonb;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    with ended as (
        delete from private.bank_connections c
         where c.user_id = actor and c.id = p_connection_id
        returning c.session_id
    )
    select coalesce(jsonb_agg(e.session_id), '[]'::jsonb) into sessions from ended e;
    return sessions;
end;
$function$;

-- The permissions to close when the account is deleted.
create function public.list_bank_sessions()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    return coalesce((select jsonb_agg(c.session_id) from private.bank_connections c
                      where c.user_id = actor), '[]'::jsonb);
end;
$function$;

create function public.save_bank_notices(p_frequency text, p_hide_amounts boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    if p_frequency is null or p_frequency not in ('EACH', 'DAILY', 'NEVER') or p_hide_amounts is null then
        raise exception using errcode = '22023', message = 'Notification settings are invalid';
    end if;
    insert into private.bank_notice_preferences (user_id, frequency, hide_amounts)
    values (actor, p_frequency, p_hide_amounts)
    on conflict (user_id) do update
       set frequency = excluded.frequency, hide_amounts = excluded.hide_amounts;
end;
$function$;

-- The list was opened, so what is in it needs no notification.
create function public.mark_bank_seen()
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    insert into private.bank_notice_preferences (user_id) values (actor)
    on conflict (user_id) do update set seen_until = now();
end;
$function$;

-- What the phone should announce now, once. Empty when there is nothing new.
create function public.take_bank_notice()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
    preferences private.bank_notice_preferences%rowtype;
    lisbon_hour integer := extract(hour from now() at time zone 'Europe/Lisbon');
    ending date;
    summary jsonb;
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    insert into private.bank_notice_preferences (user_id, seen_until) values (actor, '-infinity')
    on conflict (user_id) do nothing;
    select p.* into preferences from private.bank_notice_preferences p where p.user_id = actor for update;
    if preferences.frequency = 'NEVER' or lisbon_hour < 8
       or (preferences.frequency = 'DAILY' and lisbon_hour < 22) then
        return '{}'::jsonb;
    end if;

    select jsonb_build_object('count', count(*), 'hide_amounts', preferences.hide_amounts)
           || case when count(distinct t.currency_code) = 1 then jsonb_build_object(
                  'currency_code', min(t.currency_code),
                  'money_out', coalesce(sum(t.amount) filter (where t.direction = 'OUT'), 0),
                  'money_in', coalesce(sum(t.amount) filter (where t.direction = 'IN'), 0))
              else '{}'::jsonb end
      into summary
      from private.bank_transactions t
     where t.user_id = actor and t.status = 'PENDING' and t.created_at > preferences.seen_until;
    if (summary ->> 'count')::integer = 0 then
        summary := '{}'::jsonb;
    end if;
    update private.bank_notice_preferences p set seen_until = now() where p.user_id = actor;

    with warned as (
        update private.bank_connections c set expiry_notice_at = now()
         where c.user_id = actor and c.expiry_notice_at is null
           and c.valid_until < now() + interval '7 days'
        returning c.valid_until
    )
    select min(w.valid_until)::date into ending from warned w;
    return summary || case when ending is null then '{}'::jsonb
                           else jsonb_build_object('permission_ends_on', ending) end;
end;
$function$;

-- Locks a waiting transaction of the signed-in person.
create function private.lock_bank_transaction(p_transaction_id uuid)
returns private.bank_transactions
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
    t private.bank_transactions%rowtype;
begin
    perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    select x.* into t from private.bank_transactions x
     where x.id = p_transaction_id and x.user_id = actor and x.status = 'PENDING' for update;
    if not found then
        raise exception using errcode = 'P0002', message = 'This transaction is no longer waiting';
    end if;
    return t;
end;
$function$;

create function private.close_bank_transaction(
    p_transaction_id uuid, p_status text, p_kind text, p_linked_id uuid, p_linked_on date
)
returns void
language sql
security definer
set search_path = pg_catalog
as $function$
    update private.bank_transactions t
       set status = p_status, linked_kind = p_kind, linked_id = p_linked_id, linked_on = p_linked_on,
           resolved_at = now()
     where t.id = p_transaction_id and t.user_id = auth.uid() and t.status = 'PENDING'
$function$;

create function private.learn_bank_rule(
    p_transaction_id uuid, p_budget_id uuid, p_category_id uuid, p_label_id uuid, p_paid_by_member_id uuid
)
returns void
language sql
security definer
set search_path = pg_catalog
as $function$
    insert into private.bank_rules (user_id, direction, merchant_key, budget_id, category_id, label_id, paid_by_member_id)
    select t.user_id, t.direction, private.bank_text_key(t.counterparty),
           p_budget_id, p_category_id, p_label_id, p_paid_by_member_id
      from private.bank_transactions t
     where t.id = p_transaction_id and t.user_id = auth.uid()
       and private.bank_text_key(t.counterparty) <> ''
    on conflict (user_id, direction, merchant_key) do update
       set budget_id = excluded.budget_id, category_id = excluded.category_id,
           label_id = excluded.label_id, paid_by_member_id = excluded.paid_by_member_id, updated_at = now()
$function$;

-- Whether an existing entry may be linked: the person can see it and it is not taken.
create function private.bank_link_allowed(p_user_id uuid, p_kind text, p_id uuid)
returns date
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    select x.occurred_on from (
        select e.id, 'EXPENSE' as kind, e.spent_on as occurred_on
          from public.expense_entries e where private.current_budget_member_id(e.budget_id) is not null and e.id = p_id
        union all
        select i.id, 'INCOME', i.occurred_on
          from public.income_entries i where private.current_budget_member_id(i.budget_id) is not null and i.id = p_id
        union all
        select s.id, 'SCHEDULE', s.next_occurrence_on
          from public.expense_schedules s where private.current_budget_member_id(s.budget_id) is not null and s.id = p_id
        union all
        select e.id, 'TRIP_EXPENSE', e.spent_on
          from private.trip_expenses e where private.trip_actor(e.trip_id) is not null and e.id = p_id
    ) x
     where x.kind = p_kind
       and not exists (select 1 from private.bank_transactions t
                        where t.user_id = p_user_id and t.linked_id = p_id
                          and (p_kind <> 'SCHEDULE' or t.linked_on = x.occurred_on))
$function$;

-- Equal parts in cents; the first members take the cents left over.
create function private.bank_equal_shares(p_amount numeric, p_members uuid[], p_key text)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $function$
    select jsonb_agg(jsonb_build_object(p_key, m.id, 'amount', m.share))
      from (select id, trunc(p_amount / cardinality(p_members), 2)
                   + case when position <= mod(p_amount * 100, cardinality(p_members))
                          then 0.01 else 0 end as share
              from unnest(p_members) with ordinality as x(id, position)) m
     where m.share > 0
$function$;

create function private.bank_budget_members(p_budget_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    select array_agg(m.id order by m.joined_at, m.id) from public.budget_members m
     where m.budget_id = p_budget_id and m.removed_at is null
       and private.current_budget_member_id(p_budget_id) is not null
$function$;

-- The signed-in person comes first.
create function private.bank_trip_members(p_trip_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = pg_catalog
as $function$
    select array_agg(m.id order by m.id = private.trip_actor(p_trip_id) desc, m.id) from private.trip_members m
     where m.trip_id = p_trip_id and m.removed_at is null and private.trip_actor(p_trip_id) is not null
$function$;

create function private.reject_bank_match(p_transaction_id uuid)
returns void
language sql
security definer
set search_path = pg_catalog
as $function$
    update private.bank_transactions t set match_rejected = true
     where t.id = p_transaction_id and t.user_id = auth.uid() and t.status = 'PENDING'
$function$;

create function private.bank_budget_target(p_budget_id uuid, p_currency text, p_on date)
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    period uuid;
begin
    select d.period_id into period from private.bank_destination(auth.uid(), p_budget_id, p_currency, p_on) d;
    if period is null then
        raise exception using errcode = '23514', message = 'This budget cannot receive the transaction';
    end if;
    return period;
end;
$function$;

-- The person's answer about one transaction. It runs as that person and uses the
-- functions an entry made by hand uses, so every rule of theirs applies.
create function public.resolve_bank_transaction(p_transaction_id uuid, p_action text, p jsonb)
returns void
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
    t private.bank_transactions;
    budget uuid := (p ->> 'budget_id')::uuid;
    period uuid;
    payer uuid := (p ->> 'paid_by_member_id')::uuid;
    entry uuid;
    linked_date date;
    expense public.expense_entries%rowtype;
    members uuid[];
    title text;
begin
    t := private.lock_bank_transaction(p_transaction_id);
    title := coalesce(nullif(btrim(p ->> 'description'), ''), t.counterparty);

    if p_action = 'IGNORE' then
        perform private.close_bank_transaction(t.id, 'IGNORED', null, null, null);
    elsif p_action = 'NOT_THE_SAME' then
        perform private.reject_bank_match(t.id);
    elsif p_action = 'LINK' then
        linked_date := private.bank_link_allowed(t.user_id, p ->> 'link_kind', (p ->> 'link_id')::uuid);
        if linked_date is null then
            raise exception using errcode = 'P0002', message = 'Entry not found';
        end if;
        perform private.close_bank_transaction(t.id, 'CONFIRMED', p ->> 'link_kind', (p ->> 'link_id')::uuid, linked_date);
    elsif p_action = 'EXPENSE' and t.direction = 'OUT' then
        period := private.bank_budget_target(budget, t.currency_code, t.occurred_on);
        if payer is null then
            entry := public.record_expense(
                p_budget_id => budget, p_period_id => period, p_category_id => (p ->> 'category_id')::uuid,
                p_label_id => (p ->> 'label_id')::uuid, p_amount => t.amount, p_spent_on => t.occurred_on,
                p_description => title);
        else
            entry := public.record_shared_expense(
                budget, period, (p ->> 'category_id')::uuid, (p ->> 'label_id')::uuid, t.amount, t.occurred_on,
                title, 'NOT_REQUESTED', null, payer,
                private.bank_equal_shares(t.amount, private.bank_budget_members(budget), 'member_id'));
        end if;
        if coalesce((p ->> 'remember')::boolean, false) then
            perform private.learn_bank_rule(t.id, budget, (p ->> 'category_id')::uuid, (p ->> 'label_id')::uuid, payer);
        end if;
        perform private.close_bank_transaction(t.id, 'CONFIRMED', 'EXPENSE', entry, t.occurred_on);
    elsif p_action = 'INCOME' and t.direction = 'IN' then
        period := private.bank_budget_target(budget, t.currency_code, t.occurred_on);
        entry := public.record_income_with_description(
            budget, period, t.amount, t.occurred_on, title, null, null, null);
        if coalesce((p ->> 'remember')::boolean, false) then
            perform private.learn_bank_rule(t.id, budget, null, null, null);
        end if;
        perform private.close_bank_transaction(t.id, 'CONFIRMED', 'INCOME', entry, t.occurred_on);
    elsif p_action = 'TRIP' and t.direction = 'OUT' then
        members := private.bank_trip_members((p ->> 'trip_id')::uuid);
        if members is null or not exists (
            select 1 from jsonb_array_elements(public.trip_operation('list', '{}'::jsonb)) trip
             where trip ->> 'id' = p ->> 'trip_id' and trip ->> 'currency' = t.currency_code
        ) then
            raise exception using errcode = '23514', message = 'This trip cannot receive the transaction';
        end if;
        entry := (public.trip_operation('saveExpense', jsonb_build_object(
            'tripId', p ->> 'trip_id', 'paidBy', members[1],
            'date', t.occurred_on, 'category', p ->> 'category', 'description', left(title, 120),
            'amount', t.amount, 'shares', private.bank_equal_shares(t.amount, members, 'memberId')
        )) ->> 'id')::uuid;
        perform private.close_bank_transaction(t.id, 'CONFIRMED', 'TRIP_EXPENSE', entry, t.occurred_on);
    elsif p_action = 'REFUND' and t.direction = 'IN' then
        -- Visible through the person's own access, like any other correction.
        select e.* into expense from public.expense_entries e
         where e.id = (p ->> 'expense_id')::uuid
           and exists (select 1 from public.budgets b
                        where b.id = e.budget_id and b.currency_code = t.currency_code);
        if not found then
            raise exception using errcode = 'P0002', message = 'Expense not found';
        end if;
        if t.amount > expense.amount - coalesce((
               select sum(a.amount_delta) from public.budget_adjustments a
                where a.corrected_expense_entry_id = expense.id), 0) then
            raise exception using errcode = '23514', message = 'The refund is larger than the expense';
        end if;
        entry := public.record_budget_adjustment(
            expense.budget_id, expense.period_id, expense.category_id, t.amount, title,
            expense.spent_on, expense.id);
        perform private.close_bank_transaction(t.id, 'CONFIRMED', 'REFUND', entry, t.occurred_on);
    elsif p_action = 'DEBT' then
        entry := public.record_debt_person_payment(
            (p ->> 'person_id')::uuid, case t.direction when 'IN' then 'OWED_TO_ME' else 'I_OWE' end,
            t.currency_code, t.amount, t.occurred_on);
        perform private.close_bank_transaction(t.id, 'CONFIRMED', 'DEBT', entry, t.occurred_on);
    elsif p_action = 'SETTLEMENT' then
        perform private.bank_budget_target(budget, t.currency_code, t.occurred_on);
        entry := case t.direction
            when 'IN' then public.record_budget_settlement(budget, (p ->> 'member_id')::uuid,
                private.current_budget_member_id(budget), t.amount)
            else public.record_budget_settlement(budget, private.current_budget_member_id(budget),
                (p ->> 'member_id')::uuid, t.amount) end;
        perform private.close_bank_transaction(t.id, 'CONFIRMED', 'SETTLEMENT', entry, t.occurred_on);
    else
        raise exception using errcode = '22023', message = 'Unknown answer for this transaction';
    end if;
end;
$function$;

-- Confirms the given transactions that are still sure. One that changed in the
-- meantime stays in the list instead of stopping the others.
create function public.confirm_bank_transactions(p_transaction_ids uuid[])
returns integer
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
    transaction_id uuid;
    suggestion jsonb;
    confirmed integer := 0;
begin
    if p_transaction_ids is null or cardinality(p_transaction_ids) not between 1 and 200 then
        raise exception using errcode = '22023', message = 'Choose between 1 and 200 transactions';
    end if;
    perform private.require_bank_user();
    foreach transaction_id in array p_transaction_ids loop
        suggestion := private.bank_suggestion(transaction_id);
        continue when suggestion is null or not (suggestion ->> 'ready')::boolean;
        begin
            perform public.resolve_bank_transaction(transaction_id,
                case suggestion ->> 'kind' when 'RECURRING' then 'LINK' else suggestion ->> 'kind' end,
                suggestion);
            confirmed := confirmed + 1;
        exception
            when check_violation or invalid_parameter_value or no_data_found or insufficient_privilege then
                null;
        end;
    end loop;
    return confirmed;
end;
$function$;

create function public.export_bank_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
    actor uuid := private.require_bank_user();
begin
    if not (select private.mfa_assurance_satisfied()) then
        raise exception using errcode = '42501', message = 'Multi-factor authentication is required';
    end if;
    return jsonb_build_object(
        'connections', coalesce((
            select jsonb_agg(jsonb_build_object('bank_name', c.bank_name, 'connected_at', c.created_at,
                       'valid_until', c.valid_until, 'accounts', (
                           select jsonb_agg(jsonb_build_object('name', a.name, 'last_four', a.last_four,
                                      'currency_code', a.currency_code, 'enabled', a.enabled) order by a.name)
                             from private.bank_accounts a where a.connection_id = c.id)) order by c.created_at)
              from private.bank_connections c where c.user_id = actor), '[]'::jsonb),
        'transactions', coalesce((
            select jsonb_agg(jsonb_build_object('occurred_on', t.occurred_on, 'direction', t.direction,
                       'amount', t.amount, 'currency_code', t.currency_code, 'counterparty', t.counterparty,
                       'status', t.status) order by t.occurred_on desc, t.id)
              from private.bank_transactions t where t.user_id = actor), '[]'::jsonb),
        'remembered_shops', coalesce((
            select jsonb_agg(jsonb_build_object('shop', r.merchant_key, 'direction', r.direction,
                       'budget_id', r.budget_id, 'category_id', r.category_id) order by r.merchant_key)
              from private.bank_rules r where r.user_id = actor), '[]'::jsonb)
    );
end;
$function$;

create function private.delete_bank_data_of_leaving_account()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
    delete from private.bank_connections c where c.user_id = new.user_id;
    delete from private.bank_authorizations a where a.user_id = new.user_id;
    delete from private.bank_rules r where r.user_id = new.user_id;
    delete from private.bank_notice_preferences p where p.user_id = new.user_id;
    delete from private.bank_access a where a.user_id = new.user_id;
    return new;
end;
$function$;
create trigger account_deletion_removes_bank_data
    after insert on private.account_deletion_requests
    for each row execute function private.delete_bank_data_of_leaving_account();

-- Runs every hour because the job's clock is UTC, and acts at 8:00, 13:00, 18:00
-- and 22:00 in Lisbon. It also forgets what is no longer needed.
create function private.run_bank_schedule(p_now timestamptz default now())
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    target text;
begin
    delete from private.bank_authorizations a where a.created_at < p_now - interval '1 day';
    delete from private.bank_sync_runs r where r.created_at < p_now - interval '1 day';
    -- Long after the bank stops repeating them, answered transactions serve no purpose.
    delete from private.bank_transactions t
     where t.status <> 'PENDING' and t.resolved_at < p_now - interval '90 days'
       and t.occurred_on < (p_now - interval '90 days')::date;

    select s.sync_url into target from private.bank_settings s;
    if target is null
       or extract(hour from p_now at time zone 'Europe/Lisbon') not in (8, 13, 18, 22)
       or not exists (select 1 from private.bank_connections c where c.valid_until > p_now) then
        return false;
    end if;
    insert into private.bank_sync_runs (token_hash) values (sha256(convert_to(token, 'UTF8')));
    perform net.http_post(url => target, body => jsonb_build_object('token', token),
                          timeout_milliseconds => 60000);
    return true;
end;
$function$;

select cron.schedule('spendwise-bank-updates', '0 * * * *', 'select private.run_bank_schedule();');

do $grants$
declare
    target record;
begin
    for target in
        select p.oid::regprocedure as signature, p.proname, n.nspname
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where (n.nspname = 'private' and (p.proname like '%bank%'))
            or (n.nspname = 'public' and p.proname like '%bank%')
    loop
        execute format('revoke all on function %s from public, anon, authenticated, service_role', target.signature);
        if target.nspname = 'public' and target.proname in (
            'save_bank_connection', 'begin_bank_sync', 'save_bank_transactions',
            'finish_bank_sync', 'claim_bank_sync_run'
        ) then
            execute format('grant execute on function %s to service_role', target.signature);
        -- Private functions cannot be called through the API: these serve the ones that run as the person.
        elsif target.nspname = 'public' or target.proname in (
            'require_bank_user', 'bank_suggestion', 'lock_bank_transaction', 'close_bank_transaction',
            'learn_bank_rule', 'bank_link_allowed', 'bank_equal_shares', 'bank_budget_members',
            'bank_trip_members', 'reject_bank_match', 'bank_budget_target'
        ) then
            execute format('grant execute on function %s to authenticated', target.signature);
        end if;
    end loop;
end;
$grants$;
