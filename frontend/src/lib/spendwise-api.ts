import { getRuntimeConfig } from "@/lib/runtime-config";

export type BudgetType = "PERSONAL" | "SHARED";
export type BudgetRole = "OWNER" | "CONTRIBUTOR" | "VIEWER";
export type BudgetPeriodFrequency =
  | "CUSTOM"
  | "WEEKLY"
  | "FORTNIGHTLY"
  | "MONTHLY"
  | "EVERY_TWO_MONTHS"
  | "QUARTERLY"
  | "EVERY_SIX_MONTHS"
  | "ANNUAL";

export type Budget = {
  id: string;
  name: string;
  budget_type: BudgetType;
  currency_code: string;
  archived_at: string | null;
  period_frequency: BudgetPeriodFrequency;
  period_anchor_start: string | null;
  period_end_on: string | null;
  current_user_role: BudgetRole;
};

export type BudgetPeriod = {
  id: string;
  budget_id: string;
  starts_on: string;
  ends_on: string;
};

export type BudgetCategory = {
  id: string;
  budget_id: string;
  name: string;
  archived_at: string | null;
};

export type ExpenseLabel = {
  id: string;
  budget_id: string;
  category_id: string;
  name: string;
  is_system: boolean;
  created_at: string;
};

export type AllocationSet = {
  id: string;
  budgetId: string;
  version: number;
  status: "DRAFT" | "ACTIVE" | "RETIRED";
  items: { categoryId: string; percentage: number }[];
};

export type IncomeEntry = {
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
};

export type IncomeCorrection = {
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
};

export type ExpenseEntry = {
  id: string;
  period_id: string;
  category_id: string;
  label_id: string;
  label: { name: string; is_system: boolean };
  amount: number;
  /** What the expense is worth after its corrections. */
  corrected_amount?: number;
  spent_on: string;
  description: string | null;
  invoice_status: "NOT_REQUESTED" | "REQUESTED";
  supplier_nipc: string | null;
  recorded_by_member_id?: string;
};

export type ExpenseShare = { member_id: string; amount: number };
export type ExpensePaymentInput = {
  paid_by_member_id: string;
  shares: ExpenseShare[];
};
export type ExpensePayment = ExpensePaymentInput & { expense_id: string };
/** Expenses that are not listed were paid from the shared pot. */
export type ExpensePayments = {
  payments: ExpensePayment[];
  trip_expense_ids: string[];
};
export type SettlementMember = {
  member_id: string;
  display_name: string | null;
  role: BudgetRole;
  active: boolean;
  /** Positive when the others owe this member, negative when this member owes. */
  balance: number;
};
export type SettlementTransfer = {
  from_member_id: string;
  to_member_id: string;
  amount: number;
};
export type BudgetSettlement = {
  /** False while the database does not support balances between members. */
  available: boolean;
  my_member_id: string | null;
  in_use: boolean;
  members: SettlementMember[];
  suggestions: SettlementTransfer[];
  settlements: (SettlementTransfer & {
    id: string;
    recorded_by_member_id: string;
    created_at: string;
    voided_at: string | null;
  })[];
};

export type BudgetMember = {
  member_id: string;
  role: "OWNER" | BudgetInvitationRole;
  joined_at: string;
  removed_at: string | null;
  display_name: string | null;
};

export type BudgetAdjustment = {
  id: string;
  period_id: string;
  category_id: string;
  corrected_expense_entry_id: string | null;
  amount_delta: number;
  reason: string;
  occurred_on: string;
};

