import type {
  BudgetCategory,
  PeriodStatisticsResponse,
} from "@/lib/spendwise-api";

export function comparePeriods(
  current: PeriodStatisticsResponse,
  previous: PeriodStatisticsResponse,
  categories: BudgetCategory[],
) {
  const remaining = (period: PeriodStatisticsResponse) =>
    period.income - period.expense + period.adjustment;
  const rate = (period: PeriodStatisticsResponse) =>
    period.income > 0 ? (remaining(period) / period.income) * 100 : null;
  const currentRate = rate(current);
  const previousRate = rate(previous);
  const currentCategories = new Map(
    current.categories.map((row) => [row.category_id, row.spent_amount]),
  );
  const previousCategories = new Map(
    previous.categories.map((row) => [row.category_id, row.spent_amount]),
  );
  return {
    incomeDelta: current.income - previous.income,
    expenseDelta: current.expense - previous.expense,
    remainingDelta: remaining(current) - remaining(previous),
    rateDelta:
      currentRate === null || previousRate === null
        ? null
        : currentRate - previousRate,
    categories: categories
      .map((category) => {
        const currentAmount = currentCategories.get(category.id) ?? 0;
        const previousAmount = previousCategories.get(category.id) ?? 0;
        return {
          category,
          currentAmount,
          previousAmount,
          delta: currentAmount - previousAmount,
        };
      })
      .filter((row) => row.currentAmount !== 0 || row.previousAmount !== 0)
      .sort(
        (a, b) =>
          Math.abs(b.delta) - Math.abs(a.delta) ||
          a.category.name.localeCompare(b.category.name),
      ),
  };
}
