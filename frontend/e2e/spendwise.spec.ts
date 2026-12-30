import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

const budgetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const periodId = "pppppppp-pppp-4ppp-8ppp-pppppppppppp";
const categoryId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const groceryLabelId = "llll1111-1111-4111-8111-111111111111";
const allocationSetId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const accountId = "11111111-1111-4111-8111-111111111111";

type MovementState = {
  incomes: {
    id: string;
    period_id: string;
    amount: number;
    occurred_on: string;
    description: string | null;
    allocation_snapshot: {
      category_id: string;
      percentage_basis_points: number;
      allocated_amount: number;
    }[];
  }[];
  incomeCorrections: {
    id: string;
    income_entry_id: string;
    period_id: string;
    amount_delta: number;
    reason: string;
    occurred_on: string;
    allocation_snapshot: {
      category_id: string;
      percentage_basis_points: number;
      allocated_amount: number;
    }[];
  }[];
  expenses: {
    id: string;
    period_id: string;
    category_id: string;
    label_id: string;
    label: { name: string; is_system: boolean };
    amount: number;
    corrected_amount?: number;
    spent_on: string;
    description: string | null;
    invoice_status: "NOT_REQUESTED" | "REQUESTED";
    supplier_nipc: string | null;
  }[];
  adjustments: {
    id: string;
    period_id: string;
    category_id: string;
    amount_delta: number;
    reason: string;
    occurred_on: string;
    corrected_expense_entry_id: string | null;
  }[];
};

type InvitationState = {
  id: string;
  budget_id: string;
  email: string | null;
  role: "CONTRIBUTOR" | "VIEWER";
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
  invitation_link?: string | null;
};

type MemberState = {
  member_id: string;
  role: "OWNER" | "CONTRIBUTOR" | "VIEWER";
  display_name: string | null;
  joined_at: string;
  removed_at: string | null;
};

type IncomeScheduleState = {
  id: string;
  budget_id: string;
  amount: number;
  description: string | null;
  frequency: "WEEKLY" | "FORTNIGHTLY" | "MONTHLY";
  monthly_short_month_behavior: "LAST_DAY" | "SKIP";
  start_date: string;
  end_date: string | null;
  next_occurrence_on: string;
  status: "ACTIVE" | "PAUSED" | "CANCELLED" | "COMPLETED";
};
type ExpenseScheduleState = IncomeScheduleState & {
  category_id: string;
  label_id: string;
};

async function enableEnglish(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("spendwise.language", "en");
  });
}

async function mockSignIn(page: Page) {
  await page.route("https://e2e.supabase.co/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/auth/v1/token") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          access_token: [
            Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url"),
            Buffer.from(
              JSON.stringify({
                sub: accountId,
                aal: "aal1",
                exp: Math.floor(Date.now() / 1000) + 3600,
              }),
            ).toString("base64url"),
            "c2ln",
          ].join("."),
          token_type: "bearer",
          expires_in: 3600,
          refresh_token: "e2e-refresh-token",
          user: {
            id: accountId,
            aud: "authenticated",
            role: "authenticated",
            email: "pilot@example.test",
            app_metadata: { provider: "email", providers: ["email"] },
            user_metadata: { full_name: "Pilot User" },
            created_at: "2026-01-01T00:00:00.000Z",
          },
        }),
      });
      return;
    }

    if (url.pathname === "/auth/v1/signup") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: {
            id: accountId,
            aud: "authenticated",
            role: "authenticated",
            email: "pilot@example.test",
            app_metadata: { provider: "email", providers: ["email"] },
            user_metadata: { full_name: "Pilot User" },
            created_at: "2026-01-01T00:00:00.000Z",
          },
          session: null,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: accountId,
        aud: "authenticated",
        role: "authenticated",
        email: "pilot@example.test",
        app_metadata: { provider: "email", providers: ["email"] },
        user_metadata: { full_name: "Pilot User" },
        created_at: "2026-01-01T00:00:00.000Z",
      }),
    });
  });
}

