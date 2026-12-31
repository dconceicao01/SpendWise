begin;
select no_plan();

insert into auth.users(id,aud,role,email) values
 ('c1000000-0000-0000-0000-000000000001','authenticated','authenticated','reminder@example.invalid');
insert into private.bank_connections(id,user_id,bank_name,bank_country,session_id,valid_until) values
 ('c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001','Bank','PT','session','2027-06-01');
insert into private.bank_accounts(id,user_id,connection_id,account_key,provider_uid,name,currency_code,enabled) values
 ('c3000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001',
  'key-of-current-account','uid','Account','EUR',true);
insert into private.bank_notice_preferences(user_id,seen_until) values ('c1000000-0000-0000-0000-000000000001','2026-12-30 22:53+00');

create function pg_temp.arrive(p_key text, p_at timestamptz) returns void language sql as
 $$insert into private.bank_transactions(user_id,account_id,entry_key,direction,amount,currency_code,occurred_on,counterparty,created_at)
   values ('c1000000-0000-0000-0000-000000000001','c3000000-0000-0000-0000-000000000001',p_key,'OUT',10,'EUR',p_at::date,'Shop',p_at)$$;
create function pg_temp.notice(p_at timestamptz) returns jsonb language sql as
 $$select private.take_bank_notice('c1000000-0000-0000-0000-000000000001',p_at)$$;

select is(pg_temp.notice('2026-12-31 09:00+00'),'{}'::jsonb,'Nothing waits, so there is no reminder');
select pg_temp.arrive('a','2026-12-30 22:50+00');
select pg_temp.arrive('b','2026-12-30 22:51+00');
select is(pg_temp.notice('2026-12-31 07:59+00'),'{}'::jsonb,'Not at night');
select is(pg_temp.notice('2026-12-31 08:30+00'),'{"waiting":2}'::jsonb,'Seen but unanswered ones are reminded');
select is(pg_temp.notice('2026-12-31 20:00+00'),'{}'::jsonb,'Only once a day');
select pg_temp.arrive('c','2026-12-31 22:00+00');
select is(pg_temp.notice('2026-12-31 22:30+00')->'count','1'::jsonb,'New ones are still announced on the same day');
select is(pg_temp.notice('2027-01-01 08:30+00'),'{"waiting":3}'::jsonb,'The next day there is another reminder');
select pg_temp.arrive('d','2027-01-02 08:00+00');
select is(pg_temp.notice('2027-01-02 08:30+00')->'count','1'::jsonb,'New ones go first');
select is(pg_temp.notice('2027-01-02 12:00+00'),'{}'::jsonb,'And that day needs no reminder');

update private.bank_notice_preferences set frequency='DAILY';
select is(pg_temp.notice('2027-01-03 21:59+00'),'{}'::jsonb,'Once a day waits for the evening');
select is(pg_temp.notice('2027-01-03 22:10+00'),'{"waiting":4}'::jsonb,'And reminds then');
update private.bank_notice_preferences set frequency='NEVER';
select is(pg_temp.notice('2027-01-04 22:10+00'),'{}'::jsonb,'Never means never');
update private.bank_notice_preferences set frequency='EACH';
update private.bank_transactions set status='IGNORED',resolved_at=now();
select is(pg_temp.notice('2027-01-05 09:00+00'),'{}'::jsonb,'Answered ones are not reminded');

select ok(not has_function_privilege(r,'private.take_bank_notice(uuid,timestamptz)','execute'),r||' cannot ask for someone else')
  from unnest(array['anon','authenticated','service_role']) r;
select set_config('request.jwt.claim.sub','c1000000-0000-0000-0000-000000000001',true);
set local role authenticated;
select is(public.take_bank_notice(),'{}'::jsonb,'The signed-in person can ask');
select * from finish();
rollback;
