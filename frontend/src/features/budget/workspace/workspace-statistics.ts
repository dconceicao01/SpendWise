import {
  calculatePeriodCategoryBalances,
  type CategoryBalance,
  type ExpenseCategoryShare,
  type ExpenseLabelShare,
  type MonthlySummary,
} from "@/features/budget/budget-summary";
import type {
  AnnualStatisticsResponse,
  BudgetCategory,
  PeriodStatisticsResponse,
} from "@/lib/spendwise-api";

type LabelAmount = {
  category_id: string;
  label_name: string;
  amount: number;
};

/** The "2026-12" key that groups movements and statistics by month. */
export function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Balances per category. Every amount is zero until statistics arrive. */
export function buildCategoryBalances(
  categories: BudgetCategory[],
  statistics: PeriodStatisticsResponse | null,
): CategoryBalance[] {
  if (!statistics)
    return calculatePeriodCategoryBalances(categories, [], [], []);
  return categories.map((category) => {
    const summary = statistics.categories.find(
      (item) => item.category_id === category.id,
    );
    return {
      category,
      allocated: summary?.allocated_amount ?? 0,
      spent: summary?.spent_amount ?? 0,
      adjusted: summary?.adjusted_amount ?? 0,
      balance: summary?.balance_amount ?? 0,
    };
  });
}

/** How much each expense type weighs inside its category, largest first. */
export function buildLabelShares(
  categories: BudgetCategory[],
  labels: LabelAmount[],
): ExpenseLabelShare[] {
  const totals = new Map<string, number>();
  labels.forEach((item) =>
    totals.set(
      item.category_id,
      (totals.get(item.category_id) ?? 0) + item.amount,
    ),
  );
  return labels
    .flatMap((item) => {
      const category = categories.find(
        (candidate) => candidate.id === item.category_id,
      );
      return category
        ? [
            {
              category,
              label: item.label_name,
              amount: item.amount,
              percentage:
                (item.amount / (totals.get(item.category_id) || 1)) * 100,
            },
          ]
        : [];
    })
    .sort((left, right) => right.amount - left.amount);
}

export function buildAnnualCategoryStats(
  categories: BudgetCategory[],
  statistics: AnnualStatisticsResponse | null,
) {
  const categoryTotals = statistics?.categories ?? [];
  const total = categoryTotals.reduce((sum, item) => sum + item.amount, 0);
  const categoryShares: ExpenseCategoryShare[] = categoryTotals
    .flatMap((item) => {
      const category = categories.find(
        (candidate) => candidate.id === item.category_id,
      );
      return category && item.amount > 0
        ? [
            {
              category,
              amount: item.amount,
              percentage: total ? (item.amount / total) * 100 : 0,
            },
          ]
        : [];
    })
    .sort((left, right) => right.amount - left.amount);
  const labelShares = buildLabelShares(categories, statistics?.labels ?? []);
  return {
    categoryShares,
    labelShares,
    topCategory: categoryShares[0],
    topExpenseLabel: labelShares[0] ?? null,
  };
}

/** Average expense over the months with activity, and the costliest month. */
export function buildAnnualTrendStats(months: MonthlySummary[]) {
  const activeMonths = months.filter(
    (item) => item.income !== 0 || item.expense !== 0 || item.adjustment !== 0,
  );
  return {
    averageExpense: activeMonths.length
      ? activeMonths.reduce((total, item) => total + item.expense, 0) /
        activeMonths.length
      : 0,
    highestExpenseMonth: months.reduce<MonthlySummary | null>(
      (highest, item) =>
        item.expense > 0 && (!highest || item.expense > highest.expense)
          ? item
          : highest,
      null,
    ),
  };
}

/** All twelve months of a year, with zeros where the API sent no row. */
export function buildAnnualMonths(
  year: number,
  rows: AnnualStatisticsResponse["months"],
): MonthlySummary[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, "0")}`;
    const row = rows.find((item) => item.month_start.startsWith(month));
    const income = row?.income_amount ?? 0;
    const expense = row?.expense_amount ?? 0;
    const adjustment = row?.adjustment_amount ?? 0;
    return {
      month,
      income,
      expense,
      adjustment,
      remaining: income - expense + adjustment,
    };
  });
}
