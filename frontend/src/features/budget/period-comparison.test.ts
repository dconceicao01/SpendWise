import type {
  BudgetCategory,
  PeriodStatisticsResponse,
} from "@/lib/spendwise-api";
import { comparePeriods } from "./period-comparison";

const category = {
  id: "food",
  budget_id: "budget",
  name: "Food",
  archived_at: null,
} satisfies BudgetCategory;
function period(
  income: number,
  expense: number,
  adjustment = 0,
): PeriodStatisticsResponse {
  return {
    periodId: "period",
    income,
    expense,
    adjustment,
    labels: [],
    categories: [
      {
        category_id: "food",
        allocated_amount: income,
        spent_amount: expense,
        adjusted_amount: adjustment,
        balance_amount: income - expense + adjustment,
      },
    ],
  };
}

describe("period comparison", () => {
  it("compares balances and category spending in the selected direction", () => {
    const result = comparePeriods(period(1000, 400, 20), period(800, 500), [
      category,
    ]);
    expect(result.incomeDelta).toBe(200);
    expect(result.expenseDelta).toBe(-100);
    expect(result.remainingDelta).toBe(320);
    expect(result.rateDelta).toBeCloseTo(24.5);
    expect(result.categories[0]).toMatchObject({
      currentAmount: 400,
      previousAmount: 500,
      delta: -100,
    });
  });

  it("does not divide by zero for periods without income", () => {
    expect(
      comparePeriods(period(0, 20), period(100, 10), [category]).rateDelta,
    ).toBeNull();
  });

  it("includes categories missing from one period", () => {
    const empty = { ...period(0, 0), categories: [] };
    expect(
      comparePeriods(empty, period(100, 30), [category]).categories[0].delta,
    ).toBe(-30);
  });

  it("preserves negative remaining rates when spending exceeds income", () => {
    const result = comparePeriods(period(100, 150), period(100, 50), [
      category,
    ]);
    expect(result.remainingDelta).toBe(-100);
    expect(result.rateDelta).toBe(-100);
  });
});