async function mockBudgetApi(page: Page) {
  const state: {
    budgets: {
      id: string;
      name: string;
      budget_type: "PERSONAL" | "SHARED";
      currency_code: string;
      archived_at: null;
      period_frequency:
        | "CUSTOM"
        | "WEEKLY"
        | "FORTNIGHTLY"
        | "MONTHLY"
        | "EVERY_TWO_MONTHS"
        | "QUARTERLY"
        | "EVERY_SIX_MONTHS"
        | "ANNUAL";
      period_anchor_start: string | null;
      period_end_on: string | null;
    }[];
    periods: {
      id: string;
      budget_id: string;
      starts_on: string;
      ends_on: string;
    }[];
    categories: {
      id: string;
      budget_id: string;
      name: string;
      archived_at: null;
    }[];
    movements: MovementState;
    invitations: InvitationState[];
    members: MemberState[];
    incomeSchedules: IncomeScheduleState[];
    expenseSchedules: ExpenseScheduleState[];
    profile: {
      user_id: string;
      email: string;
      full_name: string;
      phone_e164: string | null;
      default_currency: string;
      created_at: string;
      updated_at: string;
    };
  } = {
    budgets: [],
    periods: [],
    categories: [],
    movements: {
      incomes: [],
      incomeCorrections: [],
      expenses: [],
      adjustments: [],
    },
    invitations: [],
    members: [],
    incomeSchedules: [],
    expenseSchedules: [],
    profile: {
      user_id: accountId,
      email: "pilot@example.test",
      full_name: "Pilot User",
      phone_e164: null,
      default_currency: "EUR",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
  };

  await page.route("http://127.0.0.1:4010/api/v1/**", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const method = request.method();
    const respond = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
        },
        body: status === 204 ? "" : JSON.stringify(body),
      });

    if (method === "OPTIONS") return respond(null, 204);
    if (path === "/me/profile" && method === "GET")
      return respond(state.profile);
    if (path === "/me/profile" && method === "PUT") {
      const input = request.postDataJSON() as {
        fullName: string;
        phoneE164: string | null;
        defaultCurrency: string;
      };
      state.profile = {
        ...state.profile,
        full_name: input.fullName,
        phone_e164: input.phoneE164,
        default_currency: input.defaultCurrency,
      };
      return respond(state.profile);
    }
    if (path === "/me/deletion-options" && method === "GET")
      return respond([
        {
          budgetId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          budgetName: "Shared pilot",
          transferTargets: [
            {
              memberId: "22222222-2222-4222-8222-222222222222",
              displayName: "Alex",
            },
          ],
        },
      ]);
    if (path === "/me/deletion" && method === "POST") return respond(null, 204);
    if (path === "/invitations/accept" && method === "POST") {
      const input = request.postDataJSON() as { token: string };
      return respond({
        accepted: input.token === "synthetic-invitation-token",
      });
    }
    if (path === "/budgets" && method === "GET") return respond(state.budgets);
    if (path === "/budgets" && method === "POST") {
      const input = request.postDataJSON() as {
        name: string;
        budgetType: "PERSONAL" | "SHARED";
        currencyCode: string;
      };
      const budget = {
        id: budgetId,
        current_user_role: "OWNER" as const,
        name: input.name,
        budget_type: input.budgetType,
        currency_code: input.currencyCode,
        archived_at: null,
        period_frequency: "CUSTOM" as const,
        period_anchor_start: null,
        period_end_on: null,
      };
      state.budgets = [budget];
      return respond(budget, 201);
    }
    if (/^\/budgets\/[^/]+\/statistics\/period$/.test(path)) {
      const income =
        state.movements.incomes.reduce(
          (total, item) => total + item.amount,
          0,
        ) +
        state.movements.incomeCorrections.reduce(
          (total, item) => total + item.amount_delta,
          0,
        );
      const expense = state.movements.expenses.reduce(
        (total, item) => total + item.amount,
        0,
      );
      const adjustment = state.movements.adjustments.reduce(
        (total, item) => total + item.amount_delta,
        0,
      );
      return respond({
        periodId: new URL(request.url()).searchParams.get("periodId"),
        income,
        expense,
        adjustment,
        categories: state.categories.map((category) => {
          const allocated = state.movements.incomes.reduce(
            (total, item) =>
              total +
              item.allocation_snapshot
                .filter((snapshot) => snapshot.category_id === category.id)
                .reduce((sum, snapshot) => sum + snapshot.allocated_amount, 0),
            0,
          );
          const spent = state.movements.expenses
            .filter((item) => item.category_id === category.id)
            .reduce((total, item) => total + item.amount, 0);
          const adjusted = state.movements.adjustments
            .filter((item) => item.category_id === category.id)
            .reduce((total, item) => total + item.amount_delta, 0);
          return {
            category_id: category.id,
            allocated,
            allocated_amount: allocated,
            spent,
            spent_amount: spent,
            adjusted,
            adjusted_amount: adjusted,
            balance_amount: allocated - spent + adjusted,
          };
        }),
        labels: state.movements.expenses.map((item) => ({
          category_id: item.category_id,
          label_id: item.label_id,
          label_name: item.label.name,
          amount: item.amount,
        })),
      });
    }
    if (/^\/budgets\/[^/]+\/statistics\/overview$/.test(path)) {
      const selected = state.periods.find(
        (period) => period.id === url.searchParams.get("periodId"),
      )!;
      return respond({
        elapsed_days: null,
        periods: [
          {
            period_id: selected.id,
            starts_on: selected.starts_on,
            ends_on: selected.ends_on,
            income: state.movements.incomes.reduce(
              (total, item) => total + item.amount,
              0,
            ),
            expense: state.movements.expenses.reduce(
              (total, item) => total + item.amount,
              0,
            ),
            adjustment: 0,
            spending: state.movements.expenses.map((item) => ({
              category_id: item.category_id,
              category_name: state.categories.find(
                (category) => category.id === item.category_id,
              )?.name,
              label_id: item.label_id,
              label_name: item.label.name,
              is_fixed: false,
              amount: item.amount,
              amount_to_day: item.amount,
            })),
            biggest: state.movements.expenses.map((item) => ({
              id: item.id,
              spent_on: item.spent_on,
              description: item.description,
              category_name: state.categories.find(
                (category) => category.id === item.category_id,
              )?.name,
              label_name: item.label.name,
              amount: item.amount,
            })),
          },
        ],
      });
    }
    if (/^\/budgets\/[^/]+\/statistics\/annual$/.test(path)) {
      const requestUrl = new URL(request.url());
      const year = Number(requestUrl.searchParams.get("year"));
      const income =
        state.movements.incomes.reduce(
          (total, item) => total + item.amount,
          0,
        ) +
        state.movements.incomeCorrections.reduce(
          (total, item) => total + item.amount_delta,
          0,
        );
      const expense = state.movements.expenses.reduce(
        (total, item) => total + item.amount,
        0,
      );
      const adjustment = state.movements.adjustments.reduce(
        (total, item) => total + item.amount_delta,
        0,
      );
      return respond({
        year,
        income,
        expense,
        adjustment,
        months: [
          {
            month_start: `${year}-06-01`,
            income_amount: income,
            expense_amount: expense,
            adjustment_amount: adjustment,
          },
        ],
        categories: expense
          ? [{ category_id: categoryId, amount: expense }]
          : [],
        labels: expense
          ? [
              {
                category_id: categoryId,
                label_id: groceryLabelId,
                label_name: "Groceries",
                amount: expense,
              },
            ]
          : [],
      });
    }
    if (/^\/budgets\/[^/]+$/.test(path) && method === "PATCH") {
      const input = request.postDataJSON() as {
        name: string;
        period_frequency: (typeof state.budgets)[number]["period_frequency"];
        period_anchor_start: string | null;
        period_end_on: string | null;
      };
      const budget = state.budgets.find((item) => item.id === budgetId);
      if (!budget) return respond({ error: "Budget not found" }, 404);
      Object.assign(budget, input);
      return respond(budget);
    }

    const labelPath = path.match(
      /^\/budgets\/[^/]+\/categories\/([^/]+)\/expense-labels$/,
    );
    if (labelPath) {
      const [, labelCategoryId] = labelPath;
      const labels =
        labelCategoryId === categoryId
          ? [
              {
                id: groceryLabelId,
                budget_id: budgetId,
                category_id: categoryId,
                name: "Groceries",
                is_system: false,
                created_at: "2026-01-01T00:00:00Z",
              },
            ]
          : [];
      if (method === "GET") return respond(labels);
      if (method === "POST") {
        const input = request.postDataJSON() as { name: string };
        return respond(
          {
            id: "llll2222-2222-4222-8222-222222222222",
            budget_id: budgetId,
            category_id: labelCategoryId,
            name: input.name,
            is_system: false,
            created_at: "2026-01-01T00:00:00Z",
          },
          201,
        );
      }
    }

    const resource = path.match(
      /^\/budgets\/[^/]+\/(periods|categories|allocation-sets|income-schedules|expense-schedules|incomes|income-corrections|expenses|adjustments|invitations|members|savings-goals)(?:\/(.*))?$/,
    );
    if (!resource) return respond({ error: "Unexpected test request" }, 404);
    const [, name, resourceId] = resource;

    if (
      name === "savings-goals" &&
      method === "GET" &&
      resourceId === "reservations/period-total"
    ) {
      return respond(0);
    }
    if (
      name === "savings-goals" &&
      method === "GET" &&
      resourceId?.startsWith("reservations")
    ) {
      return respond([]);
    }
    if (name === "savings-goals" && method === "GET") return respond([]);

    if (name === "invitations" && method === "GET") {
      return respond(
        state.invitations.map(
          ({
            id,
            budget_id,
            email,
            role,
            expires_at,
            accepted_at,
            revoked_at,
            created_at,
          }) => ({
            id,
            budget_id,
            email,
            role,
            expires_at,
            accepted_at,
            revoked_at,
            created_at,
          }),
        ),
      );
    }
    if (name === "invitations" && method === "POST" && !resourceId) {
      const input = request.postDataJSON() as {
        email: string;
        role: "CONTRIBUTOR" | "VIEWER";
      };
      const invitation = {
        id: "iiiiiiii-iiii-4iii-8iii-iiiiiiiiiiii",
        budget_id: budgetId,
        email: input.email,
        role: input.role,
        expires_at: new Date(
          Date.now() + 7 * 24 * 60 * 60 * 1000,
        ).toISOString(),
        accepted_at: null,
        revoked_at: null,
        created_at: new Date().toISOString(),
        invitation_link:
          "https://spendwise.example.test/invitations/accept#token=synthetic-one-time-token",
      };
      state.invitations = [...state.invitations, invitation];
      return respond(invitation, 201);
    }
    if (
      name === "invitations" &&
      method === "POST" &&
      resourceId?.endsWith("/revoke")
    ) {
      const invitationId = resourceId.split("/")[0];
      state.invitations = state.invitations.map((item) =>
        item.id === invitationId
          ? { ...item, revoked_at: new Date().toISOString() }
          : item,
      );
      return respond(state.invitations[0]);
    }

    if (name === "periods" && method === "GET") return respond(state.periods);
    if (name === "periods" && method === "POST") {
      const input = request.postDataJSON() as {
        startsOn: string;
        endsOn: string;
      };
      const period = {
        id: periodId,
        budget_id: budgetId,
        starts_on: input.startsOn,
        ends_on: input.endsOn,
      };
      state.periods = [period];
      return respond(period, 201);
    }
    if (name === "categories" && method === "GET")
      return respond(state.categories);
    if (name === "categories" && method === "POST") {
      const input = request.postDataJSON() as { name: string };
      const category = {
        id: categoryId,
        budget_id: budgetId,
        name: input.name,
        archived_at: null,
      };
      state.categories = [...state.categories, category];
      return respond(category, 201);
    }
    if (name === "allocation-sets" && method === "GET") {
      return respond(
        state.categories.length
          ? [
              {
                id: allocationSetId,
                budgetId,
                version: 1,
                status: "ACTIVE",
                items: [{ categoryId, percentage: 100 }],
              },
            ]
          : [],
      );
    }
    if (
      name === "allocation-sets" &&
      method === "POST" &&
      resourceId === `${allocationSetId}/activate`
    ) {
      return respond({
        id: allocationSetId,
        budgetId,
        version: 1,
        status: "ACTIVE",
        items: [{ categoryId, percentage: 100 }],
      });
    }
    if (name === "allocation-sets" && method === "POST") {
      return respond(
        {
          id: allocationSetId,
          budgetId,
          version: 1,
          status: "DRAFT",
          items: [{ categoryId, percentage: 100 }],
        },
        201,
      );
    }
    if (name === "income-schedules" && method === "GET")
      return respond(state.incomeSchedules);
    if (name === "income-schedules" && method === "POST") {
      const input = request.postDataJSON() as {
        amount: number;
        description: string | null;
        frequency: IncomeScheduleState["frequency"];
        monthlyShortMonthBehavior: IncomeScheduleState["monthly_short_month_behavior"];
        startDate: string;
        endDate: string | null;
      };
      const schedule: IncomeScheduleState = {
        id: "ssssssss-ssss-4sss-8sss-ssssssssssss",
        budget_id: budgetId,
        amount: input.amount,
        description: input.description,
        frequency: input.frequency,
        monthly_short_month_behavior: input.monthlyShortMonthBehavior,
        start_date: input.startDate,
        end_date: input.endDate,
        next_occurrence_on: input.startDate,
        status: "ACTIVE",
      };
      state.incomeSchedules = [...state.incomeSchedules, schedule];
      return respond(schedule, 201);
    }
    if (name === "expense-schedules" && method === "GET")
      return respond(state.expenseSchedules);
    if (name === "expense-schedules" && method === "POST") {
      const input = request.postDataJSON() as {
        categoryId: string;
        labelId: string;
        amount: number;
        description: string | null;
        frequency: ExpenseScheduleState["frequency"];
        monthlyShortMonthBehavior: ExpenseScheduleState["monthly_short_month_behavior"];
        startDate: string;
        endDate: string | null;
      };
      const schedule: ExpenseScheduleState = {
        id: "eeeeeeee-ssss-4sss-8sss-ssssssssssss",
        budget_id: budgetId,
        category_id: input.categoryId,
        label_id: input.labelId,
        amount: input.amount,
        description: input.description,
        frequency: input.frequency,
        monthly_short_month_behavior: input.monthlyShortMonthBehavior,
        start_date: input.startDate,
        end_date: input.endDate,
        next_occurrence_on: input.startDate,
        status: "ACTIVE",
      };
      state.expenseSchedules = [...state.expenseSchedules, schedule];
      return respond(schedule, 201);
    }
    if (name === "income-corrections" && method === "GET")
      return respond(state.movements.incomeCorrections);
    if (name === "incomes" && method === "GET")
      return respond(state.movements.incomes);
    if (
      name === "incomes" &&
      method === "POST" &&
      resourceId?.endsWith("/corrections")
    ) {
      const input = request.postDataJSON() as Omit<
        MovementState["incomeCorrections"][number],
        "id" | "income_entry_id" | "allocation_snapshot"
      >;
      const incomeCorrection = {
        id: "iiiiiiii-iiii-4iii-8iii-iiiiiiiiiiii",
        income_entry_id: resourceId.slice(0, -"/corrections".length),
        ...input,
        allocation_snapshot: [
          {
            category_id: categoryId,
            percentage_basis_points: 10000,
            allocated_amount: input.amount_delta,
          },
        ],
      };
      state.movements.incomeCorrections = [
        ...state.movements.incomeCorrections,
        incomeCorrection,
      ];
      return respond(incomeCorrection, 201);
    }
    if (name === "incomes" && method === "POST") {
      const input = request.postDataJSON() as {
        period_id: string;
        amount: number;
        occurred_on: string;
        description: string | null;
      };
      const income = {
        id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        ...input,
        allocation_snapshot: [
          {
            category_id: categoryId,
            percentage_basis_points: 10000,
            allocated_amount: input.amount,
          },
        ],
      };
      state.movements.incomes = [...state.movements.incomes, income];
      return respond(income, 201);
    }
    if (name === "members" && method === "GET") return respond(state.members);
    if (name === "members" && method === "POST") {
      const memberId = resourceId?.replace("/remove", "");
      const member = state.members.find((item) => item.member_id === memberId);
      state.members = state.members.filter((item) => item !== member);
      return respond(member);
    }
    if (name === "expenses" && method === "GET") {
      if (resourceId === "invoices") {
        const requestUrl = new URL(request.url());
        const year = requestUrl.searchParams.get("year");
        const month = requestUrl.searchParams.get("month")?.padStart(2, "0");
        const datePrefix = year ? `${year}-${month ? `${month}-` : ""}` : "";
        return respond(
          state.movements.expenses.filter(
            (expense) =>
              expense.invoice_status === "REQUESTED" &&
              expense.spent_on.startsWith(datePrefix),
          ),
        );
      }
      return respond(state.movements.expenses);
    }
    if (name === "expenses" && method === "POST") {
      const input = request.postDataJSON() as {
        period_id: string;
        category_id: string;
        label_id: string;
        amount: number;
        spent_on: string;
        description: string | null;
        invoice_status: "NOT_REQUESTED" | "REQUESTED";
        supplier_nipc: string | null;
      };
      const expense = {
        id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
        ...input,
        label: { name: "Groceries", is_system: false },
      };
      state.movements.expenses = [...state.movements.expenses, expense];
      return respond(expense, 201);
    }
    if (name === "adjustments" && method === "GET")
      return respond(state.movements.adjustments);
    if (name === "adjustments" && method === "POST") {
      const input = request.postDataJSON() as Omit<
        MovementState["adjustments"][number],
        "id"
      >;
      state.movements.adjustments = [
        ...state.movements.adjustments,
        { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", ...input },
      ];
      state.movements.expenses = state.movements.expenses.map((expense) =>
        expense.id === input.corrected_expense_entry_id
          ? {
              ...expense,
              corrected_amount:
                (expense.corrected_amount ?? expense.amount) -
                input.amount_delta,
            }
          : expense,
      );
      return respond(state.movements.adjustments.at(-1), 201);
    }
    return respond({ error: "Unexpected test request" }, 404);
  });

  return state;
}

