-- Trip groups are independent of budgets. All access goes through the narrowly
-- checked RPC below. Links are explicit, revocable grants for virtual records.
create table private.trips (
    id uuid primary key default gen_random_uuid(),
    name text not null check (length(btrim(name)) between 1 and 120),
    currency text not null check (currency ~ '^[A-Z]{3}$'),
    sync_mode text check (sync_mode in ('PERSONAL', 'SHARED')),
    created_at timestamptz not null default now()
);
create table private.trip_members (
    id uuid primary key default gen_random_uuid(),
    trip_id uuid not null references private.trips on delete cascade,
    user_id uuid references public.profiles(user_id) on delete set null,
    role text not null check (role in ('OWNER', 'MEMBER')),
    removed_at timestamptz,
    unique (trip_id, id)
);
create unique index trip_member_user_active on private.trip_members(trip_id, user_id)
    where removed_at is null and user_id is not null;
create unique index trip_one_owner on private.trip_members(trip_id)
    where role = 'OWNER' and removed_at is null;
create index trip_members_user on private.trip_members(user_id, trip_id) where removed_at is null;
create table private.trip_invitations (
    id uuid primary key default gen_random_uuid(),
    trip_id uuid not null references private.trips on delete cascade,
    token_hash bytea not null unique,
    expires_at timestamptz not null,
    consumed_at timestamptz,
    created_at timestamptz not null default now()
);
create index trip_invites_trip_time on private.trip_invitations(trip_id, created_at);
create table private.trip_expenses (
    id uuid primary key default gen_random_uuid(),
    trip_id uuid not null references private.trips on delete cascade,
    author_id uuid not null,
    paid_by uuid not null,
    spent_on date not null,
    category text not null check (length(btrim(category)) between 1 and 80),
    description text not null check (length(btrim(description)) between 1 and 120),
    amount numeric(19,4) not null check (amount > 0),
    created_at timestamptz not null default now(),
    unique (trip_id, id),
    foreign key (trip_id, author_id) references private.trip_members(trip_id, id),
    foreign key (trip_id, paid_by) references private.trip_members(trip_id, id)
);
create index trip_expenses_date on private.trip_expenses(trip_id, spent_on, id);
create table private.trip_shares (
    trip_id uuid not null,
    expense_id uuid not null,
    member_id uuid not null,
    amount numeric(19,4) not null check (amount >= 0),
    primary key (expense_id, member_id),
    foreign key (trip_id, expense_id) references private.trip_expenses(trip_id, id) on delete cascade,
    foreign key (trip_id, member_id) references private.trip_members(trip_id, id)
);
create index trip_shares_member on private.trip_shares(trip_id, member_id);
create table private.trip_settlements (
    id uuid primary key default gen_random_uuid(),
    trip_id uuid not null references private.trips on delete cascade,
    from_member uuid not null,
    to_member uuid not null,
    amount numeric(19,4) not null check (amount > 0),
    created_at timestamptz not null default now(),
    check (from_member <> to_member),
    foreign key (trip_id, from_member) references private.trip_members(trip_id, id),
    foreign key (trip_id, to_member) references private.trip_members(trip_id, id)
);
create index trip_settlements_trip on private.trip_settlements(trip_id);
create table private.trip_links (
    id uuid primary key default gen_random_uuid(),
    trip_id uuid not null references private.trips on delete cascade,
    budget_id uuid not null references public.budgets on delete cascade,
    trip_member_id uuid,
    authorized_member_id uuid not null,
    category_id uuid not null,
    label_id uuid not null,
    active boolean not null default true,
    unique (trip_id, budget_id),
    foreign key (trip_id, trip_member_id) references private.trip_members(trip_id, id),
    foreign key (budget_id, authorized_member_id) references public.budget_members(budget_id, id) on delete cascade,
    foreign key (budget_id, category_id, label_id) references public.expense_labels(budget_id, category_id, id)
);
create unique index trip_link_one_personal on private.trip_links(trip_id, trip_member_id)
    where trip_member_id is not null;
