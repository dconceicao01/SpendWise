// Turns the files from "Download my data" into SQL that recreates those accounts in a new,
// empty SpendWise database. IDs are kept. Files and SQL contain personal data: never commit them.
//
//   node scripts/account-copy/to-sql.mjs <copy.json> [<copy.json> ...] > accounts.sql
//
// Run the SQL as `postgres`, on a database whose migrations match the one the copies came from.
// Passwords and authenticators are not in the copies: people reset the password or use Google.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const KEYS = {
  profiles: ["user_id"],
  budgets: ["id"],
  budget_members: ["id"],
  budget_periods: ["id"],
  budget_categories: ["id"],
  budget_allocation_sets: ["id"],
  budget_allocation_items: ["allocation_set_id", "category_id"],
  income_schedules: ["id"],
  income_entries: ["id"],
  income_allocation_snapshots: ["income_entry_id", "category_id"],
  expense_labels: ["id"],
  expense_entries: ["id"],
  budget_adjustments: ["id"],
  income_corrections: ["id"],
  income_correction_allocation_snapshots: ["income_correction_id", "category_id"],
  savings_goals: ["id"],
  savings_goal_reservations: ["id"],
  budget_reminder_preferences: ["budget_id", "member_id"],
  budget_audit_events: ["id"],
};
const GENERATED = { expense_labels: ["is_system"] };

const literal = (value) => `'${JSON.stringify(value).replaceAll("'", "''")}'`;

function insert(table, rows, generated = []) {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]).filter((column) => !generated.includes(column));
  for (const column of columns) {
    if (!/^[a-z_][a-z0-9_]*$/.test(column)) throw new Error(`Unexpected column in ${table}`);
  }
  const list = columns.join(", ");
  return `insert into ${table} (${list})
select ${list} from jsonb_populate_recordset(null::${table}, ${literal(rows)}::jsonb);\n`;
}

/** Joins the same table from several copies. The first copy of a row wins. */
function merge(copies, table) {
  const rows = new Map();
  for (const copy of copies) {
    for (const row of copy.tables[table] ?? []) {
      const key = KEYS[table].map((column) => row[column]).join("|");
      if (!rows.has(key)) rows.set(key, row);
    }
  }
  return [...rows.values()];
}

/** Someone without a copy cannot get an account, so their memberships end and their history stays. */
function closeMissingMembers(members, accounts, closedAt) {
  return members.map((member) => {
    if (accounts.has(member.user_id)) return member;
    if (member.role === "OWNER" && !member.removed_at) {
      throw new Error(`The owner of budget ${member.budget_id} has no copy. Add their file`);
    }
    return { ...member, user_id: null, removed_at: member.removed_at ?? closedAt };
  });
}

function tripRows(copies, closedAt) {
  const trips = new Map();
  for (const copy of copies) {
    for (const trip of copy.trips) {
      if (!trips.has(trip.id)) trips.set(trip.id, { trip, users: new Map() });
      trips.get(trip.id).users.set(trip.myMemberId, copy.user.id);
    }
  }
  const rows = { trips: [], members: [], expenses: [], shares: [], settlements: [] };
  for (const { trip, users } of trips.values()) {
    const trip_id = trip.id;
    // The copy has no creation time for these rows.
    const created_at = closedAt;
    // Links to budgets are left out, so the trip can be linked to either type again.
    rows.trips.push({
      id: trip_id,
      name: trip.name,
      currency: trip.currency,
      starts_on: trip.startsOn ?? null,
      ends_on: trip.endsOn ?? null,
      created_at,
    });
    for (const member of trip.members) {
      const user_id = users.get(member.id) ?? null;
      if (member.role === "OWNER" && member.active && !user_id) {
        throw new Error(`The owner of trip ${trip_id} has no copy. Add their file`);
      }
      rows.members.push({
        id: member.id,
        trip_id,
        user_id,
        role: member.role,
        removed_at: member.active && user_id ? null : closedAt,
      });
    }
    for (const expense of trip.expenses) {
      rows.expenses.push({
        id: expense.id,
        trip_id,
        author_id: expense.authorId,
        paid_by: expense.paidBy,
        spent_on: expense.date,
        category: expense.category,
        description: expense.description,
        amount: expense.amount,
        created_at,
      });
      for (const share of expense.shares) {
        rows.shares.push({
          trip_id,
          expense_id: expense.id,
          member_id: share.memberId,
          amount: share.amount,
        });
      }
    }
    for (const settlement of trip.settlements) {
      rows.settlements.push({
        id: settlement.id,
        trip_id,
        from_member: settlement.from,
        to_member: settlement.to,
        amount: settlement.amount,
        created_at,
      });
    }
  }
  return rows;
}

export function toSql(copies, now = new Date()) {
  const closedAt = now.toISOString();
  for (const copy of copies) {
    if (copy.format !== "spendwise-account-copy" || copy.version !== 1) {
      throw new Error("Not a SpendWise account copy");
    }
    for (const table of Object.keys(copy.tables)) {
      if (!Object.hasOwn(KEYS, table)) throw new Error(`Unknown table ${table}`);
    }
  }
  const accounts = new Map(copies.map((copy) => [copy.user.id, copy.user]));
  const users = [...accounts.values()].map(({ id, email, fullName }) => ({ id, email, fullName }));
  const trips = tripRows(copies, closedAt);
  const tables = Object.keys(KEYS)
    .map((table) => {
      let rows = merge(copies, table);
      if (table === "budget_members") rows = closeMissingMembers(rows, accounts, closedAt);
      return insert(`public.${table}`, rows, GENERATED[table]);
    })
    .join("");

  return `begin;
do $$ begin
  if exists (select 1 from auth.users) or exists (select 1 from public.budgets) then
    raise exception 'The destination is not empty';
  end if;
end $$;

-- Rows are already consistent, and triggers would write history or rate limits again.
set local session_replication_role = replica;

create temporary table copied_accounts on commit drop as
select * from jsonb_to_recordset(${literal(users)}::jsonb) as a(id uuid, email text, "fullName" text);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', lower(email), '',
  now(), now(), now(), '{"provider":"email","providers":["email"]}',
  jsonb_strip_nulls(jsonb_build_object('full_name', "fullName")), '', '', '', ''
from copied_accounts;

insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
select gen_random_uuid(), id::text, id,
  jsonb_build_object('sub', id, 'email', lower(email), 'email_verified', true), 'email', now(), now()
from copied_accounts;

${tables}
${insert("private.trips", trips.trips)}${insert("private.trip_members", trips.members)}${insert("private.trip_expenses", trips.expenses)}${insert("private.trip_shares", trips.shares)}${insert("private.trip_settlements", trips.settlements)}
set local session_replication_role = origin;

-- Foreign keys were not checked while loading. Validating them again fails on any orphan row.
do $$
declare fk record;
begin
  for fk in
    select conrelid::regclass as child, conname, pg_get_constraintdef(oid) as definition
    from pg_constraint
    where contype = 'f' and connamespace in ('public'::regnamespace, 'private'::regnamespace)
  loop
    execute format('alter table %s drop constraint %I', fk.child, fk.conname);
    execute format('alter table %s add constraint %I %s', fk.child, fk.conname, fk.definition);
  end loop;
end $$;
commit;
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const files = process.argv.slice(2);
  if (!files.length) {
    process.stderr.write("Expected one or more copy files\n");
    process.exitCode = 1;
  } else {
    const copies = await Promise.all(
      files.map(async (file) => JSON.parse(await readFile(file, "utf8"))),
    );
    process.stdout.write(toSql(copies));
  }
}