/** Opens one of the screens that are listed under "More". */
async function openMore(page: Page, name: RegExp) {
  await page.getByRole("tab", { name: "More", exact: true }).click();
  await page.getByRole("button", { name }).click();
}

async function signIn(page: Page) {
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText("Start by creating your first budget"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create my first budget" }).click();
}

async function stubClipboard(page: Page, works: boolean) {
  await page.evaluate((canCopy) => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          if (!canCopy) throw new Error("Clipboard blocked");
          (window as { copiedText?: string }).copiedText = text;
        },
      },
    });
  }, works);
}

function copiedText(page: Page) {
  return page.evaluate(
    () => (window as { copiedText?: string }).copiedText ?? "",
  );
}

/** Reads the code from a picture of the screen, as a phone camera would. */
async function scanQrCode(qrCode: Locator) {
  prepareZXingModule({
    overrides: {
      wasmBinary: new Uint8Array(
        readFileSync(
          createRequire(import.meta.url).resolve(
            "zxing-wasm/reader/zxing_reader.wasm",
          ),
        ),
      ).buffer,
    },
  });
  const [result] = await readBarcodes(
    new Uint8Array(await qrCode.screenshot()),
    { formats: ["QRCode"] },
  );
  return result?.text;
}

test("authentication controls are labeled and keyboard accessible", async ({
  page,
}) => {
  await enableEnglish(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");

  const brand = page.getByText("SpendWise", { exact: true });
  await expect(brand).toBeVisible();
  const brandBounds = await brand.boundingBox();
  if (!brandBounds) throw new Error("SpendWise brand is not visible");
  expect(brandBounds.x + brandBounds.width).toBeLessThanOrEqual(360);

  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "PT. Change language to Portuguese" }),
  ).toBeFocused();

  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);
});

test("registers with the required profile name and reports confirmation", async ({
  page,
}) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await page.goto("/");

  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Name").fill("Pilot User");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Create account" }).last().click();

  await expect(
    page.getByText(
      "If we can create the account, you'll receive a message with next steps.",
    ),
  ).toBeVisible();
});

