import type {
  BudgetPeriod,
  StatisticsOverview,
  StatisticsOverviewPeriod,
} from "@/lib/spendwise-api";

/** How many periods the chart shows. */
export const CHART_PERIODS = 6;
const CHANGES = 3;
const DAY = 24 * 60 * 60 * 1000;

type PeriodDates = { starts_on: string; ends_on: string };

const contains = (period: PeriodDates, date: string) =>
  period.starts_on <= date && date <= period.ends_on;
const dayCount = (period: PeriodDates) =>
  Math.round(
    (Date.parse(period.ends_on) - Date.parse(period.starts_on)) / DAY,
  ) + 1;
/** Rounded, so that adding cents never leaves a tiny difference. */
const sum = (values: number[]) =>
  Math.round(values.reduce((total, value) => total + value, 0) * 10_000) /
  10_000;

/**
 * The last period of the chart. It is the latest one that has started, so that
 * choosing another period of the chart does not move the chart.
 */
export function lastChartPeriodId(
  periods: BudgetPeriod[],
  selectedId: string,
  today: string,
) {
  const ordered = [...periods].sort((a, b) =>
    a.starts_on.localeCompare(b.starts_on),
  );
  const selected = ordered.findIndex((period) => period.id === selectedId);
  const latest = ordered.findLastIndex((period) => period.starts_on <= today);
  return selected <= latest && selected > latest - CHART_PERIODS
    ? ordered[latest].id
    : selectedId;
}

type Amounts = { isToDay: boolean };

const spendingOf = (
  period: StatisticsOverviewPeriod,
  { isToDay }: Amounts,
  categoryId?: string,
) =>
  sum(
    period.spending
      .filter((item) => !categoryId || item.category_id === categoryId)
      .map((item) => (isToDay ? item.amount_to_day : item.amount)),
  );

export type ChartColumn = PeriodDates & { id: string; amount: number };

export function summarizeOverview(
  overview: StatisticsOverview,
  selectedId: string,
  today: string,
) {
  const { periods } = overview;
  const index = periods.findIndex((period) => period.period_id === selectedId);
  const period = periods[index];
  if (!period) return null;

  // A period still going on counts up to today, and so does the one before it.
  const isCurrent = contains(period, today);
  const amounts = { isToDay: isCurrent };
  const total = spendingOf(period, amounts);
  const before = periods[index - 1];
  // Nothing was recorded before the budget was in use.
  const previous = before?.spending.length ? before : null;

  const fixed = sum(
    period.spending
      .filter((item) => item.is_fixed)
      .map((item) => (isCurrent ? item.amount_to_day : item.amount)),
  );
  const days = isCurrent
    ? (overview.elapsed_days ?? dayCount(period))
    : dayCount(period);

  const names = new Map(
    [...(previous?.spending ?? []), ...period.spending].map((item) => [
      item.category_id,
      item.category_name,
    ]),
  );
  const categories = [...names].map(([id, name]) => {
    const amount = spendingOf(period, amounts, id);
    const earlier = previous ? spendingOf(previous, amounts, id) : 0;
    return {
      id,
      name,
      amount,
      previous: earlier,
      delta: sum([amount, -earlier]),
    };
  });

  const chart = periods.slice(-CHART_PERIODS);
  const columns = (categoryId?: string): ChartColumn[] =>
    chart.map((item) => ({
      id: item.period_id,
      starts_on: item.starts_on,
      ends_on: item.ends_on,
      amount: spendingOf(item, { isToDay: contains(item, today) }, categoryId),
    }));
  const finished = chart.filter(
    (item) => item.ends_on < today && item.spending.length,
  );

  return {
    period,
    previous,
    isCurrent,
    /** The day of the period that is today, or null when it is not going on. */
    elapsedDays: isCurrent ? days : null,
    total,
    delta: previous ? sum([total, -spendingOf(previous, amounts)]) : null,
    fixed,
    perDay: (total - fixed) / days,
    left: sum([period.income, -period.expense, period.adjustment]),
    /** Of the finished periods. One period alone has no average. */
    average:
      finished.length > 1
        ? sum(finished.map((item) => item.expense)) / finished.length
        : null,
    columns,
    changes: previous
      ? categories
          .filter((item) => item.delta !== 0)
          .sort(
            (a, b) =>
              Math.abs(b.delta) - Math.abs(a.delta) ||
              a.name.localeCompare(b.name),
          )
          .slice(0, CHANGES)
      : [],
    categories: categories
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
    /** What was spent in a category by type of expense, largest first. */
    labels: (categoryId: string) => {
      const labels = new Map<string, { name: string; amount: number }>();
      for (const item of period.spending) {
        if (item.category_id !== categoryId) continue;
        const amount = isCurrent ? item.amount_to_day : item.amount;
        const label = labels.get(item.label_id);
        labels.set(item.label_id, {
          name: item.label_name,
          amount: sum([label?.amount ?? 0, amount]),
        });
      }
      return [...labels]
        .map(([id, label]) => ({ id, ...label }))
        .filter((label) => label.amount !== 0)
        .sort((a, b) => b.amount - a.amount);
    },
    biggest: period.biggest,
  };
}

export type OverviewSummary = NonNullable<ReturnType<typeof summarizeOverview>>;
