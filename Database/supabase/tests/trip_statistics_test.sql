begin;
select no_plan();

insert into auth.users(id,aud,role,email) values
 ('b1000000-0000-0000-0000-000000000001','authenticated','authenticated','stats-owner@example.invalid'),
 ('b1000000-0000-0000-0000-000000000002','authenticated','authenticated','stats-member@example.invalid'),
 ('b1000000-0000-0000-0000-000000000003','authenticated','authenticated','stats-outsider@example.invalid');
insert into public.profiles(user_id,full_name) values
 ('b1000000-0000-0000-0000-000000000001','Owner'),
 ('b1000000-0000-0000-0000-000000000002','Member'),
 ('b1000000-0000-0000-0000-000000000003','Outsider')
 on conflict(user_id) do nothing;
insert into private.trips(id,name,currency) values
 ('b2000000-0000-0000-0000-000000000001','Lisbon','EUR'),
 ('b2000000-0000-0000-0000-000000000002','Porto','EUR'),
 ('b2000000-0000-0000-0000-000000000003','London','GBP'),
 ('b2000000-0000-0000-0000-000000000004','Private','EUR');
insert into private.trip_members(id,trip_id,user_id,role) values
 ('b3000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000001','b1000000-0000-0000-0000-000000000001','OWNER'),
 ('b3000000-0000-0000-0000-000000000002','b2000000-0000-0000-0000-000000000001','b1000000-0000-0000-0000-000000000002','MEMBER'),
 ('b3000000-0000-0000-0000-000000000003','b2000000-0000-0000-0000-000000000002','b1000000-0000-0000-0000-000000000001','OWNER'),
 ('b3000000-0000-0000-0000-000000000004','b2000000-0000-0000-0000-000000000003','b1000000-0000-0000-0000-000000000001','OWNER'),
 ('b3000000-0000-0000-0000-000000000005','b2000000-0000-0000-0000-000000000004','b1000000-0000-0000-0000-000000000003','OWNER');
insert into private.trip_expenses(id,trip_id,author_id,paid_by,spent_on,category,description,amount) values
 ('b4000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001','2026-05-02',' Flights ','Tickets',200),
 ('b4000000-0000-0000-0000-000000000002','b2000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000002','b3000000-0000-0000-0000-000000000002','2026-06-10','Food','Dinner',30),
 ('b4000000-0000-0000-0000-000000000003','b2000000-0000-0000-0000-000000000002','b3000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-000000000003','2026-01-02','Food','Lunch',12),
 ('b4000000-0000-0000-0000-000000000006','b2000000-0000-0000-0000-000000000002','b3000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-000000000003','2025-12-01','Train','Tickets',40),
 ('b4000000-0000-0000-0000-000000000004','b2000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-000000000004','b3000000-0000-0000-0000-000000000004','2026-02-02','Food','Tea',5),
 ('b4000000-0000-0000-0000-000000000005','b2000000-0000-0000-0000-000000000004','b3000000-0000-0000-0000-000000000005','b3000000-0000-0000-0000-000000000005','2026-03-02','Food','Secret',7);
insert into private.trip_shares(trip_id,expense_id,member_id,amount) values
 ('b2000000-0000-0000-0000-000000000001','b4000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001',120),
 ('b2000000-0000-0000-0000-000000000001','b4000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000002',80),
 ('b2000000-0000-0000-0000-000000000001','b4000000-0000-0000-0000-000000000002','b3000000-0000-0000-0000-000000000002',30),
 ('b2000000-0000-0000-0000-000000000002','b4000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-000000000003',12),
 ('b2000000-0000-0000-0000-000000000002','b4000000-0000-0000-0000-000000000006','b3000000-0000-0000-0000-000000000003',40),
 ('b2000000-0000-0000-0000-000000000003','b4000000-0000-0000-0000-000000000004','b3000000-0000-0000-0000-000000000004',5),
 ('b2000000-0000-0000-0000-000000000004','b4000000-0000-0000-0000-000000000005','b3000000-0000-0000-0000-000000000005',7);

select ok(not has_function_privilege('anon','private.trip_statistics(jsonb)','execute'),'Anonymous users cannot read statistics');
select ok(not has_function_privilege('anon','private.set_trip_dates(jsonb)','execute'),'Anonymous users cannot set dates');
select throws_ok($$update private.trips set starts_on='2026-06-10' where id='b2000000-0000-0000-0000-000000000001'$$,
 '23514',null,'A trip has both dates or none');

