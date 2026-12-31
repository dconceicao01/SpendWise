-- A reminder, at most once a day, while bank transactions are still waiting for
-- their owner, also when they were already seen in the app. The first app
-- versions ignore it.

alter table private.bank_notice_preferences add column reminded_on date;

create function private.take_bank_notice(p_user_id uuid, p_now timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
    preferences private.bank_notice_preferences%rowtype;
    lisbon timestamp := p_now at time zone 'Europe/Lisbon';
    waiting integer;
    ending date;
    summary jsonb;
begin
    insert into private.bank_notice_preferences (user_id, seen_until) values (p_user_id, '-infinity')
    on conflict (user_id) do nothing;
    select p.* into preferences from private.bank_notice_preferences p where p.user_id = p_user_id for update;
    if preferences.frequency = 'NEVER' or extract(hour from lisbon) < 8
       or (preferences.frequency = 'DAILY' and extract(hour from lisbon) < 22) then
        return '{}'::jsonb;
    end if;

    select count(*) into waiting from private.bank_transactions t
     where t.user_id = p_user_id and t.status = 'PENDING';
    select jsonb_build_object('count', count(*), 'hide_amounts', preferences.hide_amounts)
           || case when count(distinct t.currency_code) = 1 then jsonb_build_object(
                  'currency_code', min(t.currency_code),
                  'money_out', coalesce(sum(t.amount) filter (where t.direction = 'OUT'), 0),
                  'money_in', coalesce(sum(t.amount) filter (where t.direction = 'IN'), 0))
              else '{}'::jsonb end
      into summary
      from private.bank_transactions t
     where t.user_id = p_user_id and t.status = 'PENDING' and t.created_at > preferences.seen_until;
    if (summary ->> 'count')::integer = 0 then
        -- A day that already had a notification needs no reminder.
        summary := case when waiting > 0 and preferences.reminded_on is distinct from lisbon::date
                        then jsonb_build_object('waiting', waiting) else '{}'::jsonb end;
    end if;
    update private.bank_notice_preferences p
       set seen_until = p_now,
           reminded_on = case when summary = '{}'::jsonb then p.reminded_on else lisbon::date end
     where p.user_id = p_user_id;

    with warned as (
        update private.bank_connections c set expiry_notice_at = p_now
         where c.user_id = p_user_id and c.expiry_notice_at is null
           and c.valid_until < p_now + interval '7 days'
        returning c.valid_until
    )
    select min(w.valid_until)::date into ending from warned w;
    return summary || case when ending is null then '{}'::jsonb
                           else jsonb_build_object('permission_ends_on', ending) end;
end;
$function$;
revoke all on function private.take_bank_notice(uuid, timestamptz)
    from public, anon, authenticated, service_role;

create or replace function public.take_bank_notice()
returns jsonb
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
    return private.take_bank_notice(actor, now());
end;
$function$;
