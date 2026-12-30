begin;
select no_plan();

insert into auth.users(id,aud,role,email,raw_user_meta_data)
select ('b1000000-0000-0000-0000-00000000000'||n)::uuid,'authenticated','authenticated','bank'||n||'@example.invalid',
       jsonb_build_object('full_name',(array['Rui Costa','Inês Lopes','Tiago Reis'])[n]) from generate_series(1,3) n;
insert into public.profiles(user_id,full_name) select id, raw_user_meta_data->>'full_name' from auth.users
 where id::text like 'b1%' on conflict (user_id) do nothing;
insert into public.budgets(id,name,budget_type,currency_code,owner_member_id) values
 ('b2000000-0000-0000-0000-000000000001','Mine','PERSONAL','EUR','b3000000-0000-0000-0000-000000000001'),
 ('b2000000-0000-0000-0000-000000000002','Flat','SHARED','EUR','b3000000-0000-0000-0000-000000000002');
insert into public.budget_members(id,budget_id,user_id,role) values
 ('b3000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000001','b1000000-0000-0000-0000-000000000001','OWNER'),
 ('b3000000-0000-0000-0000-000000000002','b2000000-0000-0000-0000-000000000002','b1000000-0000-0000-0000-000000000001','OWNER'),
 ('b3000000-0000-0000-0000-000000000003','b2000000-0000-0000-0000-000000000002','b1000000-0000-0000-0000-000000000002','CONTRIBUTOR');
insert into public.budget_periods(id,budget_id,starts_on,ends_on)
select ('b4000000-0000-0000-0000-00000000000'||n)::uuid,('b2000000-0000-0000-0000-00000000000'||n)::uuid,current_date-20,current_date+20
  from generate_series(1,2) n;
insert into public.budget_categories(id,budget_id,name,created_by_member_id)
select ('b5000000-0000-0000-0000-00000000000'||n)::uuid,('b2000000-0000-0000-0000-00000000000'||n)::uuid,'Food',
       ('b3000000-0000-0000-0000-00000000000'||n)::uuid from generate_series(1,2) n;
insert into public.expense_labels(id,budget_id,category_id,created_by_member_id,name)
select ('b6000000-0000-0000-0000-00000000000'||n)::uuid,('b2000000-0000-0000-0000-00000000000'||n)::uuid,
       ('b5000000-0000-0000-0000-00000000000'||n)::uuid,('b3000000-0000-0000-0000-00000000000'||n)::uuid,'Groceries'
  from generate_series(1,2) n;
insert into public.budget_allocation_sets(id,budget_id,version,status,created_by_member_id)
 values ('b7000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000001',1,'DRAFT','b3000000-0000-0000-0000-000000000001');
insert into public.budget_allocation_items(budget_id,allocation_set_id,category_id,percentage_basis_points)
 values ('b2000000-0000-0000-0000-000000000001','b7000000-0000-0000-0000-000000000001','b5000000-0000-0000-0000-000000000001',10000);
update public.budget_allocation_sets set status='ACTIVE' where id='b7000000-0000-0000-0000-000000000001';

-- Test helpers: "act_as(2)" signs in as person 2; "arrive" is a transaction the bank reports.
create function pg_temp.act_as(n integer) returns void language sql as
 $$select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-00000000000'||n,true)$$;
create function pg_temp.account(p_key text) returns uuid language sql security definer as
 $$select id from private.bank_accounts where account_key=p_key$$;
create function pg_temp.arrive(p_text text, p_amount numeric, p_direction text default 'OUT', p_extra jsonb default '{}',
  p_account text default 'key-of-current-account') returns uuid language plpgsql security definer as $$
begin
 perform public.save_bank_transactions(pg_temp.account(p_account), jsonb_build_array(jsonb_build_object(
  'entry_key',p_text||p_amount||p_direction,'direction',p_direction,'amount',p_amount,'currency_code','EUR',
  'occurred_on',(now() at time zone 'Europe/Lisbon')::date,'counterparty',p_text)||p_extra));
 return (select id from private.bank_transactions where counterparty=p_text and amount=p_amount and direction=p_direction
  order by created_at desc limit 1);