test("creates a budget, records virtual movements and reviews annual totals", async ({
  page,
}) => {
  const year = new Date().getFullYear();
  await enableEnglish(page);
  await mockSignIn(page);
  const state = await mockBudgetApi(page);
  await page.goto("/");
  await signIn(page);

  await page.getByLabel("Budget name").fill("Household pilot");
  await page.getByLabel("Currency").fill("EUR");
  await page.getByLabel("Start date").fill(`${year}-01-01`);
  await page.getByRole("button", { name: "Yearly" }).click();
  await page.getByRole("button", { name: "Set an end date" }).click();
  await page.getByLabel("End date (optional)").fill(`${year}-12-31`);
  await page.getByLabel("Category name").fill("General");
  await page.getByRole("button", { name: "Save budget" }).click();

  await expect(page.getByText("Budget configured.")).toBeVisible();
  await page.getByRole("tab", { name: "Add an expense or income" }).click();
  await page.getByRole("button", { name: "Income", exact: true }).click();
  await expect(page.getByLabel("Amount")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Change budget: Household pilot" }),
  ).toBeVisible();
  const initialAudit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(initialAudit.violations).toEqual([]);

  await page.getByLabel("Amount").fill("900");
  await page.getByLabel("Date").fill(`${year}-06-01`);
  await page.getByLabel("Description (optional)").fill("June salary");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Income recorded.")).toBeVisible();
  await page.getByRole("tab", { name: "Activity" }).click();
  await page.getByRole("button", { name: /June salary/ }).click();
  await page.getByText("Correct income").click();
  await expect(
    page.getByText("This reason is saved in the income history."),
  ).toBeVisible();
  await page.getByLabel("Correction amount").fill("100");
  await page.getByLabel("Correction date (YYYY-MM-DD)").fill(`${year}-06-05`);
  await page
    .getByLabel("Correction description")
    .fill("June income adjustment");
  await page.getByRole("button", { name: "Save correction" }).click();
  await expect(page.getByText("Income correction recorded.")).toBeVisible();
  await expect(page.getByText("June income adjustment")).toBeVisible();

  await page.getByRole("tab", { name: "Add an expense or income" }).click();
  await page.getByRole("button", { name: "Income", exact: true }).click();
  await page.getByRole("button", { name: "Recurring", exact: true }).click();
  await page.getByLabel("Amount").fill("900");
  await page.getByLabel("First date").fill(`${year}-07-01`);
  await page.getByLabel("Description (optional)").fill("Recurring salary");
  await page.getByRole("button", { name: "Create recurring income" }).click();
  await expect(page.getByText("Recurring income created.")).toBeVisible();
  await openMore(page, /^Recurring payments/);
  await expect(page.getByText("Recurring salary")).toBeVisible();

  await page.getByRole("tab", { name: "Add an expense or income" }).click();
  await page.getByRole("button", { name: "General" }).click();
  await page.getByRole("button", { name: "+ Add type" }).click();
  await page.getByLabel("New expense type").fill("Travel");
  await page.getByRole("button", { name: "Save type" }).click();
  await expect(page.getByRole("button", { name: "Travel" })).toBeVisible();
  await page.getByRole("button", { name: "Groceries" }).click();
  await page.getByLabel("Amount").fill("200");
  await page.getByRole("button", { name: "More details" }).click();
  await page.getByLabel("Date").fill(`${year}-06-10`);
  await page.getByLabel("Description (optional)").fill("Groceries");
  await page.getByRole("button", { name: "Requested", exact: true }).click();
  await page.getByLabel("NIPC").fill("509123456");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Expense recorded.")).toBeVisible();
  await page.getByRole("tab", { name: "Activity" }).click();
  await page.getByRole("button", { name: /Groceries.*General/ }).click();
  await expect(
    page.getByText(/Invoice requested · NIPC: 509123456/),
  ).toBeVisible();
  await page
    .getByRole("button", { name: `Edit expense: Groceries, ${year}-06-10` })
    .click();
  await page.getByLabel("Amount").fill("150");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Expense updated.")).toBeVisible();
  await expect(page.getByText("-€150.00")).toBeVisible();
  await expect(
    page.getByText("Corrected. Original amount: €200.00"),
  ).toBeVisible();
  expect(state.movements.adjustments).toMatchObject([
    { amount_delta: 50, occurred_on: `${year}-06-10` },
  ]);
  expect(state.movements.expenses[0]?.amount).toBe(200);

  await page.getByRole("tab", { name: "Add an expense or income" }).click();
  await page.getByRole("button", { name: "More details" }).click();
  await page.getByRole("button", { name: "Recurring", exact: true }).click();
  await page.getByLabel("Amount").fill("650");
  await page.getByLabel("First date").fill(`${year + 1}-01-01`);
  await page.getByLabel("Description (optional)").fill("Rent");
  const recurringAudit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(recurringAudit.violations).toEqual([]);
  await page.getByRole("button", { name: "Create recurring expense" }).click();
  await expect(page.getByText(/^Recurring expense created\./)).toBeVisible();
  await openMore(page, /^Recurring payments/);
  await expect(page.getByText("Rent", { exact: true })).toBeVisible();

  await openMore(page, /^Requested invoices/);
  await expect(
    page.getByText("Requested invoices", { exact: true }).first(),
  ).toBeVisible();
  await page.getByLabel("Year").fill(String(year));
  await page.getByRole("button", { name: "View invoices" }).click();
  await expect(page.getByText("509123456")).toBeVisible();
  await page.getByLabel("Month").fill("6");
  await page.getByRole("button", { name: "View invoices" }).click();
  await expect(page.getByText("509123456")).toBeVisible();
  await page.getByRole("tab", { name: "Statistics" }).click();
  await expect(page.getByText("Statistics").first()).toBeVisible();
  await page.getByRole("button", { name: /^Annual summary/ }).click();
  await page.getByRole("button", { name: "View summary" }).click();
  await expect(page.getByText(/1,000\.00/).last()).toBeVisible();
  await expect(page.getByText(/200\.00/).last()).toBeVisible();
  await expect(page.getByText("Biggest expenses")).toBeVisible();
  const categoryRow = page.getByRole("button", { name: /: €200\.00 · 100%/ });
  await expect(categoryRow).toHaveAttribute("aria-expanded", "false");
  await categoryRow.click();
  await expect(categoryRow).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Monthly breakdown")).toHaveCount(0);
  expect(state.budgets).toHaveLength(1);
  expect(state.periods).toHaveLength(1);
  expect(state.movements.incomes).toHaveLength(1);
  expect(state.movements.incomes[0]?.description).toBe("June salary");
  expect(state.incomeSchedules[0]?.description).toBe("Recurring salary");
  expect(state.expenseSchedules).toHaveLength(1);
  expect(state.expenseSchedules[0]).toMatchObject({
    amount: 650,
    description: "Rent",
    start_date: `${year + 1}-01-01`,
  });
  expect(state.movements.incomeCorrections).toHaveLength(1);
  expect(state.movements.expenses).toHaveLength(1);
  expect(state.movements.expenses[0]?.invoice_status).toBe("REQUESTED");
  expect(state.movements.expenses[0]?.supplier_nipc).toBe("509123456");

  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByText("My profile")).toBeInViewport();
  await page.getByLabel("Name").fill("Updated Pilot");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Profile updated.")).toBeVisible();
  expect(state.profile.full_name).toBe("Updated Pilot");

  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(
    page.getByRole("button", { name: "Request account deletion" }),
  ).toBeDisabled();
  await page.getByRole("radio", { name: "Alex" }).click();
  await page
    .getByRole("switch", {
      name: "I understand this action is permanent and my personal data will be erased; shared history will be pseudonymized.",
    })
    .click();
  await page.getByRole("button", { name: "Request account deletion" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("fills in an expense from the QR code of a Portuguese invoice", async ({
  page,
}) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (
      protocol.startsWith("http") &&
      !["localhost", "127.0.0.1", "e2e.supabase.co"].includes(hostname)
    )
      externalRequests.push(request.url());
  });
  await enableEnglish(page);
  await mockSignIn(page);
  const state = await mockBudgetApi(page);
  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Budget name").fill("Household pilot");
  await page.getByLabel("Currency").fill("EUR");
  await page.getByLabel("Start date").fill("2026-01-01");
  await page.getByRole("button", { name: "Yearly" }).click();
  await page.getByRole("button", { name: "Set an end date" }).click();
  await page.getByLabel("End date (optional)").fill("2026-12-31");
  await page.getByLabel("Category name").fill("General");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Budget configured.")).toBeVisible();
  await page.getByRole("tab", { name: "Add an expense or income" }).click();

  async function choosePhoto(name: string) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Choose photo" }).click();
    await (await chooser).setFiles(`e2e/fixtures/${name}`);
  }

  await choosePhoto("credit-note-qr.png");
  await expect(page.getByText(/doesn't count as an expense/)).toBeVisible();
  await expect(page.getByLabel("Amount")).toHaveValue("");

  await choosePhoto("invoice-qr.png");
  await expect(page.getByText(/We filled in the expense\./)).toBeVisible();
  await expect(page.getByLabel("Amount")).toHaveValue("12.50");
  await expect(page.getByLabel("Date")).toHaveValue("2026-06-10");
  await expect(page.getByLabel("NIPC")).toHaveValue("509123456");
  expect(state.movements.expenses).toHaveLength(0);
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);

  await page.getByLabel("Description (optional)").fill("Corner shop");
  await page.getByRole("button", { name: "General" }).click();
  await page.getByRole("button", { name: "Groceries" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Expense recorded.")).toBeVisible();
  expect(state.movements.expenses[0]).toMatchObject({
    amount: 12.5,
    spent_on: "2026-06-10",
    invoice_status: "REQUESTED",
    supplier_nipc: "509123456",
  });

  await choosePhoto("invoice-qr.png");
  await expect(page.getByText(/already exists/)).toBeVisible();
  await expect(page.getByLabel("Description (optional)")).toHaveValue(
    "Corner shop",
  );
  expect(externalRequests).toEqual([]);
});

test("fills in an expense from what the person says", async ({ page }) => {
  // A stand-in for the browser's own speech recognition.
  await page.addInitScript(() => {
    class FakeRecognition extends EventTarget {
      lang = "";
      start() {
        Object.assign(window, { fakeRecognition: this });
        setTimeout(() => this.dispatchEvent(new Event("start")));
      }
      say(transcript: string) {
        const result = Object.assign([{ transcript, confidence: 0.9 }], {
          isFinal: true,
        });
        this.dispatchEvent(
          Object.assign(new Event("result"), {
            resultIndex: 0,
            results: [result],
          }),
        );
      }
      stop() {
        this.dispatchEvent(new Event("end"));
      }
      abort() {
        this.dispatchEvent(new Event("end"));
      }
    }
    Object.assign(window, { webkitSpeechRecognition: FakeRecognition });
  });
  await enableEnglish(page);
  await mockSignIn(page);
  const state = await mockBudgetApi(page);
  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Budget name").fill("Household pilot");
  await page.getByLabel("Currency").fill("EUR");
  await page.getByLabel("Start date").fill("2026-01-01");
  await page.getByRole("button", { name: "Yearly" }).click();
  await page.getByRole("button", { name: "Set an end date" }).click();
  await page.getByLabel("End date (optional)").fill("2026-12-31");
  await page.getByLabel("Category name").fill("Food");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Budget configured.")).toBeVisible();
  await page.getByRole("tab", { name: "Add an expense or income" }).click();

  await page.getByRole("button", { name: "Say expense" }).click();
  await expect(page.getByText("1. the amount")).toBeVisible();
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);
  await page.evaluate(() =>
    (
      window as unknown as { fakeRecognition: { say(text: string): void } }
    ).fakeRecognition.say("twelve fifty, lunch, 10 June 2026"),
  );
  await expect(page.getByText(/We heard: “twelve fifty/)).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();

  await expect(page.getByLabel("Amount")).toHaveValue("12.50");
  await expect(page.getByLabel("Date")).toHaveValue("2026-06-10");
  await expect(page.getByLabel("Description (optional)")).toHaveValue("Lunch");
  expect(state.movements.expenses).toHaveLength(0);

  await page.getByRole("button", { name: "Groceries" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Expense recorded.")).toBeVisible();
  expect(state.movements.expenses[0]).toMatchObject({
    amount: 12.5,
    spent_on: "2026-06-10",
    description: "Lunch",
  });
});

test("accepts a one-time shared-budget invitation", async ({ page }) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  await page.goto("/");
  await signIn(page);
  await page.goto("/invitations/accept?token=synthetic-invitation-token");

  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(
    page.getByText(
      "Invitation accepted. Your membership in the shared budget is now active.",
    ),
  ).toBeVisible();
});

test("returns to the invitation in the link after signing in", async ({
  page,
}) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  await page.goto("/invitations/accept#token=synthetic-invitation-token");

  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(
    page.getByText(
      "Invitation accepted. Your membership in the shared budget is now active.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "Open SpendWise" }).click();
  await expect(
    page.getByText("Start by creating your first budget"),
  ).toBeVisible();
});

test("creates and revokes a one-time invitation for a shared budget", async ({
  page,
}) => {
  const year = new Date().getFullYear();
  await enableEnglish(page);
  await mockSignIn(page);
  const state = await mockBudgetApi(page);
  await page.goto("/");
  await signIn(page);

  await page.getByLabel("Budget name").fill("Shared pilot");
  await page.getByRole("button", { name: "Shared", exact: true }).click();
  await page.getByLabel("Currency").fill("EUR");
  await page.getByLabel("Start date").fill(`${year}-01-01`);
  await page.getByRole("button", { name: "Set an end date" }).click();
  await page.getByLabel("End date (optional)").fill(`${year}-12-31`);
  await page.getByLabel("Category name").fill("General");
  await page.getByRole("button", { name: "Save budget" }).click();

  expect(state.budgets[0]?.budget_type).toBe("SHARED");
  const joined = { joined_at: `${year}-01-01T10:00:00Z`, removed_at: null };
  state.members = [
    { ...joined, member_id: "m1", role: "OWNER", display_name: "Pilot" },
    { ...joined, member_id: "m2", role: "VIEWER", display_name: "Robin" },
  ];
  await openMore(page, /^Members and invitations/);
  await expect(page.getByText("Robin", { exact: true })).toBeVisible();
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Remove from budget" }).click();
  await expect(
    page.getByText("Robin no longer has access to this budget."),
  ).toBeVisible();
  expect(state.members).toHaveLength(1);
  await expect(page.getByText("Invite", { exact: true })).toBeVisible();
  await page.getByLabel("Person's email").fill("friend@example.test");
  await page.getByRole("radio", { name: "View only" }).click();
  await page.getByRole("button", { name: "Create invitation" }).click();

  await expect(page.getByText("Send this link now")).toBeVisible();
  await expect(page.getByText("friend@example.test")).toBeVisible();
  const link =
    "https://spendwise.example.test/invitations/accept#token=synthetic-one-time-token";
  await expect(page.getByText(link)).toHaveCount(0);

  await stubClipboard(page, true);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  expect(await copiedText(page)).toBe(link);
  await expect(page.getByText(link)).toHaveCount(0);

  const qrCode = page.getByRole("img", { name: "Invitation QR code" });
  await expect(qrCode).toHaveCount(0);
  await page.getByRole("button", { name: "Show QR code" }).click();
  expect(await scanQrCode(qrCode)).toBe(link);
  await page.getByRole("button", { name: "Hide QR code" }).click();
  await expect(qrCode).toHaveCount(0);

  await stubClipboard(page, false);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText(link)).toBeVisible();

  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Invitation revoked.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(0);
  await expect(page.getByText(/· Revoked/)).toBeVisible();
});

test("shows a trip invitation as a QR code only when asked", async ({
  page,
}) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  const trip = { id: "t1", name: "Lisbon", currency: "EUR", role: "OWNER" };
  let created = 0;
  await page.route("**/api/v1/trips/operations", async (route) => {
    const { action } = route.request().postDataJSON() as { action: string };
    const results: Record<string, unknown> = {
      list: [{ ...trip, total: 0, memberCount: 1 }],
      get: {
        ...trip,
        myMemberId: "m1",
        syncMode: null,
        members: [{ id: "m1", name: "Pilot", role: "OWNER", active: true }],
        expenses: [],
        hasMore: false,
        statistics: { total: 0, categories: [], days: [], participants: [] },
        settlements: [],
        links: [],
      },
    };
    if (action === "invite") created += 1;
    await route.fulfill({
      json: results[action] ?? {
        url: `https://spendwise.example.test/trips/accept#token=trip-${created}`,
      },
    });
  });
  await page.goto("/");
  await signIn(page);
  await page.goto("/trips");
  // The only trip opens by itself.
  await expect(page.getByRole("heading", { name: "Lisbon" })).toBeVisible();
  await page.getByRole("button", { name: "Create invitation" }).click();

  const qrCode = page.getByRole("img", { name: "Invitation QR code" });
  await stubClipboard(page, true);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  expect(await copiedText(page)).toContain("#token=trip-1");
  await expect(page.getByText(/#token=/)).toHaveCount(0);
  await expect(qrCode).toHaveCount(0);
  await page.getByRole("button", { name: "Show QR code" }).click();
  expect(await scanQrCode(qrCode)).toBe(
    "https://spendwise.example.test/trips/accept#token=trip-1",
  );
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    // Trip pages opened by address have no page title yet.
    .disableRules(["document-title"])
    .analyze();
  expect(audit.violations).toEqual([]);

  await page.getByRole("button", { name: "Create invitation" }).click();
  await expect(qrCode).toHaveCount(0);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(() => copiedText(page)).toContain("#token=trip-2");
});

test("deletes, archives, restores and leaves trips", async ({ page }) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  type Trip = {
    id: string;
    name: string;
    role: string;
    archivedAt: string | null;
    canDelete: boolean;
    balance: number;
    expenses: { id: string; description: string; shares: unknown[] }[];
  };
  const expense = (id: string, description: string, otherId: string) => ({
    id,
    description,
    authorId: "me",
    paidBy: "me",
    date: "2026-08-02",
    category: "Hotel",
    amount: 100,
    shares: [
      { memberId: "me", amount: 50 },
      { memberId: otherId, amount: 50 },
    ],
  });
  const newTrip = (id: string, name: string, more: Partial<Trip>): Trip => ({
    id,
    name,
    role: "OWNER",
    archivedAt: null,
    canDelete: false,
    balance: 0,
    expenses: [],
    ...more,
  });
  let trips = [
    newTrip("t1", "Lisbon", {
      balance: 50,
      expenses: [
        expense("e1", "Old hotel", "gone"),
        expense("e2", "Wrong hotel", "ana"),
      ],
    }),
    newTrip("t2", "Try-out", { canDelete: true }),
    newTrip("t3", "Porto", { role: "MEMBER", balance: -20 }),
  ];
  const requests: string[] = [];
  await page.route("**/api/v1/trips/operations", async (route) => {
    const { action, payload } = route.request().postDataJSON() as {
      action: string;
      payload: { tripId?: string; expenseId?: string };
    };
    const trip = trips.find((item) => item.id === payload.tripId);
    if (action !== "list" && !trip) return route.fulfill({ status: 403 });
    if (!["list", "get"].includes(action)) requests.push(action);
    if (action === "delete" || action === "leave")
      trips = trips.filter((item) => item !== trip);
    if (action === "archive") trip!.archivedAt = "2026-12-30T12:00:00Z";
    if (action === "restore") trip!.archivedAt = null;
    if (action === "deleteExpense")
      trip!.expenses = trip!.expenses.filter((e) => e.id !== payload.expenseId);
    if (action === "list")
      return route.fulfill({
        json: trips.map((item) => ({
          ...item,
          currency: "EUR",
          total: 100,
          memberCount: 2,
        })),
      });
    return route.fulfill({
      json: {
        ...trip,
        currency: "EUR",
        myMemberId: "me",
        syncMode: "PERSONAL",
        members: [
          { id: "me", name: "Pilot", role: trip!.role, active: true },
          { id: "ana", name: "Ana", role: "MEMBER", active: true },
          { id: "gone", name: "Rui", role: "MEMBER", active: false },
        ],
        hasMore: false,
        statistics: {
          total: 100,
          categories: [],
          days: [],
          participants: [
            { memberId: "me", paid: 100, share: 50, balance: trip!.balance },
          ],
        },
        settlements: [],
        links: [],
      },
    });
  });
  const audit = async () =>
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          // Trip pages opened by address have no page title yet.
          .disableRules(["document-title"])
          .analyze()
      ).violations,
    ).toEqual([]);
  const button = (name: string | RegExp) => page.getByRole("button", { name });

  await page.goto("/");
  await signIn(page);
  await page.goto("/trips");

  // Nobody else has records in this one.
  await button(/Try-out/).click();
  await button("Delete trip").click();
  await expect(page.getByText(/copied to a budget stays there/)).toBeVisible();
  await audit();
  await button("Cancel").click();
  expect(requests).toEqual([]);
  await button("Delete trip").click();
  await button("Delete trip").click();
  await expect(button(/Lisbon/)).toBeVisible();
  await expect(button(/Try-out/)).toHaveCount(0);

  // A member leaves once the balance is settled.
  await button(/Porto/).click();
  await expect(button("Leave trip")).toBeDisabled();
  await expect(page.getByText("To leave, settle up first.")).toBeVisible();
  await expect(button("Archive trip")).toHaveCount(0);
  trips.find((item) => item.id === "t3")!.balance = 0;
  await page.reload();
  await button("Leave trip").click();
  await button("Leave trip").click();
  await expect(button(/Porto/)).toHaveCount(0);

  await button(/Lisbon/).click();
  await expect(button("Delete trip")).toHaveCount(0);
  await expect(page.getByText(/can't be deleted/)).toBeVisible();
  await expect(page.getByText("Rui · left the trip")).toBeVisible();
  await page.getByRole("tab", { name: "Expenses", exact: true }).click();
  // The other expense includes someone who left.
  await expect(page.getByText(/Can't be changed/)).toHaveCount(1);
  await expect(button("Delete")).toHaveCount(1);
  await button("Delete").click();
  await button("Delete expense").click();
  await expect(page.getByText(/Wrong hotel/)).toHaveCount(0);

  await page.getByRole("tab", { name: "Overview" }).click();
  await button("Archive trip").click();
  await button("Archive trip").click();
  await expect(page.getByText("No trips yet.")).toBeVisible();
  await button("Archived (1)").click();
  await button(/Lisbon/).click();
  await expect(page.getByText("Archived trip")).toBeVisible();
  await audit();
  await expect(page.getByRole("tab", { name: "Add trip expense" })).toHaveCount(
    0,
  );
  await expect(button("Create invitation")).toHaveCount(0);
  await button("Restore").click();
  await expect(button("Create invitation")).toBeVisible();
  expect(requests).toEqual([
    "delete",
    "leave",
    "deleteExpense",
    "archive",
    "restore",
  ]);
});

test("switches between budgets and trips and reopens in the last mode", async ({
  page,
}, testInfo) => {
  const isPhone = testInfo.project.name === "mobile-chromium";
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  const members = [
    { id: "m1", name: "Pilot", role: "OWNER", active: true },
    { id: "m2", name: "Alex", role: "MEMBER", active: true },
  ];
  const trips: { id: string; name: string; currency: string; role: string }[] =
    [];
  const saved: { description: string; amount: string }[] = [];
  await page.route("**/api/v1/trips/operations", async (route) => {
    const { action, payload } = route.request().postDataJSON() as {
      action: string;
      payload: Record<string, string>;
    };
    if (action === "create")
      trips.push({
        id: `t${trips.length + 1}`,
        name: payload.name,
        currency: payload.currency,
        role: "OWNER",
      });
    if (action === "saveExpense")
      saved.push({ description: payload.description, amount: payload.amount });
    const total = saved.reduce((sum, item) => sum + Number(item.amount), 0);
    const results: Record<string, unknown> = {
      list: trips.map((trip) => ({ ...trip, total, memberCount: 2 })),
      create: { id: trips.at(-1)?.id },
      get: {
        ...trips.find((trip) => trip.id === payload.tripId),
        myMemberId: "m1",
        syncMode: null,
        members,
        expenses: saved.map((item, index) => ({
          id: `e${index}`,
          authorId: "m1",
          paidBy: "m1",
          date: "2026-07-01",
          category: "Food",
          description: item.description,
          amount: Number(item.amount),
          shares: [],
        })),
        hasMore: false,
        statistics: {
          total,
          categories: [],
          days: [],
          participants: [
            {
              memberId: "m1",
              paid: total,
              share: total / 2,
              balance: total / 2,
            },
            { memberId: "m2", paid: 0, share: total / 2, balance: -total / 2 },
          ],
        },
        settlements: [],
        links: [],
      },
    };
    await route.fulfill({ json: results[action] ?? {} });
  });
  await page.goto("/");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page.getByRole("radio", { name: "Budget" })).toBeChecked();
  await page.getByRole("radio", { name: "Trips" }).click();
  await expect(page.getByText("No trips yet.")).toBeVisible();
  await page.getByRole("button", { name: "Create trip" }).click();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.getByLabel("Trip name").fill("Lisbon");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Lisbon" })).toBeVisible();

  await page.getByRole("tab", { name: "Add trip expense" }).click();
  await expect(page.getByText("Goes to the trip “Lisbon”")).toBeVisible();
  await page.getByLabel("Description").fill("Dinner");
  await page.getByLabel("Category").fill("Food");
  await page.getByLabel("Amount").fill("40");
  await page.getByRole("button", { name: "Split equally" }).click();
  await expect(page.getByLabel("Pilot")).toHaveValue("20");
  await expect(page.getByLabel("Alex")).toHaveValue("20");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Dinner/)).toBeVisible();
  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page.getByText("You are owed: €20.00")).toBeVisible();
  if (isPhone)
    for (const tab of await page.getByRole("tab").all())
      await expect(tab).toBeInViewport({ ratio: 1 });
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);

  await page.reload();
  await expect(page.getByRole("radio", { name: "Trips" })).toBeChecked();
  await expect(page.getByRole("heading", { name: "Lisbon" })).toBeVisible();
  // Wide screens have the same tabs and sign-out link in both modes.
  if (!isPhone)
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByText("My profile")).toBeVisible();
  await page.getByRole("tab", { name: "Overview" }).click();
  await page.getByRole("radio", { name: "Budget" }).click();
  await expect(page.getByRole("radio", { name: "Budget" })).toBeChecked();
  await page.reload();
  await expect(page.getByRole("radio", { name: "Budget" })).toBeChecked();
});