set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000003',true);
select throws_ok($$select public.trip_operation('statistics','{"tripId":"b2000000-0000-0000-0000-000000000001"}')$$,
 '42501',null,'Outsiders cannot read statistics');
select throws_ok($$select public.trip_operation('setDates','{"tripId":"b2000000-0000-0000-0000-000000000001","startsOn":"2026-06-10","endsOn":"2026-06-12"}')$$,
 '42501',null,'Outsiders cannot set dates');
select throws_ok($$select public.trip_operation('statistics','{}')$$,'42501',null,'A trip is required');

select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000001',true);
select is(public.trip_operation('get','{"tripId":"b2000000-0000-0000-0000-000000000001"}')->'startsOn','null'::jsonb,'Dates start empty');
select is(public.trip_operation('statistics','{"tripId":"b2000000-0000-0000-0000-000000000001"}')->'expenses',
 '[{"id":"b4000000-0000-0000-0000-000000000001","date":"2026-05-02","category":"Flights","description":"Tickets","amount":200.0000,"mine":120.0000},
   {"id":"b4000000-0000-0000-0000-000000000002","date":"2026-06-10","category":"Food","description":"Dinner","amount":30.0000,"mine":0}]'::jsonb,
 'Expenses carry the share of the caller');
select is(public.trip_operation('statistics','{"tripId":"b2000000-0000-0000-0000-000000000001"}')->'otherTrips',
 '[{"id":"b2000000-0000-0000-0000-000000000002","name":"Porto","startsOn":"2025-12-01","endsOn":"2026-01-02","mine":52.0000,"mineDuring":52.0000,"lastSpentOn":"2026-01-02"}]'::jsonb,
 'Compares only own trips of the same currency');
select lives_ok($$select public.trip_operation('setDates','{"tripId":"b2000000-0000-0000-0000-000000000002","startsOn":"2026-01-01","endsOn":"2026-01-03"}')$$,'Owner sets dates');
select is(public.trip_operation('statistics','{"tripId":"b2000000-0000-0000-0000-000000000001"}')#>'{otherTrips,0}',
 '{"id":"b2000000-0000-0000-0000-000000000002","name":"Porto","startsOn":"2026-01-01","endsOn":"2026-01-03","mine":52.0000,"mineDuring":12.0000,"lastSpentOn":"2026-01-02"}'::jsonb,
 'What was paid before a trip is kept apart');
select is(public.trip_operation('statistics','{"tripId":"b2000000-0000-0000-0000-000000000003"}')->'otherTrips','[]'::jsonb,'Other currencies are left out');

select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000002',true);
select is(public.trip_operation('statistics','{"tripId":"b2000000-0000-0000-0000-000000000001"}')->'otherTrips','[]'::jsonb,
 'Members do not see each other''s other trips');
select lives_ok($$select public.trip_operation('setDates','{"tripId":"b2000000-0000-0000-0000-000000000001","startsOn":"2026-06-10","endsOn":"2026-06-12"}')$$,'A member sets dates');
select is(public.trip_operation('get','{"tripId":"b2000000-0000-0000-0000-000000000001"}')->>'endsOn','2026-06-12','The trip returns its dates');
select throws_ok($$select public.trip_operation('setDates','{"tripId":"b2000000-0000-0000-0000-000000000001","startsOn":"2026-06-12","endsOn":"2026-06-10"}')$$,
 '22023',null,'A trip cannot end before it starts');
select throws_ok($$select public.trip_operation('setDates','{"tripId":"b2000000-0000-0000-0000-000000000001","startsOn":"2026-06-12"}')$$,
 '22023',null,'Both dates are needed');
select throws_ok($$select public.trip_operation('setDates','{"tripId":"b2000000-0000-0000-0000-000000000001","startsOn":"2026-01-01","endsOn":"2028-01-01"}')$$,
 '22023',null,'A trip lasts up to a year');
select lives_ok($$select public.trip_operation('setDates','{"tripId":"b2000000-0000-0000-0000-000000000001","startsOn":null,"endsOn":null}')$$,'Dates can be cleared');
select is(public.trip_operation('get','{"tripId":"b2000000-0000-0000-0000-000000000001"}')->'endsOn','null'::jsonb,'Cleared dates are empty');
select is(jsonb_typeof(public.trip_operation('list','{}')),'array','Other operations still work');

reset role;
select is((select count(*)::integer from private.trip_events where trip_id='b2000000-0000-0000-0000-000000000001' and action='setDates'),
 2,'Date changes are in the history');
select * from finish();
rollback;