end$$;
create function pg_temp.suggested(p_id uuid) returns jsonb language sql as
 $$select x->'suggestion' from jsonb_array_elements(public.get_bank_overview()->'transactions') x where x->>'id'=p_id::text$$;
create function pg_temp.waiting() returns integer language sql as
 $$select jsonb_array_length(public.get_bank_overview()->'transactions')$$;
create function pg_temp.today() returns date language sql as $$select (now() at time zone 'Europe/Lisbon')::date$$;

select ok(not has_table_privilege(r,'private.'||t,'select'),t||' is private from '||r)
  from unnest(array['bank_access','bank_authorizations','bank_connections','bank_accounts','bank_transactions',
   'bank_rules','bank_notice_preferences','bank_sync_runs','bank_settings']) t,
   unnest(array['authenticated','service_role']) r;
select ok(not has_function_privilege('anon',p.oid,'execute'),'Anonymous users cannot call '||p.proname)
  from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like '%bank%';
select ok(not has_function_privilege('authenticated','public.'||f,'execute'),'People cannot call '||f)
  from unnest(array['save_bank_connection(uuid,text,timestamptz,jsonb)','begin_bank_sync(uuid)',
   'save_bank_transactions(uuid,jsonb)','finish_bank_sync(uuid,text)','claim_bank_sync_run(text)']) f;

insert into private.bank_access(user_id) values ('b1000000-0000-0000-0000-000000000001'),('b1000000-0000-0000-0000-000000000002');

-- Connecting
set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
select pg_temp.act_as(3);
select is(public.get_bank_overview()->>'has_access','false','Without access the feature is off');
select throws_ok($$select public.begin_bank_authorization('Caixa','PT')$$,'42501',null,'Without access nobody connects a bank');
select pg_temp.act_as(1);
select set_config('test.state',public.begin_bank_authorization('Caixa','PT'),true);
select pg_temp.act_as(2);
select throws_ok($$select public.claim_bank_authorization(current_setting('test.state'))$$,'P0002',null,
 'Another person cannot finish the connection');