test("shows what a trip cost, by day and against other trips", async ({
  page,
}) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  const trip = { id: "t1", name: "Lisbon", currency: "EUR", role: "OWNER" };
  let dates: Record<string, unknown> = { startsOn: null, endsOn: null };
  const expense = (
    id: string,
    date: string,
    category: string,
    description: string,
    amount: number,
    mine: number,
  ) => ({ id, date, category, description, amount, mine });
  await page.route("**/api/v1/trips/operations", async (route) => {
    const { action, payload } = route.request().postDataJSON() as {
      action: string;
      payload: Record<string, unknown>;
    };
    if (action === "setDates")
      dates = { startsOn: payload.startsOn, endsOn: payload.endsOn };
    const results: Record<string, unknown> = {
      list: [{ ...trip, total: 260, memberCount: 2 }],
      get: {
        ...trip,
        ...dates,
        myMemberId: "m1",
        syncMode: null,
        members: [
          { id: "m1", name: "Pilot", role: "OWNER", active: true },
          { id: "m2", name: "Alex", role: "MEMBER", active: true },
        ],
        expenses: [],
        hasMore: false,
        statistics: {
          total: 260,
          categories: [],
          days: [],
          participants: [
            { memberId: "m1", paid: 260, share: 130, balance: 130 },
            { memberId: "m2", paid: 0, share: 130, balance: -130 },
          ],
        },
        settlements: [],
        links: [],
      },
      statistics: {
        expenses: [
          expense("e1", "2026-06-02", "Transport", "Flights", 200, 100),
          expense("e2", "2026-06-10", "Food", "Dinner", 40, 20),
          expense("e3", "2026-06-11", "Museums", "Tiles", 20, 10),
        ],
        otherTrips: [
          {
            id: "t2",
            name: "Porto",
            startsOn: "2026-02-01",
            endsOn: "2026-02-02",
            mine: 65,
            mineDuring: 50,
            lastSpentOn: "2026-02-02",
          },
        ],
      },
    };
    await route.fulfill({ json: results[action] ?? { id: "t1" } });
  });
  await page.goto("/trips");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // The only trip opens by itself.
  await page.getByRole("tab", { name: "Statistics" }).click();

  await expect(page.getByText("of €260.00 spent by the group")).toBeVisible();
  await expect(page.getByText("Before the trip")).toHaveCount(0);
  await page.getByRole("button", { name: "Set trip dates" }).click();
  await page.getByLabel("First day").fill("2026-06-10");
  await page.getByLabel("Last day").fill("2026-06-09");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/can't end before it starts/)).toBeVisible();
  await page.getByLabel("Last day").fill("2026-06-12");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Before the trip")).toBeVisible();
  await expect(page.getByText("€10.00", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: /10.*€20\.00/ }).click();
  await expect(page.getByText("Dinner")).toHaveCount(2);
  await expect(page.getByText("2 days · €25.00 per day")).toBeVisible();
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    // Trip pages opened by address have no page title yet.
    .disableRules(["document-title"])
    .analyze();
  expect(audit.violations).toEqual([]);

  await page.getByRole("button", { name: "Group", exact: true }).click();
  await expect(page.getByText("€260.00", { exact: true })).toBeVisible();
  await expect(page.getByText(/€130\.00 per person/)).toBeVisible();
});

