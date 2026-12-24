import {
  buildAnnualCategoryStats,
  buildAnnualMonths,
  buildAnnualTrendStats,
  buildCategoryBalances,
  buildLabelShares,
  monthKey,
} from "./workspace-statistics";

const [food, fun] = ["food", "fun"].map((id) => ({
  id,
  budget_id: "home",
  name: id,
  archived_at: null,
}));
const label = (category_id: string, label_name: string, amount: number) => ({
  category_id,
  label_id: label_name,
  label_name,
  amount,
});

it("shows zero balances until the statistics arrive", () => {
  const empty = { allocated: 0, spent: 0, adjusted: 0, balance: 0 };
  expect(buildCategoryBalances([food], null)).toEqual([
    { category: food, ...empty },
  ]);
  const statistics = {
    periodId: "dec",
    income: 1000,
    expense: 200,
    adjustment: 5,
    categories: [
      {
        category_id: "food",
        allocated_amount: 600,
        spent_amount: 200,
        adjusted_amount: 5,
        balance_amount: 405,
      },
    ],
    labels: [],
  };
  expect(buildCategoryBalances([food, fun], statistics)).toEqual([
    { category: food, allocated: 600, spent: 200, adjusted: 5, balance: 405 },
    { category: fun, ...empty },
  ]);
});

it("weighs each expense type within its own category", () => {
  const shares = buildLabelShares(
    [food, fun],
    [
      label("food", "Groceries", 75),
      label("fun", "Cinema", 40),
      label("food", "Restaurants", 25),
      label("deleted", "Lost", 99),
    ],
  );
  expect(shares.map((item) => [item.label, item.percentage])).toEqual([
    ["Groceries", 75],
    ["Cinema", 100],
    ["Restaurants", 25],
  ]);
});

it("finds the largest category and expense type of the year", () => {
  const stats = buildAnnualCategoryStats([food, fun], {
    year: 2026,
    income: 0,
    expense: 100,
    adjustment: 0,
    months: [],
    categories: [
      { category_id: "fun", amount: 20 },
      { category_id: "food", amount: 80 },
    ],
    labels: [label("fun", "Cinema", 20), label("food", "Groceries", 80)],
  });
  expect(stats.topCategory).toEqual({
    category: food,
    amount: 80,
    percentage: 80,
  });
  expect(stats.topExpenseLabel?.label).toBe("Groceries");
  expect(buildAnnualCategoryStats([food], null)).toMatchObject({
    categoryShares: [],
    topCategory: undefined,
    topExpenseLabel: null,
  });
});

it("fills the missing months and averages only the active ones", () => {
  const row = (month_start: string, expense_amount: number) => ({
    month_start,
    income_amount: 500,
    expense_amount,
    adjustment_amount: -10,
  });
  const months = buildAnnualMonths(2026, [
    row("2026-03-01", 100),
    row("2026-11-01", 300),
  ]);
  expect(months).toHaveLength(12);
  expect(months[0]).toEqual({
    month: "2026-01",
    income: 0,
    expense: 0,
    adjustment: 0,
    remaining: 0,
  });
  expect(months[2].remaining).toBe(390);
  const trend = buildAnnualTrendStats(months);
  expect(trend.averageExpense).toBe(200);
  expect(trend.highestExpenseMonth?.month).toBe("2026-11");
  expect(buildAnnualTrendStats([])).toEqual({
    averageExpense: 0,
    highestExpenseMonth: null,
  });
});

it("pads the month key", () => {
  expect(monthKey(new Date(2026, 2, 9))).toBe("2026-03");
});
