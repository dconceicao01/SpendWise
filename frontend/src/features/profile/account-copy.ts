import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE_SIZE = 500;
const TRIP_PAGE_SIZE = 50;

/**
 * Tables the signed-in person can read, with the columns that give a stable page order.
 * Row-level security limits every read to that person's own profile and budgets. Invitations
 * are left out because their links stop working anyway.
 */
const TABLES: Record<string, string[]> = {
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
  income_correction_allocation_snapshots: [
    "income_correction_id",
    "category_id",
  ],
  savings_goals: ["id"],
  savings_goal_reservations: ["id"],
  budget_reminder_preferences: ["budget_id", "member_id"],
  budget_audit_events: ["id"],
};

type Row = Record<string, unknown>;
type TripCopy = Row & { expenses: Row[]; hasMore: boolean };

export type AccountCopy = {
  format: "spendwise-account-copy";
  version: 1;
  createdAt: string;
  user: { id: string; email: string; fullName: string | null };
  tables: Record<string, Row[]>;
  trips: TripCopy[];
};

async function readTable(client: SupabaseClient, table: string) {
  const rows: Row[] = [];
  while (true) {
    let query = client.from(table).select("*");
    for (const column of TABLES[table]) query = query.order(column);
    const { data, error } = await query.range(
      rows.length,
      rows.length + PAGE_SIZE - 1,
    );
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < PAGE_SIZE) return rows;
  }
}

async function tripOperation<T>(
  client: SupabaseClient,
  action: "list" | "get",
  input: Row,
) {
  const { data, error } = await client.rpc("trip_operation", {
    p_action: action,
    p: input,
  });
  if (error) throw error;
  return data as T;
}

async function readTrip(client: SupabaseClient, tripId: string) {
  const expenses: Row[] = [];
  while (true) {
    const page = await tripOperation<TripCopy>(client, "get", {
      tripId,
      offset: expenses.length,
    });
    expenses.push(...page.expenses);
    if (!page.hasMore || page.expenses.length < TRIP_PAGE_SIZE) {
      return { ...page, expenses, hasMore: false };
    }
  }
}

/** Reads everything the signed-in person can see. Fails instead of returning a partial copy. */
export async function createAccountCopy(
  client: SupabaseClient,
): Promise<AccountCopy> {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  const { user } = data;
  if (!user.email) throw new Error("The account has no email");

  const tables: Record<string, Row[]> = {};
  for (const table of Object.keys(TABLES)) {
    tables[table] = await readTable(client, table);
  }

  // Trips refuse accounts without a profile, so such an account has none to copy.
  const trips: TripCopy[] = [];
  if (tables.profiles.length) {
    const list = await tripOperation<{ id: string }[]>(client, "list", {});
    for (const { id } of list) trips.push(await readTrip(client, id));
  }

  const fullName: unknown =
    user.user_metadata.full_name ?? user.user_metadata.name;
  return {
    format: "spendwise-account-copy",
    version: 1,
    createdAt: new Date().toISOString(),
    user: {
      id: user.id,
      email: user.email,
      fullName: typeof fullName === "string" ? fullName : null,
    },
    tables,
    trips,
  };
}

/** Saves the copy as a file. Only browsers can do this. */
export function downloadAccountCopy(copy: AccountCopy) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(copy)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `spendwise-${copy.createdAt.slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