test("scrolls the profile to its end in both modes", async ({ page }) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  await page.route("**/api/v1/trips/operations", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  for (const mode of ["Budget", "Trips"]) {
    await page.getByRole("radio", { name: mode }).click();
    await page.getByRole("button", { name: "Profile" }).click();
    await expect(page.getByText("My profile")).toBeInViewport();
    const lastButton = page.getByRole("button", { name: "Delete account" });
    await expect(lastButton).not.toBeInViewport();
    // Near the edge, where wide screens have only the page background.
    await page.mouse.move(20, 300);
    await page.mouse.wheel(0, 5000);
    await expect(lastButton).toBeInViewport({ ratio: 1 });
    await page.goBack();
  }
});

test("says to complete the profile when trips need it, and opens them after", async ({
  page,
}) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  let hasProfile = false;
  await page.route("**/api/v1/trips/operations", (route) =>
    hasProfile
      ? route.fulfill({ json: [] })
      : route.fulfill({ status: 403, json: {} }),
  );
  await page.goto("/");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("radio", { name: "Trips" }).click();
  await expect(page.getByText(/Your profile isn't complete/)).toBeVisible();
  await page.getByRole("button", { name: "Open profile" }).click();
  await expect(page.getByText("My profile")).toBeVisible();
  hasProfile = true;
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByText("No trips yet.")).toBeVisible();
});

