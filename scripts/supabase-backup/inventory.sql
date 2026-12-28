-- Absent access lists are expanded to PostgreSQL's defaults, so equal rights compare as equal.
-- Lists the objects and access rights a restore must reproduce. Contains no user data.
with app as (
  select oid, nspname from pg_namespace where nspname in ('public', 'private')
)
select 'schema ' || nspname || ' ' || coalesce(acl, '') as line
from app
left join lateral (
  select string_agg(item::text, ',' order by item::text) as acl
  from pg_namespace n, unnest(coalesce(n.nspacl, acldefault('n', n.nspowner))) item where n.oid = app.oid
) a on true
union all
select 'relation ' || nspname || '.' || c.relname || ' ' || c.relkind::text
  || ' rls=' || c.relrowsecurity || ',' || c.relforcerowsecurity || ' ' || coalesce(
    (select string_agg(item::text, ',' order by item::text) from unnest(
      coalesce(c.relacl, acldefault(case c.relkind when 'S' then 's' else 'r' end::"char", c.relowner))
    ) item), '')
from pg_class c join app on app.oid = c.relnamespace
where c.relkind in ('r', 'p', 'v', 'm', 'S')
union all
select 'column-grant ' || nspname || '.' || c.relname || '.' || a.attname || ' '
  || (select string_agg(item::text, ',' order by item::text) from unnest(a.attacl) item)
from pg_attribute a join pg_class c on c.oid = a.attrelid join app on app.oid = c.relnamespace
where a.attacl is not null and not a.attisdropped
union all
select 'policy ' || schemaname || '.' || tablename || '.' || policyname || ' '
  || md5(concat_ws('|', permissive, roles::text, cmd, qual, with_check))
from pg_policies where schemaname in ('public', 'private')
union all
select 'function ' || nspname || '.' || p.proname || '('
  || pg_get_function_identity_arguments(p.oid) || ') '
  || case when p.prokind in ('f', 'p') then md5(pg_get_functiondef(p.oid)) else '' end || ' '
  || coalesce((select string_agg(item::text, ',' order by item::text) from unnest(
    coalesce(p.proacl, acldefault('f', p.proowner))
  ) item), '')
from pg_proc p join app on app.oid = p.pronamespace
union all
select 'trigger ' || nspname || '.' || c.relname || '.' || t.tgname || ' '
  || t.tgenabled::text || ' ' || md5(pg_get_triggerdef(t.oid))
from pg_trigger t join pg_class c on c.oid = t.tgrelid join app on app.oid = c.relnamespace
where not t.tgisinternal
union all
select 'constraint ' || nspname || '.' || c.relname || '.' || k.conname || ' '
  || md5(pg_get_constraintdef(k.oid))
from pg_constraint k join pg_class c on c.oid = k.conrelid join app on app.oid = c.relnamespace
union all
select 'index ' || schemaname || '.' || indexname || ' ' || md5(indexdef)
from pg_indexes where schemaname in ('public', 'private')
union all
select 'cron ' || jobname || ' ' || md5(schedule || '|' || command)
from cron.job where jobname is not null
order by 1;
