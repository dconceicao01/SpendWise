import {
  SpendWiseApiError,
  type AllocationSet,
  type Budget,
  type BudgetAdjustment,
  type BudgetCategory,
  type BudgetMember,
  type BudgetPeriod,
  type BudgetSettlement,
  type DebtList,
  type ExpenseEntry,
  type ExpenseLabel,
  type ExpensePayment,
  type ExpenseSchedule,
  type IncomeCorrection,
  type IncomeEntry,
  type IncomeSchedule,
  type SavingsGoal,
  type SavingsReservation,
  type spendwiseApi,
} from "@/lib/spendwise-api";

type Api = typeof spendwiseApi;
type ApiMethod = keyof Api;

const pageSize = 20;

export function budget(id: string, overrides: Partial<Budget> = {}): Budget {
  return {
    id,
    name: `Budget ${id}`,
    budget_type: "PERSONAL",
    currency_code: "EUR",
    archived_at: null,
    period_frequency: "MONTHLY",
    period_anchor_start: "2026-11-01",
    period_end_on: null,
    current_user_role: "OWNER",
    ...overrides,
  };
}

/** An in-memory SpendWise API that records its calls and can be told to fail. */
export function createFakeApi() {
  const state = {
    budgets: [] as Budget[],
    members: [] as BudgetMember[],
    periods: [] as BudgetPeriod[],
    categories: [] as BudgetCategory[],
    labels: [] as ExpenseLabel[],
    allocationSets: [] as AllocationSet[],
    incomes: [] as IncomeEntry[],
    corrections: [] as IncomeCorrection[],
    expenses: [] as ExpenseEntry[],
    adjustments: [] as BudgetAdjustment[],
    schedules: [] as IncomeSchedule[],
    expenseSchedules: [] as ExpenseSchedule[],
    goals: [] as SavingsGoal[],
    reservations: [] as SavingsReservation[],
    payments: [] as ExpensePayment[],
    settlement: null as BudgetSettlement | null,
    debts: { available: false, people: [], debts: [] } as DebtList,
  };
  const calls: { method: ApiMethod; args: unknown[] }[] = [];
  const failures = new Map<ApiMethod, number>();
  let nextId = 0;
  const newId = (kind: string) => `${kind}-new-${++nextId}`;
  const page = <T>(items: T[], offset = 0) =>
    items.slice(offset, offset + pageSize);
  const inBudget =
    (budgetId: string) =>
    (item: { budget_id: string }): boolean =>
      item.budget_id === budgetId;
  const inPeriod =
    (periodId: string) =>
    (item: { period_id: string }): boolean =>
      item.period_id === periodId;
  const change = <T extends { id: string }>(
    items: T[],
    id: string,
    values: Partial<T>,
  ) => {
    const index = items.findIndex((item) => item.id === id);
    items[index] = { ...items[index], ...values };
    return items[index];
  };
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const withIncome = (periodId: string) => ({
    income: sum([
      ...state.incomes.filter(inPeriod(periodId)).map((item) => item.amount),
      ...state.corrections
        .filter(inPeriod(periodId))
        .map((item) => item.amount_delta),
    ]),
    expense: sum(
      state.expenses.filter(inPeriod(periodId)).map((item) => item.amount),
    ),
    adjustment: sum(
      state.adjustments
        .filter(inPeriod(periodId))
        .map((item) => item.amount_delta),
    ),
  });
  const labelTotals = (expenses: ExpenseEntry[]) =>
    state.labels
      .map((label) => ({
        category_id: label.category_id,
        label_id: label.id,
        label_name: label.name,
        amount: sum(
          expenses
            .filter((item) => item.label_id === label.id)
            .map((item) => item.amount),
        ),
      }))
      .filter((item) => item.amount > 0);
  const categoryTotal = (expenses: ExpenseEntry[], categoryId: string) =>
    sum(
      expenses
        .filter((item) => item.category_id === categoryId)
        .map((item) => item.amount),
    );

  const handlers: Partial<Api> = {
    listDebts: async () => state.debts,
    listBudgets: async () => [...state.budgets],
    createBudget: async (_token, input) => {
      const created = budget(newId("budget"), {
        name: input.name,
        budget_type: input.budgetType,
        currency_code: input.currencyCode,
        period_frequency: "CUSTOM",
        period_anchor_start: null,
      });
      state.budgets.unshift(created);
      return created;
    },
    updateBudget: async (_token, budgetId, input) =>
      change(state.budgets, budgetId, {
        name: input.name,
        period_frequency: input.periodFrequency,
        period_anchor_start: input.periodAnchorStart,
        period_end_on: input.periodEndOn,
      }),
    archiveBudget: async (_token, budgetId) =>
      change(state.budgets, budgetId, { archived_at: "2026-12-15" }),
    restoreBudget: async (_token, budgetId) =>
      change(state.budgets, budgetId, { archived_at: null }),
    listBudgetInvitations: async () => [],
    listBudgetMembers: async () => [...state.members],
    changeBudgetMemberRole: async (_token, _budgetId, memberId, role) => {
      const member = state.members.find((item) => item.member_id === memberId)!;
      return Object.assign(member, { role });
    },
    removeBudgetMember: async (_token, _budgetId, memberId) => {
      const member = state.members.find((item) => item.member_id === memberId)!;
      return Object.assign(member, { removed_at: "2026-12-15" });
    },
    listPeriods: async (_token, budgetId) =>
      state.periods.filter(inBudget(budgetId)),
    createPeriod: async (_token, budgetId, input) => {
      const created = {
        id: newId("period"),
        budget_id: budgetId,
        starts_on: input.startsOn,
        ends_on: input.endsOn,
      };
      state.periods.push(created);
      return created;
    },
    listCategories: async (_token, budgetId) =>
      state.categories.filter(inBudget(budgetId)),
    createCategory: async (_token, budgetId, name) => {
      const created = {
        id: newId("category"),
        budget_id: budgetId,
        name,
        archived_at: null,
      };
      state.categories.push(created);
      return created;
    },
    archiveCategory: async (_token, _budgetId, categoryId) =>
      change(state.categories, categoryId, { archived_at: "2026-12-15" }),
    listExpenseLabels: async (_token, _budgetId, categoryId) =>
      state.labels.filter((label) => label.category_id === categoryId),
    createExpenseLabel: async (_token, budgetId, categoryId, name) => {
      const created = {
        id: newId("label"),
        budget_id: budgetId,
        category_id: categoryId,
        name,
        is_system: false,
        created_at: "2026-12-15",
      };
      state.labels.push(created);
      return created;
    },
    listAllocationSets: async (_token, budgetId) =>
      state.allocationSets.filter((item) => item.budgetId === budgetId),
    createAllocationSet: async (_token, budgetId, items) => {
      const created: AllocationSet = {
        id: newId("allocation"),
        budgetId,
        version: 1,
        status: "DRAFT",
        items,
      };
      state.allocationSets.push(created);
      return created;
    },
    activateAllocationSet: async (_token, budgetId, setId) => {
      state.allocationSets = state.allocationSets.map((item) =>
        item.budgetId !== budgetId
          ? item
          : { ...item, status: item.id === setId ? "ACTIVE" : "RETIRED" },
      );
      return state.allocationSets.find((item) => item.id === setId)!;
    },
    listIncomes: async (_token, _budgetId, periodId, offset) =>
      page(state.incomes.filter(inPeriod(periodId)), offset),
    createIncome: async (_token, _budgetId, input) => {
      const created = {
        id: newId("income"),
        ...input,
        allocation_snapshot: [],
      };
      state.incomes.unshift(created);
      return created;
    },
    listIncomeCorrections: async (_token, _budgetId, periodId, offset) =>
      page(state.corrections.filter(inPeriod(periodId)), offset),
    createIncomeCorrection: async (_token, _budgetId, incomeId, input) => {
      const created = {
        id: newId("correction"),
        income_entry_id: incomeId,
        ...input,
        allocation_snapshot: [],
      };
      state.corrections.push(created);
      return created;
    },
    listIncomeSchedules: async (_token, budgetId, offset) =>
      page(state.schedules.filter(inBudget(budgetId)), offset),
    createIncomeSchedule: async (_token, budgetId, input) => {
      const created: IncomeSchedule = {
        id: newId("schedule"),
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
      state.schedules.unshift(created);
      return created;
    },
    updateIncomeSchedule: async (_token, _budgetId, scheduleId, status) =>
      change(state.schedules, scheduleId, { status }),
    listExpenseSchedules: async (_token, budgetId, offset) =>
      page(state.expenseSchedules.filter(inBudget(budgetId)), offset),
    createExpenseSchedule: async (_token, budgetId, input) => {
      const created: ExpenseSchedule = {
        id: newId("schedule"),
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
      state.expenseSchedules.unshift(created);
      return created;
    },
    updateExpenseSchedule: async (_token, _budgetId, scheduleId, status) =>
      change(state.expenseSchedules, scheduleId, { status }),
    listExpenses: async (_token, _budgetId, periodId, offset) =>
      page(state.expenses.filter(inPeriod(periodId)), offset),
    createExpense: async (_token, _budgetId, input) => {
      const created = {
        id: newId("expense"),
        ...input,
        label: {
          name: state.labels.find((label) => label.id === input.label_id)!.name,
          is_system: false,
        },
      };
      state.expenses.unshift(created);
      return created;
    },
    getSettlement: async () => {
      if (!state.settlement) throw new SpendWiseApiError(404);
      return state.settlement;
    },
    listExpensePayments: async () => ({
      payments: [...state.payments],
      trip_expense_ids: [],
    }),
    createSharedExpense: async (token, budgetId, expense, payment) => {
      const { id } = await handlers.createExpense!(token, budgetId, expense);
      state.payments.push({ expense_id: id, ...payment });
      return { id };
    },
    setExpensePayment: async (_token, _budgetId, expenseId, payment) => {
      state.payments = state.payments.filter(
        (item) => item.expense_id !== expenseId,
      );
      if (payment) state.payments.push({ expense_id: expenseId, ...payment });
    },
    recordSettlement: async (_token, _budgetId, input) => {
      const settlement = state.settlement!;
      state.settlement = {
        ...settlement,
        members: settlement.members.map((member) => ({
          ...member,
          balance:
            member.member_id === input.from_member_id
              ? member.balance + input.amount
              : member.member_id === input.to_member_id
                ? member.balance - input.amount
                : member.balance,
        })),
        suggestions: [],
        settlements: [
          {
            ...input,
            id: newId("settlement"),
            recorded_by_member_id: settlement.my_member_id!,
            created_at: "2026-12-15T12:00:00Z",
            voided_at: null,
          },
        ],
      };
      return state.settlement;
    },
    updateExpenseLabel: async (_token, _budgetId, expenseId, labelId) =>
      change(state.expenses, expenseId, {
        label_id: labelId,
        label: {
          name: state.labels.find((label) => label.id === labelId)!.name,
          is_system: false,
        },
      }),
    listRequestedInvoices: async (_token, _budgetId, year, month, offset) =>
      page(
        state.expenses.filter(
          (item) =>
            item.invoice_status === "REQUESTED" &&
            item.spent_on.startsWith(
              month === null
                ? String(year)
                : `${year}-${String(month).padStart(2, "0")}`,
            ),
        ),
        offset,
      ),
    listAdjustments: async (_token, _budgetId, periodId, offset) =>
      page(state.adjustments.filter(inPeriod(periodId)), offset),
    createAdjustment: async (_token, _budgetId, input) => {
      const created = { id: newId("adjustment"), ...input };
      state.adjustments.unshift(created);
      const expense = state.expenses.find(
        (item) => item.id === input.corrected_expense_entry_id,
      );
      if (expense)
        change(state.expenses, expense.id, {
          corrected_amount:
            (expense.corrected_amount ?? expense.amount) - input.amount_delta,
        });
      return created;
    },
    getPeriodStatistics: async (_token, budgetId, periodId) => {
      const expenses = state.expenses.filter(inPeriod(periodId));
      const totals = withIncome(periodId);
      return {
        periodId,
        ...totals,
        categories: state.categories
          .filter(inBudget(budgetId))
          .map((category) => {
            const spent = categoryTotal(expenses, category.id);
            return {
              category_id: category.id,
              allocated_amount: totals.income / 2,
              spent_amount: spent,
              adjusted_amount: 0,
              balance_amount: totals.income / 2 - spent,
            };
          }),
        labels: labelTotals(expenses),
      };
    },
    getStatisticsOverview: async (_token, budgetId, periodId, day) => {
      const ordered = state.periods
        .filter(inBudget(budgetId))
        .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
      const last = ordered.findIndex((period) => period.id === periodId);
      return {
        elapsed_days: Number(day.slice(8)),
        periods: ordered.slice(0, last + 1).map((period) => {
          const expenses = state.expenses.filter(inPeriod(period.id));
          return {
            period_id: period.id,
            starts_on: period.starts_on,
            ends_on: period.ends_on,
            ...withIncome(period.id),
            spending: labelTotals(expenses).map((label) => ({
              ...label,
              category_name: state.categories.find(
                (category) => category.id === label.category_id,
              )!.name,
              is_fixed: false,
              amount_to_day: label.amount,
            })),
            biggest: expenses.map((expense) => ({
              ...expense,
              category_name: "",
              label_name: expense.label.name,
            })),
          };
        }),
      };
    },
    getAnnualStatistics: async (_token, budgetId, year) => {
      const periods = state.periods.filter(
        (item) =>
          item.budget_id === budgetId && item.starts_on.startsWith(`${year}`),
      );
      const expenses = state.expenses.filter((item) =>
        periods.some((period) => period.id === item.period_id),
      );
      const months = periods.map((period) => {
        const totals = withIncome(period.id);
        return {
          month_start: period.starts_on,
          income_amount: totals.income,
          expense_amount: totals.expense,
          adjustment_amount: totals.adjustment,
        };
      });
      return {
        year,
        income: sum(months.map((item) => item.income_amount)),
        expense: sum(months.map((item) => item.expense_amount)),
        adjustment: sum(months.map((item) => item.adjustment_amount)),
        months,
        categories: state.categories
          .filter(inBudget(budgetId))
          .map((category) => ({
            category_id: category.id,
            amount: categoryTotal(expenses, category.id),
          })),
        labels: labelTotals(expenses),
      };
    },
    listSavingsGoals: async (_token, budgetId) =>
      state.goals.filter(inBudget(budgetId)),
    createSavingsGoal: async (_token, budgetId, input) => {
      const created = {
        id: newId("goal"),
        budget_id: budgetId,
        ...input,
        archived_at: null,
        created_at: "2026-12-15",
        updated_at: "2026-12-15",
      };
      state.goals.push(created);
      return created;
    },
    updateSavingsGoal: async (_token, _budgetId, goalId, input) =>
      change(state.goals, goalId, input),
    setSavingsGoalArchived: async (_token, _budgetId, goalId, archived) =>
      change(state.goals, goalId, {
        archived_at: archived ? "2026-12-15" : null,
      }),
    listSavingsGoalTotals: async (_token, budgetId) =>
      state.goals.filter(inBudget(budgetId)).map((goal) => ({
        goal_id: goal.id,
        reserved_amount: sum(
          state.reservations
            .filter((item) => item.goal_id === goal.id)
            .map((item) => item.amount),
        ),
      })),
    listSavingsReservations: async (_token, _budgetId, periodId, offset) =>
      page(state.reservations.filter(inPeriod(periodId)), offset),
    listSavingsGoalReservations: async (_token, _budgetId, goalId, offset) =>
      page(
        state.reservations.filter((item) => item.goal_id === goalId),
        offset,
      ),
    getSavingsPeriodReservationTotal: async (_token, _budgetId, periodId) =>
      sum(
        state.reservations
          .filter(inPeriod(periodId))
          .map((item) => item.amount),
      ),
    reserveForSavingsGoal: async (_token, budgetId, input) => {
      const created: SavingsReservation = {
        id: newId("reservation"),
        budget_id: budgetId,
        ...input,
        reservation_type: "MANUAL",
        percentage_snapshot: null,
        created_at: "2026-12-15",
      };
      state.reservations.unshift(created);
      return created;
    },
  };

  const api = new Proxy({} as Api, {
    get:
      (_target, method: ApiMethod) =>
      async (...args: unknown[]) => {
        calls.push({ method, args: args.slice(1) });
        const status = failures.get(method);
        if (status !== undefined) throw new SpendWiseApiError(status);
        const handler = handlers[method] as
          ((...values: unknown[]) => Promise<unknown>) | undefined;
        if (!handler) throw new Error(`The fake API has no ${method}`);
        return handler(...args);
      },
  });

  return {
    api,
    state,
    calls,
    failures,
    callsTo: (method: ApiMethod) =>
      calls.filter((call) => call.method === method).map((call) => call.args),
  };
}

/** A budget with two monthly periods, two categories and some movements. */
export function seedHousehold(fake: ReturnType<typeof createFakeApi>) {
  const { state } = fake;
  state.budgets.push(budget("home", { name: "Household" }));
  state.periods.push(
    {
      id: "nov",
      budget_id: "home",
      starts_on: "2026-11-01",
      ends_on: "2026-11-30",
    },
    {
      id: "dec",
      budget_id: "home",
      starts_on: "2026-12-01",
      ends_on: "2026-12-31",
    },
  );
  for (const [id, name, label] of [
    ["food", "Food", "Groceries"],
    ["fun", "Leisure", "Cinema"],
  ]) {
    state.categories.push({ id, budget_id: "home", name, archived_at: null });
    state.labels.push({
      id: `${id}-label`,
      budget_id: "home",
      category_id: id,
      name: label,
      is_system: true,
      created_at: "2026-11-01",
    });
  }
  state.allocationSets.push({
    id: "allocation",
    budgetId: "home",
    version: 1,
    status: "ACTIVE",
    items: [
      { categoryId: "food", percentage: 60 },
      { categoryId: "fun", percentage: 40 },
    ],
  });
  state.incomes.push({
    id: "salary",
    period_id: "dec",
    amount: 1000,
    occurred_on: "2026-12-02",
    description: "Salary",
    allocation_snapshot: [],
  });
  state.expenses.push({
    id: "market",
    period_id: "dec",
    category_id: "food",
    label_id: "food-label",
    label: { name: "Groceries", is_system: true },
    amount: 200,
    spent_on: "2026-12-10",
    description: "Market",
    invoice_status: "REQUESTED",
    supplier_nipc: "509123456",
  });
  state.goals.push({
    id: "holiday",
    budget_id: "home",
    name: "Holiday",
    target_amount: 1000,
    target_date: null,
    automatic_percentage: 5,
    archived_at: null,
    created_at: "2026-11-01",
    updated_at: "2026-11-01",
  });
}

/** Turns the household into a flat where Rui owes the signed-in owner 40. */
export function shareHousehold(fake: ReturnType<typeof createFakeApi>) {
  const { state } = fake;
  state.budgets[0] = { ...state.budgets[0], budget_type: "SHARED" };
  const member = { role: "CONTRIBUTOR" as const, active: true, balance: 0 };
  state.settlement = {
    available: true,
    my_member_id: "me",
    in_use: true,
    members: [
      {
        ...member,
        member_id: "me",
        display_name: "Ana",
        role: "OWNER",
        balance: 40,
      },
      { ...member, member_id: "rui", display_name: "Rui", balance: -40 },
      { ...member, member_id: "eva", display_name: "Eva", role: "VIEWER" },
    ],
    suggestions: [{ from_member_id: "rui", to_member_id: "me", amount: 40 }],
    settlements: [],
  };
}