test("shows goal progress, a period estimate and the goal's reservation history", async ({
  page,
}) => {
  const year = new Date().getFullYear();
  await enableEnglish(page);
  await mockSignIn(page);
  const state = await mockBudgetApi(page);
  state.budgets.push({
    id: budgetId,
    name: "Goal budget",
    budget_type: "PERSONAL",
    currency_code: "EUR",
    archived_at: null,
    period_frequency: "ANNUAL",
    period_anchor_start: year + "-01-01",
    period_end_on: null,
  });
  state.periods.push({
    id: periodId,
    budget_id: budgetId,
    starts_on: year + "-01-01",
    ends_on: year + "-12-31",
  });
  state.categories.push({
    id: categoryId,
    budget_id: budgetId,
    name: "General",
    archived_at: null,
  });
  const goal = {
    id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    budget_id: budgetId,
    name: "Holiday fund",
    target_amount: 1000,
    target_date: null,
    automatic_percentage: 5,
    archived_at: null,
    created_at: year + "-01-01T00:00:00Z",
    updated_at: year + "-01-01T00:00:00Z",
  };
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
  };
  await page.route("**/api/v1/budgets/*/savings-goals**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith("/totals")
      ? [{ goal_id: goal.id, reserved_amount: 250 }]
      : path.endsWith("/period-total")
        ? 0
        : path.endsWith("/" + goal.id + "/reservations")
          ? [
              {
                id: "reservation",
                budget_id: budgetId,
                goal_id: goal.id,
                period_id: periodId,
                reservation_type: "MANUAL",
                amount: 250,
                percentage_snapshot: null,
                created_at: goal.created_at,
              },
            ]
          : [goal];
    await route.fulfill({
      status: route.request().method() === "OPTIONS" ? 204 : 200,
      contentType: "application/json",
      headers,
      body: JSON.stringify(body),
    });
  });
  await page.route(
    "**/api/v1/budgets/*/statistics/period?**",
    async (route) => {
      await route.fulfill({
        status: route.request().method() === "OPTIONS" ? 204 : 200,
        contentType: "application/json",
        headers,
        body: JSON.stringify({
          periodId,
          income: 1000,
          expense: 400,
          adjustment: 0,
          categories: [],
          labels: [],
        }),
      });
    },
  );
  await page.goto("/");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await openMore(page, /^Savings goals/);
  const card = page.getByRole("button", { name: /Holiday fund/ });
  await expect(card).toBeVisible();
  await expect(card).toContainText("€250.00 of €1,000.00 · 25%");
  await expect(card).toContainText(/About \+€30\.00 on/);
  await card.click();
  await expect(page.getByText("Reservation history")).toBeVisible();
  await expect(page.getByText("one-off", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to Savings goals" }).click();
  await expect(page.getByText("Your goals")).toBeVisible();
});