select pg_temp.act_as(1);
select set_config('test.auth',public.claim_bank_authorization(current_setting('test.state'))::text,true);
select throws_ok($$select public.claim_bank_authorization(current_setting('test.state'))$$,'P0002',null,'A state works once');
reset role; set local role service_role;
select set_config('test.connection',public.save_bank_connection(current_setting('test.auth')::uuid,'session-1',now()+interval '180 days',
 '[{"account_key":"key-of-current-account","uid":"u1","name":"Conta à ordem","last_four":"4821","currency_code":"EUR"},
   {"account_key":"key-of-savings-account","uid":"u2","name":"Poupança","last_four":"9054","currency_code":"EUR"},
   {"account_key":"key-of-shared-account","uid":"u3","name":"Conta conjunta","last_four":"7730","currency_code":"EUR"}]')->>'connection_id',true);
select is(public.begin_bank_sync(null),'[]'::jsonb,'Nothing is fetched before the accounts are chosen');
reset role; set local role authenticated;
select pg_temp.act_as(2);
select is(public.get_bank_overview()->'connections','[]'::jsonb,'Others do not see the connection');
select throws_ok($$select public.save_bank_accounts(current_setting('test.connection')::uuid,'[]',false)$$,'P0002',null,
 'Others cannot change it');
select pg_temp.act_as(1);
select throws_ok($$select public.save_bank_accounts(current_setting('test.connection')::uuid,
 jsonb_build_array(jsonb_build_object('id',pg_temp.account('key-of-current-account'),'enabled',true,
 'budget_id','b2000000-0000-0000-0000-000000000009')),false)$$,'22023',null,'The usual budget must be one of the person''s');
select lives_ok($$select public.save_bank_accounts(current_setting('test.connection')::uuid,jsonb_build_array(
 jsonb_build_object('id',pg_temp.account('key-of-current-account'),'enabled',true,'budget_id','b2000000-0000-0000-0000-000000000001'),
 jsonb_build_object('id',pg_temp.account('key-of-shared-account'),'enabled',true,'budget_id','b2000000-0000-0000-0000-000000000002','paid_by_me',true),
 jsonb_build_object('id',pg_temp.account('key-of-savings-account'),'enabled',false)),false)$$,'Accounts are chosen');

-- Fetching
reset role; set local role service_role;
select is(jsonb_array_length(public.begin_bank_sync(null)#>'{0,accounts}'),2,'Only the chosen accounts are fetched');
select is(public.begin_bank_sync(null),'[]'::jsonb,'Two updates at once do not repeat the work');
select is(public.save_bank_transactions(pg_temp.account('key-of-savings-account'),'[{}]'),0,'An account that is off receives nothing');
select is(public.save_bank_transactions(pg_temp.account('key-of-current-account'),jsonb_build_array(jsonb_build_object(
 'entry_key','old','direction','OUT','amount',5,'currency_code','EUR','occurred_on',pg_temp.today()-1,'counterparty','Before'))),0,
 'It starts today');
select lives_ok($$select public.finish_bank_sync(current_setting('test.connection')::uuid,'RATE_LIMITED')$$,'The bank can ask to wait');
reset role;
update private.bank_connections set last_attempt_at=null;
select is(public.begin_bank_sync(null),'[]'::jsonb,'Then it waits');
select public.finish_bank_sync(current_setting('test.connection')::uuid,'OK');
select isnt(public.begin_bank_sync(null),'[]'::jsonb,'And then fetches again');

-- A new shop, and what it teaches
select set_config('test.shop',pg_temp.arrive('Continente Bom Dia 0123',23.40)::text,true);
select is(pg_temp.arrive('Continente Bom Dia 0123',23.40)::text,current_setting('test.shop'),'The same transaction arrives once');
set local role authenticated;
select is(pg_temp.suggested(current_setting('test.shop')::uuid)-'options',
 '{"kind":"EXPENSE","ready":false,"budget_id":"b2000000-0000-0000-0000-000000000001","budget_name":"Mine","is_shared":false,"paid_by_member_id":null}'::jsonb,
 'A new shop needs a category');
select is(pg_temp.suggested(current_setting('test.shop')::uuid)#>>'{options,0,label_id}','b6000000-0000-0000-0000-000000000001',
 'A category with one type needs no second question');
select is((select count(*) from public.expense_entries),0::bigint,'Nothing counts before it is confirmed');
select is(public.confirm_bank_transactions(array[current_setting('test.shop')::uuid]),0,'What is not sure is not confirmed in bulk');
select pg_temp.act_as(2);
select is(pg_temp.waiting(),0,'Others do not see the list');
select throws_ok($$select public.resolve_bank_transaction(current_setting('test.shop')::uuid,'IGNORE','{}')$$,'P0002',null,
 'Others cannot answer');
select pg_temp.act_as(1);
select throws_ok($$select public.resolve_bank_transaction(current_setting('test.shop')::uuid,'INCOME','{"budget_id":"b2000000-0000-0000-0000-000000000001"}')$$,
 '22023',null,'Money that left is not income');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.shop')::uuid,'EXPENSE',
 '{"budget_id":"b2000000-0000-0000-0000-000000000001","category_id":"b5000000-0000-0000-0000-000000000001",
   "label_id":"b6000000-0000-0000-0000-000000000001","remember":true}')$$,'It is confirmed as an expense');
select results_eq($$select amount,spent_on,description from public.expense_entries$$,
 $$values (23.4000::numeric,pg_temp.today(),'Continente Bom Dia 0123')$$,'The expense has the bank''s details');
select throws_ok($$select public.resolve_bank_transaction(current_setting('test.shop')::uuid,'IGNORE','{}')$$,'P0002',null,'It is answered once');
select set_config('test.again',pg_temp.arrive('CONTINENTE BOM DIA 9',11)::text,true);
select is(pg_temp.suggested(current_setting('test.again')::uuid)->>'ready','true','The same shop is ready the next time');
select is(public.confirm_bank_transactions(array[current_setting('test.again')::uuid,gen_random_uuid()]),1,'And is confirmed in bulk');

-- Already counted
select public.record_expense('b2000000-0000-0000-0000-000000000001','b4000000-0000-0000-0000-000000000001',
 'b5000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-000000000001',12.75,pg_temp.today()-1,'Farmácia');
select set_config('test.dup',pg_temp.arrive('Farmacia Central',12.75)::text,true);
select is(pg_temp.suggested(current_setting('test.dup')::uuid)->>'kind','DUPLICATE','An expense added by hand is recognised');
select is(pg_temp.suggested(current_setting('test.dup')::uuid)->>'match_title','Farmácia','And named');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.dup')::uuid,'LINK',pg_temp.suggested(current_setting('test.dup')::uuid))$$,'It is the same');
select is((select count(*) from public.expense_entries where amount=12.75),1::bigint,'It counts once');
select set_config('test.dup2',pg_temp.arrive('Farmacia Nova',12.75)::text,true);
select is(pg_temp.suggested(current_setting('test.dup2')::uuid)->>'kind','EXPENSE','A linked expense is not offered again');
select public.record_expense('b2000000-0000-0000-0000-000000000001','b4000000-0000-0000-0000-000000000001',
 'b5000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-000000000001',12.75,pg_temp.today(),'Livro');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.dup2')::uuid,'NOT_THE_SAME','{}')$$,'It is another one');
select is(pg_temp.suggested(current_setting('test.dup2')::uuid)->>'kind','EXPENSE','The question is not repeated');

-- A joint account: the other member was faster
select pg_temp.act_as(2);
select public.record_expense('b2000000-0000-0000-0000-000000000002','b4000000-0000-0000-0000-000000000002',
 'b5000000-0000-0000-0000-000000000002','b6000000-0000-0000-0000-000000000002',16.20,pg_temp.today(),'Mercado');
select pg_temp.act_as(1);
select set_config('test.joint',pg_temp.arrive('Mercado do Bairro',16.20,'OUT','{}','key-of-shared-account')::text,true);
select is(pg_temp.suggested(current_setting('test.joint')::uuid)->>'kind','OTHER_MEMBER','Another member''s expense is recognised');
select is(pg_temp.suggested(current_setting('test.joint')::uuid)->>'member_name','Inês','And who added it');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.joint')::uuid,'IGNORE','{}')$$,'It is ignored');

-- A shared expense with the usual payer
select set_config('test.shared',pg_temp.arrive('Pingo Doce',10.01,'OUT','{}','key-of-shared-account')::text,true);
select is(pg_temp.suggested(current_setting('test.shared')::uuid)->>'paid_by_member_id','b3000000-0000-0000-0000-000000000002','The usual payer is suggested');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.shared')::uuid,'EXPENSE',
 '{"budget_id":"b2000000-0000-0000-0000-000000000002","category_id":"b5000000-0000-0000-0000-000000000002",
   "label_id":"b6000000-0000-0000-0000-000000000002","paid_by_member_id":"b3000000-0000-0000-0000-000000000002"}')$$,'A shared expense is split');
select is((select array_agg((s->>'amount')::numeric order by s->>'member_id') from jsonb_array_elements(
 public.list_expense_payments('b2000000-0000-0000-0000-000000000002',null)#>'{payments,0,shares}') s),array[5.01,5.00]::numeric[],'In equal parts, to the cent');

-- A member pays back
select set_config('test.back',pg_temp.arrive('MB WAY INES L',5,'IN')::text,true);
select is(pg_temp.suggested(current_setting('test.back')::uuid)->>'kind','SETTLEMENT','A member who owes is recognised by name');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.back')::uuid,'SETTLEMENT',pg_temp.suggested(current_setting('test.back')::uuid))$$,'It settles up');
select is((select sum(abs((m->>'balance')::numeric)) from jsonb_array_elements(
 public.get_budget_settlement('b2000000-0000-0000-0000-000000000002')->'members') m),0.0000,'Nothing is left to settle');

-- Debts
select public.save_debt(null,'OWED_TO_ME','Tiago','EUR',35,pg_temp.today(),null,null);
select set_config('test.debt',pg_temp.arrive('TRF MBWAY TIAGO REIS',15,'IN')::text,true);
select is((pg_temp.suggested(current_setting('test.debt')::uuid)->>'match_amount')::numeric,35.0000,'The person who owes is recognised');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.debt')::uuid,'DEBT',pg_temp.suggested(current_setting('test.debt')::uuid))$$,'It pays the debt');
select is(public.list_debts()#>>'{0,remaining}','20.0000','The rest is still owed');

-- Refunds
select set_config('test.buy',pg_temp.arrive('Worten Colombo',49.95)::text,true);
select public.resolve_bank_transaction(current_setting('test.buy')::uuid,'EXPENSE',
 '{"budget_id":"b2000000-0000-0000-0000-000000000001","category_id":"b5000000-0000-0000-0000-000000000001","label_id":"b6000000-0000-0000-0000-000000000001"}');
select set_config('test.refund',pg_temp.arrive('Worten Colombo',29.95,'IN')::text,true);
select is(pg_temp.suggested(current_setting('test.refund')::uuid)->>'kind','REFUND','Money back from the same shop is a refund');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.refund')::uuid,'REFUND',pg_temp.suggested(current_setting('test.refund')::uuid))$$,'It is taken off');
select set_config('test.refund2',pg_temp.arrive('Outra coisa',30,'IN')::text,true);
select throws_ok($$select public.resolve_bank_transaction(current_setting('test.refund2')::uuid,'REFUND',
 jsonb_build_object('expense_id',(select id from public.expense_entries where amount=49.95)))$$,'23514',null,'Not more than what is left');

-- Income
select is(pg_temp.suggested(current_setting('test.refund2')::uuid)->>'ready','false','New income needs an answer');
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.refund2')::uuid,'INCOME',
 '{"budget_id":"b2000000-0000-0000-0000-000000000001","remember":true}')$$,'It is income');
select set_config('test.pay',pg_temp.arrive('OUTRA COISA',1280,'IN')::text,true);
select is(public.confirm_bank_transactions(array[current_setting('test.pay')::uuid]),1,'Known income is ready');
select is((select sum(amount) from public.income_entries),1310.0000,'And counts');

-- Money that only moved, and cash
select is(pg_temp.suggested(pg_temp.arrive('Para Poupança',200,'OUT','{"counterparty_key":"key-of-savings-account"}'))->>'kind','OWN_TRANSFER','A transfer to an own account');
select is(pg_temp.suggested(pg_temp.arrive('Levantamento ATM',40,'OUT','{"is_cash":true}'))->>'kind','CASH','A withdrawal');

-- Recurring expenses, before and after SpendWise adds them
reset role;
insert into public.expense_schedules(id,budget_id,category_id,label_id,created_by_member_id,amount,description,frequency,start_date,next_occurrence_on)
 values ('b8000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000001','b5000000-0000-0000-0000-000000000001',
 'b6000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001',29.90,'Ginásio','MONTHLY',pg_temp.today()+1,pg_temp.today()+1);
set local role authenticated;
select set_config('test.gym',pg_temp.arrive('Fitness Hut',29.90)::text,true);
select is(pg_temp.suggested(current_setting('test.gym')::uuid)->>'kind','RECURRING','A recurring expense about to be added is recognised');
select is(public.confirm_bank_transactions(array[current_setting('test.gym')::uuid]),1,'It needs no answer');
select is((select count(*) from public.expense_entries where amount=29.90),0::bigint,'Confirming it adds nothing');

-- Trips
select set_config('test.trip',public.trip_operation('create','{"name":"Madrid","currency":"EUR"}')->>'id',true);
select set_config('test.dinner',pg_temp.arrive('Taberna',18.50)::text,true);
select lives_ok($$select public.resolve_bank_transaction(current_setting('test.dinner')::uuid,'TRIP',
 jsonb_build_object('trip_id',current_setting('test.trip'),'category','Food'))$$,'A trip can receive it');
select is(public.trip_operation('get',jsonb_build_object('tripId',current_setting('test.trip')))#>>'{expenses,0,description}','Taberna','With its details');
select pg_temp.act_as(2);
select throws_ok($$select public.resolve_bank_transaction(pg_temp.arrive('x',1),'TRIP','{}')$$,'P0002',null,'Not somebody else''s');
select pg_temp.act_as(1);

-- Notifications
reset role;
insert into private.bank_notice_preferences(user_id,seen_until) values ('b1000000-0000-0000-0000-000000000001',now());
set local role authenticated;
select lives_ok($$select public.save_bank_notices('NEVER',true)$$,'Notifications can be turned off');
select is(public.take_bank_notice(),'{}'::jsonb,'Then there are none');
select is(public.get_bank_overview()->'notices','{"frequency":"NEVER","hide_amounts":true}'::jsonb,'The choice is remembered');
select throws_ok($$select public.save_bank_notices('OFTEN',true)$$,'22023',null,'Only known choices');

-- The scheduled job
reset role;
select is(private.run_bank_schedule('2026-12-30 13:00+00'),false,'Without an address there is no scheduled update');
insert into private.bank_settings(sync_url) values ('https://api.example.invalid/sync');
select is(private.run_bank_schedule('2026-12-30 12:00+00'),false,'Nor outside the four hours');
select is(private.run_bank_schedule('2026-07-01 12:00+00'),true,'The hours follow Lisbon in summer');
insert into private.bank_sync_runs(token_hash) values (sha256('known'));
select is(public.claim_bank_sync_run('known'),true,'The API recognises the job');
select is(public.claim_bank_sync_run('known'),false,'Once');
select is(public.claim_bank_sync_run(null),false,'And nobody else');

-- Renewing keeps the account, disconnecting removes what the bank sent
set local role authenticated;
select set_config('test.auth',public.claim_bank_authorization(public.begin_bank_authorization('Caixa','PT'))::text,true);
reset role;
select is(public.save_bank_connection(current_setting('test.auth')::uuid,'session-2',now()+interval '180 days',
 '[{"account_key":"key-of-current-account","uid":"n1","name":"X","currency_code":"EUR"},
   {"account_key":"key-of-savings-account","uid":"n2","name":"X","currency_code":"EUR"},
   {"account_key":"key-of-shared-account","uid":"n3","name":"X","currency_code":"EUR"}]')->'old_sessions','["session-1"]'::jsonb,'Renewing replaces the old permission');
set local role authenticated;
select is(public.get_bank_overview()#>>'{connections,0,accounts,0,name}','Conta à ordem','And keeps the accounts');
select cmp_ok(jsonb_array_length(public.export_bank_data()->'transactions'),'>',10,'The export has the transactions');
select set_config('test.kept',(select count(*) from public.expense_entries)::text,true);
select is(public.list_bank_sessions(),'["session-2"]'::jsonb,'The permission to close is known');
select is(public.delete_bank_connection((public.get_bank_overview()#>>'{connections,0,id}')::uuid),'["session-2"]'::jsonb,'Disconnecting says which permission to close');
select is(pg_temp.waiting(),0,'The list is gone');
select is((select count(*)::text from public.expense_entries),current_setting('test.kept'),'What was confirmed stays');

-- Leaving
reset role;
delete from private.trip_expenses;
set local role authenticated;
select lives_ok($$select public.request_account_deletion('[{"budget_id":"b2000000-0000-0000-0000-000000000002","target_member_id":"b3000000-0000-0000-0000-000000000003"}]')$$,'An account can be deleted');
reset role;
select is((select count(*) from private.bank_rules)+(select count(*) from private.bank_notice_preferences),0::bigint,'Nothing about its banks stays');

select * from finish();
rollback;