create unique index trip_link_one_shared on private.trip_links(trip_id) where trip_member_id is null;
create table private.trip_syncs (
    link_id uuid not null references private.trip_links on delete cascade,
    expense_id uuid not null references private.trip_expenses on delete cascade,
    budget_expense_id uuid not null references public.expense_entries(id) on delete cascade,
    applied_amount numeric(19,4) not null check (applied_amount >= 0),
    primary key (link_id, expense_id)
);
create table private.trip_events (
    id uuid primary key default gen_random_uuid(),
    trip_id uuid not null references private.trips on delete cascade,
    actor_id uuid references private.trip_members(id) on delete set null,
    action text not null,
    entity_id uuid,
    created_at timestamptz not null default now()
);
create index trip_events_trip on private.trip_events(trip_id, created_at);
create table private.trip_expense_versions (
    expense_id uuid not null references private.trip_expenses on delete cascade,
    version_id uuid primary key default gen_random_uuid(),
    snapshot jsonb not null,
    created_at timestamptz not null default now()
);

-- No direct table access, even if a future API exposes the private schema.
do $security$
declare t text;
begin
    foreach t in array array['trips','trip_members','trip_invitations','trip_expenses',
        'trip_shares','trip_settlements','trip_links','trip_syncs','trip_events','trip_expense_versions'] loop
        execute format('alter table private.%I enable row level security', t);
        execute format('revoke all on private.%I from public, anon, authenticated, service_role', t);
    end loop;
end;
$security$;

create function private.trip_actor(p_trip uuid)
returns uuid language sql stable security definer set search_path = pg_catalog
as $f$
    select m.id from private.trip_members m
    where m.trip_id = p_trip and m.user_id = (select auth.uid()) and m.removed_at is null
      and not private.account_deletion_pending() and private.mfa_assurance_satisfied()
$f$;
revoke all on function private.trip_actor(uuid) from public, anon, authenticated, service_role;

-- Called only from the checked operation, while the trip row is locked.
-- Each link records the member who explicitly authorized that budget.
create function private.sync_trip_expense(p_link uuid, p_expense uuid)
returns text language plpgsql security definer set search_path = pg_catalog
as $f$
declare
    l private.trip_links%rowtype;
    e private.trip_expenses%rowtype;
    original public.expense_entries%rowtype;
    period_id uuid;
    desired numeric(19,4);
    prior numeric(19,4);
    original_id uuid;
begin
    select * into l from private.trip_links where id = p_link and active;
    if not found then return 'PENDING'; end if;
    select * into e from private.trip_expenses where id = p_expense and trip_id = l.trip_id;
    if not found then raise exception using errcode = '22023', message = 'Invalid trip expense'; end if;
    if not exists (
        select 1 from public.budget_members bm
        join private.trip_members tm on tm.user_id = bm.user_id and tm.trip_id = l.trip_id
        join public.budgets b on b.id = bm.budget_id
        join private.trips t on t.id = l.trip_id and t.currency = b.currency_code
        join public.budget_categories c on c.budget_id = b.id and c.id = l.category_id and c.archived_at is null
        join public.expense_labels el on el.budget_id = b.id and el.category_id = c.id
             and el.id = l.label_id and not el.is_system
        where bm.id = l.authorized_member_id and bm.budget_id = l.budget_id
          and bm.removed_at is null and bm.role in ('OWNER','CONTRIBUTOR')
          and tm.removed_at is null and b.archived_at is null
          and not exists (select 1 from private.account_deletion_requests d where d.user_id = bm.user_id)
          and ((b.budget_type = 'SHARED' and l.trip_member_id is null)
            or (b.budget_type = 'PERSONAL' and l.trip_member_id = tm.id))
    ) then return 'PENDING'; end if;
    if l.trip_member_id is null then desired := e.amount;
    else
        select coalesce((select s.amount from private.trip_shares s
            where s.expense_id = e.id and s.member_id = l.trip_member_id), 0) into desired;
    end if;
    select s.budget_expense_id, s.applied_amount into original_id, prior
      from private.trip_syncs s where s.link_id = l.id and s.expense_id = e.id;
    if found then
        if desired <> prior then
            select * into original from public.expense_entries where id = original_id and budget_id = l.budget_id;
            if not found then return 'PENDING'; end if;
            insert into public.budget_adjustments
                (budget_id, period_id, category_id, corrected_expense_entry_id,
                 recorded_by_member_id, amount_delta, reason, occurred_on)
            values (l.budget_id, original.period_id, original.category_id, original.id,
                l.authorized_member_id, prior - desired, 'Correção de despesa de viagem', original.spent_on);
            update private.trip_syncs set applied_amount = desired where link_id = l.id and expense_id = e.id;
        end if;
        return 'SYNCED';
    end if;
    if desired = 0 then return 'SYNCED'; end if;
    select p.id into period_id from public.budget_periods p
      where p.budget_id = l.budget_id and e.spent_on between p.starts_on and p.ends_on;
    if not found then return 'PENDING'; end if;
    insert into public.expense_entries
        (budget_id, period_id, category_id, label_id, recorded_by_member_id, amount, spent_on, description)
    values (l.budget_id, period_id, l.category_id, l.label_id, l.authorized_member_id,
        desired, e.spent_on, 'Despesa de viagem: ' || e.description)
    returning id into original_id;
    insert into private.trip_syncs(link_id, expense_id, budget_expense_id, applied_amount)
    values (l.id, e.id, original_id, desired);
    return 'SYNCED';