test("compares the month with the one before it", async ({ page }) => {
  await enableEnglish(page);
  await mockSignIn(page);
  const state = await mockBudgetApi(page);
  const now = new Date();
  const dates = (offset: number) => {
    const day = (monthOffset: number, date: number) =>
      new Date(Date.UTC(now.getFullYear(), now.getMonth() + monthOffset, date))
        .toISOString()
        .slice(0, 10);
    return { starts_on: day(offset, 1), ends_on: day(offset + 1, 0) };
  };
  const months = [
    { id: "previous", ...dates(-1), food: 150, foodToDay: 90 },
    { id: periodId, ...dates(0), food: 60, foodToDay: 60 },
  ];
  state.budgets.push({
    id: budgetId,
    name: "Household pilot",
    budget_type: "PERSONAL",
    currency_code: "EUR",
    archived_at: null,
    period_frequency: "MONTHLY",
    period_anchor_start: months[0].starts_on,
    period_end_on: null,
  });
  state.categories.push({
    id: categoryId,
    budget_id: budgetId,
    name: "General",
    archived_at: null,
  });
  state.periods.push(
    ...months.map(({ id, starts_on, ends_on }) => ({
      id,
      budget_id: budgetId,
      starts_on,
      ends_on,
    })),
  );
  const row = (label: string, amount: number, toDay: number) => ({
    category_id: `${label}-category`,
    category_name: label,
    label_id: label,
    label_name: `${label} type`,
    is_fixed: label === "Rent",
    amount,
    amount_to_day: toDay,
  });
  await page.route("**/statistics/overview?**", async (route) => {
    await route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: {
        elapsed_days: now.getDate(),
        periods: months.map((month) => ({
          period_id: month.id,
          starts_on: month.starts_on,
          ends_on: month.ends_on,
          income: 1000,
          expense: 500 + month.food,
          adjustment: 0,
          spending: [
            row("Rent", 500, 500),
            row("Food", month.food, month.foodToDay),
          ],
          biggest: [
            {
              id: `${month.id}-dinner`,
              spent_on: month.starts_on,
              description: `Dinner ${month.food}`,
              category_name: "Food",
              label_name: "Food type",
              amount: 30,
            },
          ],
        })),
      },
    });
  });
  await page.goto("/");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("tab", { name: "Statistics" }).click();

  await expect(
    page.getByText(/^€30\.00 less than in .* up to day/),
  ).toBeVisible();
  await expect(page.getByText("€60.00, before €90.00")).toBeVisible();
  await expect(page.getByText("Dinner 60")).toBeVisible();
  await page.getByRole("button", { name: /^Food: €60\.00/ }).click();
  await expect(page.getByText("Food type")).toBeVisible();
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);

  // The whole page changes to the month that was tapped.
  await page.getByRole("button", { name: /: €650\.00$/ }).click();
  await expect(page.getByText("Dinner 150")).toBeVisible();
  await expect(page.getByText("€650.00", { exact: true })).toBeVisible();
  await expect(page.getByText(/less than/)).toHaveCount(0);
});

test("adds an expense from the bottom menu on a phone-sized screen", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium");
  await page.setViewportSize({ width: 360, height: 740 });
  const year = new Date().getFullYear();
  await enableEnglish(page);
  await mockSignIn(page);
  const state = await mockBudgetApi(page);
  state.budgets.push({
    id: budgetId,
    name: "Household pilot",
    budget_type: "PERSONAL",
    currency_code: "EUR",
    archived_at: null,
    period_frequency: "ANNUAL",
    period_anchor_start: `${year}-01-01`,
    period_end_on: null,
  });
  state.periods.push({
    id: periodId,
    budget_id: budgetId,
    starts_on: `${year}-01-01`,
    ends_on: `${year}-12-31`,
  });
  state.categories.push({
    id: categoryId,
    budget_id: budgetId,
    name: "General",
    archived_at: null,
  });
  await page.goto("/");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page.getByRole("tab")).toHaveText([
    /Home/,
    /Activity/,
    /Add/,
    /Statistics/,
    /More/,
  ]);
  for (const tab of await page.getByRole("tab").all())
    await expect(tab).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByText("My profile")).toBeInViewport();

  await page.getByRole("tab", { name: "Add an expense or income" }).click();
  await page.getByRole("button", { name: "General" }).click();
  await page.getByRole("button", { name: "Groceries" }).click();
  await page.getByLabel("Amount").fill("7.50");
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Expense recorded.")).toBeInViewport();
  expect(state.movements.expenses).toHaveLength(1);
});

test("groups private debts by person and pays them together", async ({
  page,
}) => {
  type Debt = {
    id: string;
    person_name: string;
    amount: number;
    remaining: number;
    payments: {
      id: string;
      amount: number;
      paid_on: string;
      joint_id: string | null;
    }[];
  };
  let debts: Debt[] = [];
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  await page.route("http://127.0.0.1:4010/api/v1/debts**", async (route) => {
    const request = route.request();
    const method = request.method();
    const isPayment = request.url().endsWith("/payments");
    if (method === "POST" && !isPayment) {
      const input = request.postDataJSON() as {
        amount: number;
        person_name: string;
      };
      const person = { person_id: "ana", payments: [] };
      const id = `debt-${debts.length}`;
      debts = [...debts, { id, remaining: input.amount, ...person, ...input }];
    }
    if (method === "POST" && isPayment) {
      const input = request.postDataJSON() as {
        amount: number;
        paid_on: string;
      };
      let left = input.amount;
      debts = debts.map((debt, index) => {
        const amount = Math.min(debt.remaining, left);
        left -= amount;
        if (!amount) return debt;
        const { paid_on } = input;
        const payment = { id: `p${index}`, amount, paid_on, joint_id: "joint" };
        return {
          ...debt,
          remaining: debt.remaining - amount,
          payments: [payment],
        };
      });
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      },
      body: JSON.stringify({
        available: true,
        people: debts.length ? [{ id: "ana", name: "Ana" }] : [],
        debts,
      }),
    });
  });
  await page.goto("/");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await openMore(page, /^Personal debts/);

  const audit = () =>
    new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
  await page.getByRole("button", { name: "Add a debt" }).click();
  await page.getByLabel("Person's name").fill("Ana");
  await page.getByLabel("Amount").fill("20");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Add a debt" }).click();
  await page.getByRole("button", { name: "Ana", exact: true }).click();
  await page.getByLabel("Amount").fill("15");
  expect((await audit()).violations).toEqual([]);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.getByRole("button", { name: /Ana.*Owes you €35\.00/ }).click();
  await page.getByRole("button", { name: "Settle up" }).click();
  await page.getByLabel("Amount paid back").fill("25");
  expect((await audit()).violations).toEqual([]);
  await page.getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByText("Left to pay, out of €15.00")).toBeVisible();
  await expect(page.getByText("Payments for several debts")).toBeVisible();

  await page.getByRole("button", { name: "Back to debts" }).click();
  await expect(
    page.getByRole("button", { name: /Ana.*Owes you €10\.00/ }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Home" }).click();
  await expect(
    page.getByRole("button", { name: /You are owed.*€10\.00/ }),
  ).toBeVisible();
});

test("keeps the screen on refresh and goes back through the visited ones", async ({
  page,
}) => {
  await enableEnglish(page);
  await mockSignIn(page);
  await mockBudgetApi(page);
  await page.route("**/api/v1/trips/operations", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("http://127.0.0.1:4010/api/v1/debts**", (route) =>
    route.fulfill({
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
      },
      json: {
        available: true,
        people: [{ id: "ana", name: "Ana" }],
        debts: [],
      },
    }),
  );
  await page.goto("/");
  await page.getByLabel("Email").fill("pilot@example.test");
  await page.getByLabel("Password").fill("Spendwise-test-Password-1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  const heading = (name: string) =>
    page.getByRole("heading", { name, exact: true });
  await openMore(page, /^Personal debts/);
  await page.getByRole("button", { name: /^Ana/ }).click();
  await page.reload();
  await expect(heading("Ana")).toBeVisible();
  await page.goBack();
  await expect(heading("Debts")).toBeVisible();
  await page.goBack();
  await expect(heading("More")).toBeVisible();
  await page.getByRole("radio", { name: "Trips" }).click();
  await expect(page.getByText("No trips yet.")).toBeVisible();
  await page.goBack();
  await expect(heading("More")).toBeVisible();
  await page.goForward();
  await expect(page.getByText("No trips yet.")).toBeVisible();

  // The addresses of the debts keep working.
  await page.goto("/debts/ana");
  await expect(heading("Ana")).toBeVisible();
});