export type DebtDirection = "OWED_TO_ME" | "I_OWE";
export type DebtInput = {
  direction: DebtDirection;
  person_name: string;
  currency_code: string;
  amount: number;
  incurred_on: string;
  due_on: string | null;
  note: string | null;
};
export type Debt = DebtInput & {
  id: string;
  /** What is left to pay back. */
  remaining: number;
  person_id: string;
  payments: {
    id: string;
    amount: number;
    paid_on: string;
    /** Shared by payments recorded together, to cover several debts. */
    joint_id: string | null;
  }[];
};
export type DebtPerson = { id: string; name: string };
export type DebtPersonPaymentInput = {
  /** Who still owes, after both sides are weighed up. */
  direction: DebtDirection;
  currency_code: string;
  amount: number;
  paid_on: string;
};
export type DebtList = {
  /** False while the database does not support debts. */
  available: boolean;
  people: DebtPerson[];
  debts: Debt[];
};

export type UserProfile = {
  user_id: string;
  email: string | null;
  full_name: string;
  phone_e164: string | null;
  default_currency: string;
  created_at: string | null;
  updated_at: string | null;
};

export type AccountDeletionOption = {
  budgetId: string;
  budgetName: string;
  transferTargets: { memberId: string; displayName: string | null }[];
};

export type BudgetInvitationRole = "CONTRIBUTOR" | "VIEWER";
export type BudgetInvitation = {
  id: string;
  budget_id: string;
  email: string | null;
  role: BudgetInvitationRole;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
  invitation_link?: string | null;
};

export type IncomeScheduleFrequency = "WEEKLY" | "FORTNIGHTLY" | "MONTHLY";
export type IncomeScheduleStatus =
  "ACTIVE" | "PAUSED" | "CANCELLED" | "COMPLETED";
export type MonthlyShortMonthBehavior = "LAST_DAY" | "SKIP";
export type IncomeSchedule = {
  id: string;
  budget_id: string;
  amount: number;
  description: string | null;
  frequency: IncomeScheduleFrequency;
  monthly_short_month_behavior: MonthlyShortMonthBehavior;
  start_date: string;
  end_date: string | null;
  next_occurrence_on: string;
  status: IncomeScheduleStatus;
};

export type ExpenseSchedule = IncomeSchedule & {
  category_id: string;
  label_id: string;
};