end;
$f$;
revoke all on function private.sync_trip_expense(uuid,uuid) from public, anon, authenticated, service_role;

create function private.trip_operation(p_action text, p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $f$
#variable_conflict use_variable
declare
    actor uuid := auth.uid();
    trip_id uuid;
    member_id uuid;
    actor_role text;
    entity uuid;
    target uuid;
    payer uuid;
    item jsonb;
    total numeric := 0;
    amount numeric;
    token text;
    invite private.trip_invitations%rowtype;
    trip private.trips%rowtype;
    expense private.trip_expenses%rowtype;
    link private.trip_links%rowtype;
    budget uuid;
    budget_member uuid;
    budget_type text;
    category uuid;
    label uuid;
    status text;
    result jsonb;
begin
    if actor is null or private.account_deletion_pending() or not private.mfa_assurance_satisfied()
       or not exists (select 1 from public.profiles where user_id = actor) then
        raise exception using errcode = '42501', message = 'Authentication required';
    end if;
    if p is null or jsonb_typeof(p) <> 'object' then
        raise exception using errcode = '22023', message = 'Invalid request';
    end if;
    if p_action not in ('list','get') then
        perform private.consume_authenticated_write_limit(txid_current(), clock_timestamp());
    end if;
    if p_action = 'list' then
        return coalesce((select jsonb_agg(jsonb_build_object(
            'id', t.id, 'name', t.name, 'currency', t.currency, 'role', m.role,
            'total', coalesce((select sum(e.amount) from private.trip_expenses e where e.trip_id=t.id),0),
            'memberCount', (select count(*) from private.trip_members x where x.trip_id=t.id and x.removed_at is null)
        ) order by t.created_at desc)
        from private.trip_members m join private.trips t on t.id=m.trip_id
        where m.user_id=actor and m.removed_at is null), '[]'::jsonb);
    end if;
    if p_action = 'create' then
        if coalesce(length(btrim(p->>'name')),0) not between 1 and 120
           or coalesce(p->>'currency','') !~ '^[A-Z]{3}$' then
            raise exception using errcode = '22023', message = 'Invalid trip';
        end if;
        insert into private.trips(name,currency) values (btrim(p->>'name'),p->>'currency') returning id into trip_id;
        insert into private.trip_members(trip_id,user_id,role) values(trip_id,actor,'OWNER') returning id into member_id;
        insert into private.trip_events(trip_id,actor_id,action,entity_id) values(trip_id,member_id,'CREATED',trip_id);
        return jsonb_build_object('id',trip_id);
    end if;
    if p_action = 'accept' then
        token := p->>'token';
        if coalesce(token,'') !~ '^[0-9a-f]{64}$' then
            raise exception using errcode = '22023', message = 'Invalid invitation';
        end if;
        select * into invite from private.trip_invitations
          where token_hash = sha256(convert_to(token,'UTF8')) for update;
        if not found or invite.consumed_at is not null or invite.expires_at <= now() then
            raise exception using errcode = '22023', message = 'Invalid invitation';
        end if;
        trip_id := invite.trip_id;
        perform 1 from private.trips where id=trip_id for update;
        if private.trip_actor(trip_id) is not null then
            raise exception using errcode = '22023', message = 'Already a member';
        end if;
        insert into private.trip_members(trip_id,user_id,role) values(trip_id,actor,'MEMBER') returning id into member_id;
        update private.trip_invitations set consumed_at=now() where id=invite.id;
        insert into private.trip_events(trip_id,actor_id,action,entity_id) values(trip_id,member_id,'JOINED',member_id);
        return jsonb_build_object('id',trip_id);
    end if;
    trip_id := (p->>'tripId')::uuid;
    member_id := private.trip_actor(trip_id);
    if member_id is null then raise exception using errcode = '42501', message = 'Trip access denied'; end if;
    select role into actor_role from private.trip_members where id=member_id;
    if p_action = 'get' then
        select jsonb_build_object(
            'id',t.id,'name',t.name,'currency',t.currency,'role',actor_role,'myMemberId',member_id,'syncMode',t.sync_mode,
            'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',coalesce(pr.full_name,'Former member'),
                'role',m.role,'active',m.removed_at is null) order by m.role,m.id)
                from private.trip_members m left join public.profiles pr on pr.user_id=m.user_id where m.trip_id=t.id),'[]'::jsonb),
            'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'authorId',e.author_id,'paidBy',e.paid_by,
                'date',e.spent_on,'category',e.category,'description',e.description,'amount',e.amount,
                'shares',coalesce((select jsonb_agg(jsonb_build_object('memberId',s.member_id,'amount',s.amount))
                    from private.trip_shares s where s.expense_id=e.id),'[]'::jsonb))
                order by e.spent_on desc,e.created_at desc,e.id desc)
                from (select x.* from private.trip_expenses x where x.trip_id=t.id
                      order by x.spent_on desc,x.created_at desc,x.id desc
                      limit 50 offset greatest(coalesce((p->>'offset')::integer,0),0)) e),'[]'::jsonb),
            'hasMore', (select count(*) > greatest(coalesce((p->>'offset')::integer,0),0)+50
                        from private.trip_expenses e where e.trip_id=t.id),
            'statistics',jsonb_build_object(
                'total',coalesce((select sum(e.amount) from private.trip_expenses e where e.trip_id=t.id),0),
                'categories',coalesce((select jsonb_agg(jsonb_build_object('name',q.category,'amount',q.amount)
                    order by q.amount desc,q.category) from (
                        select lower(btrim(e.category)) category,sum(e.amount) amount
                        from private.trip_expenses e where e.trip_id=t.id group by lower(btrim(e.category))
                    ) q),'[]'::jsonb),
                'days',coalesce((select jsonb_agg(jsonb_build_object('date',q.spent_date,'amount',q.amount) order by q.spent_date)
                    from (select e.spent_on as spent_date,sum(e.amount) amount from private.trip_expenses e
                          where e.trip_id=t.id group by e.spent_on) q),'[]'::jsonb),
                'participants',coalesce((select jsonb_agg(jsonb_build_object('memberId',m.id,
                    'paid',coalesce((select sum(e.amount) from private.trip_expenses e
                        where e.trip_id=t.id and e.paid_by=m.id),0),
                    'share',coalesce((select sum(s.amount) from private.trip_shares s
                        where s.trip_id=t.id and s.member_id=m.id),0),
                    'balance',private.trip_balance(t.id,m.id)) order by m.id)
                    from private.trip_members m where m.trip_id=t.id),'[]'::jsonb)
            ),
            'settlements',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'from',s.from_member,'to',s.to_member,
                'amount',s.amount) order by s.created_at desc) from private.trip_settlements s where s.trip_id=t.id),'[]'::jsonb),
            'links',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'budgetId',l.budget_id,
                'categoryId',l.category_id,'labelId',l.label_id,'active',l.active,
                'pending',(select count(*) from private.trip_expenses e where e.trip_id=t.id
                   and not exists(select 1 from private.trip_syncs s where s.link_id=l.id and s.expense_id=e.id))))
                from private.trip_links l join public.budget_members bm on bm.id=l.authorized_member_id
                where l.trip_id=t.id and bm.user_id=actor and bm.removed_at is null),'[]'::jsonb)
        ) into result from private.trips t where t.id=trip_id;
        return result;
    end if;
    -- Serialize all writes and synchronization for this trip.
    select * into trip from private.trips where id=trip_id for update;
    member_id := private.trip_actor(trip_id);
    if not found or member_id is null then
        raise exception using errcode = '42501', message = 'Trip access denied';
    end if;
    select m.role into actor_role from private.trip_members m where m.id=member_id;
    if p_action = 'invite' then
        if actor_role <> 'OWNER' then raise exception using errcode='42501', message='Owner required'; end if;
        if (select count(*) from private.trip_invitations i where i.trip_id=trip_id and i.created_at > now()-interval '1 hour') >= 10 then
            raise exception using errcode='22023', message='Invitation limit reached';
        end if;
        token := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
        insert into private.trip_invitations(trip_id,token_hash,expires_at)
        values(trip_id,sha256(convert_to(token,'UTF8')),now()+interval '7 days') returning id into entity;
        result := jsonb_build_object('token',token);
    elsif p_action = 'saveExpense' then
        entity := (p->>'expenseId')::uuid;
        payer := (p->>'paidBy')::uuid;
        amount := (p->>'amount')::numeric;
        if amount is null or amount <= 0 or amount <> trunc(amount,4) or amount >= 1000000000000000
           or coalesce(length(btrim(p->>'category')),0) not between 1 and 80
           or coalesce(length(btrim(p->>'description')),0) not between 1 and 120
           or p->>'date' is null or jsonb_typeof(p->'shares') is distinct from 'array'
           or jsonb_array_length(p->'shares') not between 1 and 100 then
            raise exception using errcode='22023', message='Invalid expense';
        end if;
        if not exists(select 1 from private.trip_members m where m.trip_id=trip_id and m.id=payer and m.removed_at is null) then
            raise exception using errcode='22023', message='Invalid payer';
        end if;
        for item in select value from jsonb_array_elements(p->'shares') loop
            target := (item->>'memberId')::uuid;
            if not exists(select 1 from private.trip_members m where m.trip_id=trip_id and m.id=target and m.removed_at is null)
               or item->>'amount' is null or (item->>'amount')::numeric < 0
               or (item->>'amount')::numeric <> trunc((item->>'amount')::numeric,4) then
                raise exception using errcode='22023', message='Invalid share';
            end if;
            total := total + (item->>'amount')::numeric;
        end loop;
        if total <> amount or (select count(distinct value->>'memberId') from jsonb_array_elements(p->'shares')) <> jsonb_array_length(p->'shares') then
            raise exception using errcode='22023', message='Shares must equal the expense';
        end if;
        if entity is null then
            insert into private.trip_expenses(trip_id,author_id,paid_by,spent_on,category,description,amount)
            values(trip_id,member_id,payer,(p->>'date')::date,btrim(p->>'category'),btrim(p->>'description'),amount)
            returning id into entity;
        else
            select * into expense from private.trip_expenses e where e.id=entity and e.trip_id=trip_id;
            if not found or (expense.author_id <> member_id and actor_role <> 'OWNER') then
                raise exception using errcode='42501', message='Expense edit denied';
            end if;
            if expense.spent_on <> (p->>'date')::date and exists(select 1 from private.trip_syncs s where s.expense_id=entity) then
                raise exception using errcode='22023', message='Synced expense date cannot change';
            end if;
            insert into private.trip_expense_versions(expense_id,snapshot) values(entity,
                jsonb_build_object('expense',to_jsonb(expense),'shares',
                    coalesce((select jsonb_agg(to_jsonb(s)) from private.trip_shares s where s.expense_id=entity),'[]'::jsonb)));
            update private.trip_expenses e set paid_by=payer,spent_on=(p->>'date')::date,
                category=btrim(p->>'category'),description=btrim(p->>'description'),amount=amount
                where e.id=entity;
            delete from private.trip_shares s where s.expense_id=entity;
        end if;
        for item in select value from jsonb_array_elements(p->'shares') loop
            insert into private.trip_shares(trip_id,expense_id,member_id,amount)
            values(trip_id,entity,(item->>'memberId')::uuid,(item->>'amount')::numeric);
        end loop;
        for link in select * from private.trip_links l where l.trip_id=trip_id and l.active loop
            perform private.sync_trip_expense(link.id,entity);
        end loop;
        result := jsonb_build_object('id',entity);
    elsif p_action = 'link' then
        budget := (p->>'budgetId')::uuid;
        category := (p->>'categoryId')::uuid;
        label := (p->>'labelId')::uuid;
        select bm.id,b.budget_type into budget_member,budget_type from public.budget_members bm
          join public.budgets b on b.id=bm.budget_id
          where bm.budget_id=budget and bm.user_id=actor and bm.removed_at is null
            and bm.role in ('OWNER','CONTRIBUTOR') and b.archived_at is null and b.currency_code=trip.currency;
        if not found or not exists(select 1 from public.expense_labels l join public.budget_categories c
            on c.budget_id=l.budget_id and c.id=l.category_id where l.budget_id=budget and l.category_id=category
            and l.id=label and not l.is_system and c.archived_at is null) then
            raise exception using errcode='42501', message='Budget link denied';
        end if;
        if trip.sync_mode is not null and trip.sync_mode <> budget_type then
            raise exception using errcode='22023', message='Trip already uses another budget mode';
        end if;
        insert into private.trip_links(trip_id,budget_id,trip_member_id,authorized_member_id,category_id,label_id)
        values(trip_id,budget,case when budget_type='PERSONAL' then member_id else null end,budget_member,category,label)
        returning id into entity;
        update private.trips set sync_mode=budget_type where id=trip_id;
        for item in select to_jsonb(e.id) from private.trip_expenses e where e.trip_id=trip_id loop
            perform private.sync_trip_expense(entity,(item #>> '{}')::uuid);
        end loop;
        result := jsonb_build_object('id',entity);
    elsif p_action = 'sync' or p_action = 'unlink' then
        entity := (p->>'linkId')::uuid;
        select l.* into link from private.trip_links l join public.budget_members bm on bm.id=l.authorized_member_id
        where l.id=entity and l.trip_id=trip_id and bm.user_id=actor and bm.removed_at is null
          and bm.role in ('OWNER','CONTRIBUTOR');
        if not found then raise exception using errcode='42501', message='Link access denied'; end if;
        if p_action='unlink' then
            update private.trip_links set active=false where id=entity;
        else
            update private.trip_links set active=true where id=entity;
            for item in select to_jsonb(e.id) from private.trip_expenses e where e.trip_id=trip_id loop
                perform private.sync_trip_expense(entity,(item #>> '{}')::uuid);
            end loop;
        end if;
        result := jsonb_build_object('id',entity);
    elsif p_action = 'settle' then
        payer := (p->>'from')::uuid;
        target := (p->>'to')::uuid;
        amount := (p->>'amount')::numeric;
        if payer is null or target is null or payer=target or amount is null or amount <= 0
           or amount <> trunc(amount,4) or amount >= 1000000000000000
           or not exists(select 1 from private.trip_members m where m.trip_id=trip_id and m.id=payer)
           or not exists(select 1 from private.trip_members m where m.trip_id=trip_id and m.id=target)
           or (actor_role <> 'OWNER' and member_id not in (payer,target)) then
            raise exception using errcode='22023', message='Invalid settlement';
        end if;
        -- A recorded settlement cannot exceed the current debt or credit.
        if amount > -private.trip_balance(trip_id,payer) or amount > private.trip_balance(trip_id,target) then
            raise exception using errcode='22023', message='Settlement exceeds balance';
        end if;
        insert into private.trip_settlements(trip_id,from_member,to_member,amount)
        values(trip_id,payer,target,amount) returning id into entity;
        result := jsonb_build_object('id',entity);
    elsif p_action = 'transfer' or p_action = 'removeMember' then
        target := (p->>'memberId')::uuid;
        if actor_role <> 'OWNER' or target=member_id or not exists(select 1 from private.trip_members m
            where m.trip_id=trip_id and m.id=target and m.removed_at is null and m.user_id is not null) then
            raise exception using errcode='42501', message='Member management denied';
        end if;
        if p_action='transfer' then
            update private.trip_members set role='MEMBER' where id=member_id;
            update private.trip_members set role='OWNER' where id=target;
        else
            update private.trip_members set removed_at=now() where id=target;
            update private.trip_links set active=false where trip_member_id=target;
        end if;
        entity := target;
        result := jsonb_build_object('id',entity);
    else
        raise exception using errcode='22023', message='Unknown trip operation';
    end if;
    insert into private.trip_events(trip_id,actor_id,action,entity_id) values(trip_id,member_id,p_action,entity);
    return coalesce(result,'{}'::jsonb);
end;
$f$;

create function private.trip_balance(p_trip uuid, p_member uuid)
returns numeric language sql stable security definer set search_path = pg_catalog
as $f$
    select coalesce((select sum(e.amount) from private.trip_expenses e
                       where e.trip_id=p_trip and e.paid_by=p_member),0)
         - coalesce((select sum(s.amount) from private.trip_shares s
                       where s.trip_id=p_trip and s.member_id=p_member),0)
         + coalesce((select sum(s.amount) from private.trip_settlements s
                       where s.trip_id=p_trip and s.from_member=p_member),0)
         - coalesce((select sum(s.amount) from private.trip_settlements s
                       where s.trip_id=p_trip and s.to_member=p_member),0)
$f$;
revoke all on function private.trip_balance(uuid,uuid) from public, anon, authenticated, service_role;

-- A shared trip owner must transfer ownership before deleting their account.
-- Personal trips are deleted; shared history retains an anonymized member.
create function private.cleanup_trip_profile()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $f$
declare m record;
begin
    for m in select tm.* from private.trip_members tm where tm.user_id=old.user_id and tm.removed_at is null
             order by tm.trip_id loop
        perform 1 from private.trips where id=m.trip_id for update;
        if m.role='OWNER' then
            if exists(select 1 from private.trip_members x where x.trip_id=m.trip_id
                       and x.id<>m.id and x.removed_at is null and x.user_id is not null) then
                raise exception using errcode='23514', message='Transfer shared trip ownership before deleting the account';
            end if;
            delete from private.trips where id=m.trip_id;
        else
            update private.trip_members set removed_at=now() where id=m.id;
            update private.trip_links set active=false where trip_member_id=m.id
                or authorized_member_id in (select id from public.budget_members where user_id=old.user_id);
        end if;
    end loop;
    return old;
end;
$f$;
revoke all on function private.cleanup_trip_profile() from public, anon, authenticated, service_role;
create trigger profiles_cleanup_trips before delete on public.profiles
    for each row execute function private.cleanup_trip_profile();

revoke all on function private.trip_operation(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function private.trip_operation(text,jsonb) to authenticated;

-- The public entry point only delegates; the private function enforces identity,
-- membership, MFA and the per-operation authorization checks.
create function public.trip_operation(p_action text, p jsonb)
returns jsonb language sql security invoker set search_path = pg_catalog
as $f$ select private.trip_operation(p_action,p) $f$;
revoke all on function public.trip_operation(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.trip_operation(text,jsonb) to authenticated;
