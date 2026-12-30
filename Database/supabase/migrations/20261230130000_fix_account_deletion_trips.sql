-- Deleting an account failed for people who used Trips, in two ways:
-- 1. A trip without other people is deleted whole, but its expenses, shares,
--    settlements and links reference the members, who were removed first.
-- 2. A personal budget linked to a trip could not be deleted, because the link
--    references the expense label.

create or replace function private.cleanup_trip_profile()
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
            delete from private.trip_links where trip_id=m.trip_id;
            delete from private.trip_settlements where trip_id=m.trip_id;
            delete from private.trip_expenses where trip_id=m.trip_id;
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

-- Only the link goes: the trip and its expenses belong to the group.
create or replace function private.cleanup_personal_budget_dependencies()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
begin
    if old.budget_type <> 'PERSONAL' then
        return old;
    end if;

    delete from public.budget_adjustments
     where budget_id = old.id;

    delete from public.income_corrections
     where budget_id = old.id;

    delete from public.expense_entries
     where budget_id = old.id;

    delete from public.expense_schedules
     where budget_id = old.id;

    delete from public.income_entries
     where budget_id = old.id;

    delete from public.income_schedules
     where budget_id = old.id;

    delete from public.budget_invitations
     where budget_id = old.id;

    delete from public.budget_allocation_items
     where budget_id = old.id;

    delete from private.trip_links
     where budget_id = old.id;

    delete from public.expense_labels
     where budget_id = old.id;

    delete from public.budget_allocation_sets
     where budget_id = old.id;

    delete from public.budget_categories
     where budget_id = old.id;

    return old;
end;
$function$;