export type SavingsGoal = {
  configuration_effective_on?: string | null;
  id: string;
  budget_id: string;
  name: string;
  target_amount: number | null;
  target_date: string | null;
  automatic_percentage: number | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SavingsReservation = {
  id: string;
  budget_id: string;
  goal_id: string;
  period_id: string;
  reservation_type: "MANUAL" | "AUTOMATIC";
  amount: number;
  percentage_snapshot: number | null;
  created_at: string;
};

export type AnnualStatisticsResponse = {
  year: number;
  income: number;
  expense: number;
  adjustment: number;
  months: {
    month_start: string;
    income_amount: number;
    expense_amount: number;
    adjustment_amount: number;
  }[];
  categories: { category_id: string; amount: number }[];
  labels: {
    category_id: string;
    label_id: string;
    label_name: string;
    amount: number;
  }[];
};

export type PeriodStatisticsResponse = {
  periodId: string;
  income: number;
  expense: number;
  adjustment: number;
  categories: {
    category_id: string;
    allocated_amount: number;
    spent_amount: number;
    adjusted_amount: number;
    balance_amount: number;
  }[];
  labels: {
    category_id: string;
    label_id: string;
    label_name: string;
    amount: number;
  }[];
};

export type StatisticsOverviewPeriod = {
  period_id: string;
  starts_on: string;
  ends_on: string;
  income: number;
  expense: number;
  adjustment: number;
  spending: {
    category_id: string;
    category_name: string;
    label_id: string;
    label_name: string;
    /** Recorded by a recurring expense, such as rent. */
    is_fixed: boolean;
    amount: number;
    /** Only up to the same day of the period as today. */
    amount_to_day: number;
  }[];
  /** The three biggest expenses, without fixed costs. */
  biggest: {
    id: string;
    spent_on: string;
    description: string | null;
    category_name: string;
    label_name: string;
    amount: number;
  }[];
};
/** A period and up to six before it, oldest first. */
export type StatisticsOverview = {
  elapsed_days: number | null;
  periods: StatisticsOverviewPeriod[];
};

export type SavingsGoalTotal = { goal_id: string; reserved_amount: number };

export class SpendWiseApiError extends Error {
  constructor(readonly status: number) {
    super("SpendWise API request failed");
  }
}

function requireApiUrl() {
  const apiUrl = getRuntimeConfig().apiUrl;
  if (!apiUrl) throw new SpendWiseApiError(0);
  return apiUrl;
}

/** Also used by the features that keep their own list of requests. */
export async function request<T>(
  accessToken: string,
  path: string,
  init?: RequestInit,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    let response: Response;
    try {
      response = await fetch(`${requireApiUrl()}/api/v1${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(init?.body ? { "Content-Type": "application/json" } : {}),
          ...init?.headers,
        },
      });
    } catch {
      throw new SpendWiseApiError(0);
    }
    if (!response.ok) throw new SpendWiseApiError(response.status);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function jsonBody(value: unknown): Pick<RequestInit, "method" | "body"> {
  return { method: "POST", body: JSON.stringify(value) };
}

function jsonPutBody(value: unknown): Pick<RequestInit, "method" | "body"> {
  return { method: "PUT", body: JSON.stringify(value) };
}

function movementQuery(periodId: string, offset = 0) {
  const params = new URLSearchParams({
    periodId,
    limit: "20",
    offset: String(offset),
  });
  return `?${params.toString()}`;
}

export type CreateExpenseInput = Pick<
  ExpenseEntry,
  | "period_id"
  | "category_id"
  | "label_id"
  | "amount"
  | "spent_on"
  | "description"
  | "invoice_status"
  | "supplier_nipc"
>;

export const spendwiseApi = {
  getProfile: (token: string) => request<UserProfile>(token, "/me/profile"),
  updateProfile: (
    token: string,
    input: {
      fullName: string;
      phoneE164: string | null;
      defaultCurrency: string;
    },
  ) => request<UserProfile>(token, "/me/profile", jsonPutBody(input)),
  listDebts: (token: string) => request<DebtList>(token, "/debts"),
  createDebt: (token: string, input: DebtInput) =>
    request<DebtList>(token, "/debts", jsonBody(input)),
  updateDebt: (token: string, debtId: string, input: DebtInput) =>
    request<DebtList>(token, `/debts/${debtId}`, jsonPutBody(input)),
  deleteDebt: (token: string, debtId: string) =>
    request<DebtList>(token, `/debts/${debtId}`, { method: "DELETE" }),
  recordDebtPayment: (
    token: string,
    debtId: string,
    input: { amount: number; paid_on: string },
  ) => request<DebtList>(token, `/debts/${debtId}/payments`, jsonBody(input)),
  deleteDebtPayment: (token: string, debtId: string, paymentId: string) =>
    request<DebtList>(token, `/debts/${debtId}/payments/${paymentId}`, {
      method: "DELETE",
    }),
  createDebtPerson: (token: string, name: string) =>
    request<DebtList>(token, "/debts/people", jsonBody({ name })),
  renameDebtPerson: (token: string, personId: string, name: string) =>
    request<DebtList>(
      token,
      `/debts/people/${personId}`,
      jsonPutBody({ name }),
    ),
  deleteDebtPerson: (token: string, personId: string) =>
    request<DebtList>(token, `/debts/people/${personId}`, { method: "DELETE" }),
  recordDebtPersonPayment: (
    token: string,
    personId: string,
    input: DebtPersonPaymentInput,
  ) =>
    request<DebtList>(
      token,
      `/debts/people/${personId}/payments`,
      jsonBody(input),
    ),
  getAccountDeletionOptions: (token: string) =>
    request<AccountDeletionOption[]>(token, "/me/deletion-options"),
  deleteAccount: (
    token: string,
    ownerTransfers: { budgetId: string; targetMemberId: string }[],
  ) => request<void>(token, "/me/deletion", jsonBody({ ownerTransfers })),
  listBudgetInvitations: (token: string, budgetId: string) =>
    request<BudgetInvitation[]>(token, `/budgets/${budgetId}/invitations`),
  createBudgetInvitation: (
    token: string,
    budgetId: string,
    input: { email: string; role: BudgetInvitationRole },
  ) =>
    request<BudgetInvitation>(
      token,
      `/budgets/${budgetId}/invitations`,
      jsonBody(input),
    ),
  revokeBudgetInvitation: (
    token: string,
    budgetId: string,
    invitationId: string,
  ) =>
    request<BudgetInvitation>(
      token,
      `/budgets/${budgetId}/invitations/${invitationId}/revoke`,
      { method: "POST" },
    ),
  listBudgets: (token: string) => request<Budget[]>(token, "/budgets"),
  listSavingsGoals: (token: string, budgetId: string) =>
    request<SavingsGoal[]>(token, `/budgets/${budgetId}/savings-goals`),
  listSavingsReservations: (
    token: string,
    budgetId: string,
    periodId: string,
    offset = 0,
  ) =>
    request<SavingsReservation[]>(
      token,
      `/budgets/${budgetId}/savings-goals/reservations?periodId=${encodeURIComponent(periodId)}&limit=20&offset=${offset}`,
    ),
  listSavingsGoalReservations: (
    token: string,
    budgetId: string,
    goalId: string,
    offset = 0,
  ) =>
    request<SavingsReservation[]>(
      token,
      `/budgets/${budgetId}/savings-goals/${goalId}/reservations?limit=20&offset=${offset}`,
    ),
  listSavingsGoalTotals: (token: string, budgetId: string) =>
    request<SavingsGoalTotal[]>(
      token,
      `/budgets/${budgetId}/savings-goals/totals`,
    ),
  getSavingsPeriodReservationTotal: (
    token: string,
    budgetId: string,
    periodId: string,
  ) =>
    request<number>(
      token,
      `/budgets/${budgetId}/savings-goals/reservations/period-total?periodId=${encodeURIComponent(periodId)}`,
    ),
  getAnnualStatistics: (token: string, budgetId: string, year: number) =>
    request<AnnualStatisticsResponse>(
      token,
      `/budgets/${budgetId}/statistics/annual?year=${year}`,
    ),
  getPeriodStatistics: (token: string, budgetId: string, periodId: string) =>
    request<PeriodStatisticsResponse>(
      token,
      `/budgets/${budgetId}/statistics/period?periodId=${encodeURIComponent(periodId)}`,
    ),
  getStatisticsOverview: (
    token: string,
    budgetId: string,
    periodId: string,
    today: string,
  ) =>
    request<StatisticsOverview>(
      token,
      `/budgets/${budgetId}/statistics/overview?${new URLSearchParams({ periodId, today })}`,
    ),
  createSavingsGoal: (
    token: string,
    budgetId: string,
    input: {
      name: string;
      target_amount: number | null;
      target_date: string | null;
      automatic_percentage: number;
    },
  ) =>
    request<SavingsGoal>(
      token,
      `/budgets/${budgetId}/savings-goals`,
      jsonBody(input),
    ),
  updateSavingsGoal: (
    token: string,
    budgetId: string,
    goalId: string,
    input: {
      name: string;
      target_amount: number | null;
      target_date: string | null;
      automatic_percentage: number;
    },
  ) =>
    request<SavingsGoal>(
      token,
      `/budgets/${budgetId}/savings-goals/${goalId}`,
      { method: "PUT", body: JSON.stringify(input) },
    ),
  setSavingsGoalArchived: (
    token: string,
    budgetId: string,
    goalId: string,
    archived: boolean,
  ) =>
    request<SavingsGoal>(
      token,
      `/budgets/${budgetId}/savings-goals/${goalId}/${archived ? "archive" : "restore"}`,
      { method: "POST" },
    ),
  reserveForSavingsGoal: (
    token: string,
    budgetId: string,
    input: { goal_id: string; period_id: string; amount: number },
  ) =>
    request<SavingsReservation>(
      token,
      `/budgets/${budgetId}/savings-goals/reservations`,
      jsonBody(input),
    ),
  renameBudget: (token: string, budgetId: string, name: string) =>
    request<Budget>(token, `/budgets/${budgetId}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),
  updateBudget: (
    token: string,
    budgetId: string,
    input: {
      name: string;
      periodFrequency: BudgetPeriodFrequency;
      periodAnchorStart: string | null;
      periodEndOn: string | null;
    },
  ) =>
    request<Budget>(token, `/budgets/${budgetId}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: input.name,
        period_frequency: input.periodFrequency,
        period_anchor_start: input.periodAnchorStart,
        period_end_on: input.periodEndOn,
      }),
    }),
  archiveBudget: (token: string, budgetId: string) =>
    request<Budget>(token, `/budgets/${budgetId}/archive`, { method: "POST" }),
  restoreBudget: (token: string, budgetId: string) =>
    request<Budget>(token, `/budgets/${budgetId}/restore`, { method: "POST" }),
  createBudget: (
    token: string,
    input: { name: string; budgetType: BudgetType; currencyCode: string },
  ) => request<Budget>(token, "/budgets", jsonBody(input)),
  listBudgetMembers: (token: string, budgetId: string) =>
    request<BudgetMember[]>(token, `/budgets/${budgetId}/members`),
  changeBudgetMemberRole: (
    token: string,
    budgetId: string,
    memberId: string,
    role: BudgetInvitationRole,
  ) =>
    request<BudgetMember>(
      token,
      `/budgets/${budgetId}/members/${memberId}/role`,
      { ...jsonBody({ role }), method: "PATCH" },
    ),
  removeBudgetMember: (token: string, budgetId: string, memberId: string) =>
    request<BudgetMember>(
      token,
      `/budgets/${budgetId}/members/${memberId}/remove`,
      { method: "POST" },
    ),
  listPeriods: (token: string, budgetId: string) =>
    request<BudgetPeriod[]>(token, `/budgets/${budgetId}/periods`),
  createPeriod: (
    token: string,
    budgetId: string,
    input: { startsOn: string; endsOn: string },
  ) =>
    request<BudgetPeriod>(
      token,
      `/budgets/${budgetId}/periods`,
      jsonBody(input),
    ),
  listCategories: (token: string, budgetId: string) =>
    request<BudgetCategory[]>(token, `/budgets/${budgetId}/categories`),
  createCategory: (token: string, budgetId: string, name: string) =>
    request<BudgetCategory>(
      token,
      `/budgets/${budgetId}/categories`,
      jsonBody({ name }),
    ),
  listExpenseLabels: (token: string, budgetId: string, categoryId: string) =>
    request<ExpenseLabel[]>(
      token,
      `/budgets/${budgetId}/categories/${categoryId}/expense-labels`,
    ),
  createExpenseLabel: (
    token: string,
    budgetId: string,
    categoryId: string,
    name: string,
  ) =>
    request<ExpenseLabel>(
      token,
      `/budgets/${budgetId}/categories/${categoryId}/expense-labels`,
      jsonBody({ name }),
    ),
  renameCategory: (
    token: string,
    budgetId: string,
    categoryId: string,
    name: string,
  ) =>
    request<BudgetCategory>(
      token,
      `/budgets/${budgetId}/categories/${categoryId}`,
      { method: "PATCH", body: JSON.stringify({ name }) },
    ),
  archiveCategory: (token: string, budgetId: string, categoryId: string) =>
    request<BudgetCategory>(
      token,
      `/budgets/${budgetId}/categories/${categoryId}/archive`,
      { method: "POST" },
    ),
  listAllocationSets: (token: string, budgetId: string) =>
    request<AllocationSet[]>(token, `/budgets/${budgetId}/allocation-sets`),
  createAllocationSet: (
    token: string,
    budgetId: string,
    items: { categoryId: string; percentage: number }[],
  ) =>
    request<AllocationSet>(
      token,
      `/budgets/${budgetId}/allocation-sets`,
      jsonBody({ items }),
    ),
  activateAllocationSet: (token: string, budgetId: string, setId: string) =>
    request<AllocationSet>(
      token,
      `/budgets/${budgetId}/allocation-sets/${setId}/activate`,
      { method: "POST" },
    ),
  listIncomes: (
    token: string,
    budgetId: string,
    periodId: string,
    offset = 0,
  ) =>
    request<IncomeEntry[]>(
      token,
      `/budgets/${budgetId}/incomes${movementQuery(periodId, offset)}`,
    ),
  createIncome: (
    token: string,
    budgetId: string,
    input: {
      period_id: string;
      amount: number;
      occurred_on: string;
      description: string | null;
    },
  ) =>
    request<IncomeEntry>(
      token,
      `/budgets/${budgetId}/incomes`,
      jsonBody(input),
    ),
  listIncomeCorrections: (
    token: string,
    budgetId: string,
    periodId: string,
    offset = 0,
  ) =>
    request<IncomeCorrection[]>(
      token,
      `/budgets/${budgetId}/income-corrections${movementQuery(periodId, offset)}`,
    ),
  createIncomeCorrection: (
    token: string,
    budgetId: string,
    incomeEntryId: string,
    input: {
      period_id: string;
      amount_delta: number;
      occurred_on: string;
      reason: string;
    },
  ) =>
    request<IncomeCorrection>(
      token,
      `/budgets/${budgetId}/incomes/${incomeEntryId}/corrections`,
      jsonBody(input),
    ),
  listIncomeSchedules: (token: string, budgetId: string, offset = 0) =>
    request<IncomeSchedule[]>(
      token,
      `/budgets/${budgetId}/income-schedules?limit=20&offset=${offset}`,
    ),
  createIncomeSchedule: (
    token: string,
    budgetId: string,
    input: {
      amount: number;
      frequency: IncomeScheduleFrequency;
      monthlyShortMonthBehavior: MonthlyShortMonthBehavior;
      startDate: string;
      endDate: string | null;
      description: string | null;
    },
  ) =>
    request<IncomeSchedule>(
      token,
      `/budgets/${budgetId}/income-schedules`,
      jsonBody(input),
    ),
  updateIncomeSchedule: (
    token: string,
    budgetId: string,
    scheduleId: string,
    status: Exclude<IncomeScheduleStatus, "COMPLETED">,
  ) =>
    request<IncomeSchedule>(
      token,
      `/budgets/${budgetId}/income-schedules/${scheduleId}`,
      { method: "PATCH", body: JSON.stringify({ status }) },
    ),
  listExpenseSchedules: (token: string, budgetId: string, offset = 0) =>
    request<ExpenseSchedule[]>(
      token,
      `/budgets/${budgetId}/expense-schedules?limit=20&offset=${offset}`,
    ),
  createExpenseSchedule: (
    token: string,
    budgetId: string,
    input: {
      categoryId: string;
      labelId: string;
      amount: number;
      frequency: IncomeScheduleFrequency;
      monthlyShortMonthBehavior: MonthlyShortMonthBehavior;
      startDate: string;
      endDate: string | null;
      description: string | null;
    },
  ) =>
    request<ExpenseSchedule>(
      token,
      `/budgets/${budgetId}/expense-schedules`,
      jsonBody(input),
    ),
  updateExpenseSchedule: (
    token: string,
    budgetId: string,
    scheduleId: string,
    status: Exclude<IncomeScheduleStatus, "COMPLETED">,
  ) =>
    request<ExpenseSchedule>(
      token,
      `/budgets/${budgetId}/expense-schedules/${scheduleId}`,
      { method: "PATCH", body: JSON.stringify({ status }) },
    ),
  listExpenses: (
    token: string,
    budgetId: string,
    periodId: string,
    offset = 0,
  ) =>
    request<ExpenseEntry[]>(
      token,
      `/budgets/${budgetId}/expenses${movementQuery(periodId, offset)}`,
    ),
  getSettlement: (token: string, budgetId: string) =>
    request<BudgetSettlement>(token, `/budgets/${budgetId}/settlement`),
  listExpensePayments: (token: string, budgetId: string, periodId: string) =>
    request<ExpensePayments>(
      token,
      `/budgets/${budgetId}/settlement/expenses?${new URLSearchParams({ periodId })}`,
    ),
  createSharedExpense: (
    token: string,
    budgetId: string,
    expense: CreateExpenseInput,
    payment: ExpensePaymentInput,
  ) =>
    request<{ id: string }>(
      token,
      `/budgets/${budgetId}/settlement/expenses`,
      jsonBody({ expense, payment }),
    ),
  setExpensePayment: (
    token: string,
    budgetId: string,
    expenseId: string,
    payment: ExpensePaymentInput | null,
  ) =>
    request<void>(
      token,
      `/budgets/${budgetId}/settlement/expenses/${expenseId}`,
      payment ? jsonPutBody(payment) : { method: "DELETE" },
    ),
  recordSettlement: (
    token: string,
    budgetId: string,
    input: SettlementTransfer,
  ) =>
    request<BudgetSettlement>(
      token,
      `/budgets/${budgetId}/settlement/payments`,
      jsonBody(input),
    ),
  undoSettlement: (token: string, budgetId: string, settlementId: string) =>
    request<BudgetSettlement>(
      token,
      `/budgets/${budgetId}/settlement/payments/${settlementId}/undo`,
      { method: "POST" },
    ),
  createExpense: (
    token: string,
    budgetId: string,
    input: {
      period_id: string;
      category_id: string;
      label_id: string;
      amount: number;
      spent_on: string;
      description: string | null;
      invoice_status: "NOT_REQUESTED" | "REQUESTED";
      supplier_nipc: string | null;
    },
  ) =>
    request<ExpenseEntry>(
      token,
      `/budgets/${budgetId}/expenses`,
      jsonBody(input),
    ),
  listRequestedInvoices: (
    token: string,
    budgetId: string,
    year: number,
    month: number | null,
    offset = 0,
  ) =>
    request<ExpenseEntry[]>(
      token,
      `/budgets/${budgetId}/expenses/invoices?year=${year}${month === null ? "" : `&month=${month}`}&limit=20&offset=${offset}`,
    ),
  updateExpenseLabel: (
    token: string,
    budgetId: string,
    expenseId: string,
    labelId: string,
  ) =>
    request<ExpenseEntry>(
      token,
      `/budgets/${budgetId}/expenses/${expenseId}/label`,
      {
        method: "PATCH",
        body: JSON.stringify({ label_id: labelId }),
      },
    ),
  listAdjustments: (
    token: string,
    budgetId: string,
    periodId: string,
    offset = 0,
  ) =>
    request<BudgetAdjustment[]>(
      token,
      `/budgets/${budgetId}/adjustments${movementQuery(periodId, offset)}`,
    ),
  createAdjustment: (
    token: string,
    budgetId: string,
    input: {
      period_id: string;
      category_id: string;
      amount_delta: number;
      reason: string;
      occurred_on: string;
      corrected_expense_entry_id: string | null;
    },
  ) =>
    request<BudgetAdjustment>(
      token,
      `/budgets/${budgetId}/adjustments`,
      jsonBody(input),
    ),
};
