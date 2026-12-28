import type { SupabaseClient } from "@supabase/supabase-js";
import { createAccountCopy } from "./account-copy";

type Row = Record<string, unknown>;

function fakeClient(tables: Record<string, Row[]>, failingTable?: string) {
  const rpc = jest.fn(async (_name: string, { p_action, p }) => {
    if (p_action === "list") return { data: [{ id: "trip" }], error: null };
    const all = Array.from({ length: 60 }, (_, id) => ({ id }));
    const expenses = all.slice(p.offset, p.offset + 50);
    return {
      data: { id: "trip", expenses, hasMore: p.offset + 50 < all.length },
      error: null,
    };
  });
  const from = (table: string) => {
    const query = {
      select: () => query,
      order: () => query,
      range: async (start: number, end: number) =>
        table === failingTable
          ? { data: null, error: new Error("denied") }
          : {
              data: (tables[table] ?? []).slice(start, end + 1),
              error: null,
            },
    };
    return query;
  };
  const user = {
    id: "me",
    email: "me@example.com",
    user_metadata: { full_name: "Ana" },
  };
  const auth = { getUser: async () => ({ data: { user }, error: null }) };
  return { client: { rpc, from, auth } as unknown as SupabaseClient, rpc };
}

describe("createAccountCopy", () => {
  it("reads every page of budgets and trips", async () => {
    const expenses = Array.from({ length: 1001 }, (_, id) => ({ id }));
    const { client } = fakeClient({
      profiles: [{ user_id: "me" }],
      expense_entries: expenses,
    });
    const copy = await createAccountCopy(client);
    expect(copy.tables.expense_entries).toEqual(expenses);
    expect(copy.trips[0].expenses).toHaveLength(60);
    expect(copy.user).toEqual({
      id: "me",
      email: "me@example.com",
      fullName: "Ana",
    });
  });

  it("does not ask for trips when the account has no profile", async () => {
    const { client, rpc } = fakeClient({});
    expect((await createAccountCopy(client)).trips).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails instead of returning a partial copy", async () => {
    const { client } = fakeClient({}, "expense_entries");
    await expect(createAccountCopy(client)).rejects.toThrow("denied");
  });
});
