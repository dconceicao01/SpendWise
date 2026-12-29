import type {
  StatisticsOverview,
  StatisticsOverviewPeriod,
} from "@/lib/spendwise-api";
import { lastChartPeriodId, summarizeOverview } from "./statistics-overview";

const names: Record<string, string> = { home: "Home", food: "Food" };
const spent = (
  category: string,
  amount: number,
  toDay = amount,
  isFixed = false,
) => ({
  category_id: category,
  category_name: names[category],
  label_id: `${category}-label`,
  label_name: `${names[category]} type`,
  is_fixed: isFixed,
  amount,
  amount_to_day: toDay,
});
const month = (
  number: number,
  spending: StatisticsOverviewPeriod["spending"],
): StatisticsOverviewPeriod => {
  const start = `2026-${String(number).padStart(2, "0")}`;
  return {
    period_id: `m${number}`,
    starts_on: `${start}-01`,
    ends_on: new Date(Date.UTC(2026, number, 0)).toISOString().slice(0, 10),
    income: 1000,
    expense: spending.reduce((total, item) => total + item.amount, 0),
    adjustment: 0,
    spending,
    biggest: [],
  };
};

const overview: StatisticsOverview = {
  elapsed_days: 10,
  periods: [
    month(6, []),
    month(7, []),
    month(8, []),
    month(9, []),
    month(10, [spent("home", 500, 500, true), spent("food", 300, 90)]),
    month(11, [spent("home", 500, 500, true), spent("food", 400, 150)]),
    month(12, [spent("home", 500, 500, true), spent("food", 130, 100.1)]),
  ],
};

describe("summarizeOverview", () => {
  it("compares a period going on up to the same day of the one before", () => {
    const summary = summarizeOverview(overview, "m12", "2026-12-10")!;
    expect(summary).toMatchObject({
      isCurrent: true,
      elapsedDays: 10,
      total: 600.1,
      delta: -49.9,
      fixed: 500,
      left: 370,
      average: 850,
    });
    expect(summary.perDay).toBeCloseTo(10.01);
    expect(summary.changes).toEqual([
      { id: "food", name: "Food", amount: 100.1, previous: 150, delta: -49.9 },
    ]);
    expect(summary.columns().map((column) => column.amount)).toEqual([
      0, 0, 0, 800, 900, 600.1,
    ]);
  });

  it("compares finished periods in full", () => {
    const summary = summarizeOverview(overview, "m11", "2026-12-10")!;
    expect(summary).toMatchObject({
      isCurrent: false,
      elapsedDays: null,
      total: 900,
      delta: 100,
    });
    expect(summary.perDay).toBeCloseTo(400 / 30);
    expect(summary.categories.map((item) => item.name)).toEqual([
      "Home",
      "Food",
    ]);
  });

  it("does not compare with a period from before the budget was in use", () => {
    const summary = summarizeOverview(overview, "m10", "2026-12-10")!;
    expect(summary.previous).toBeNull();
    expect(summary.delta).toBeNull();
    expect(summary.changes).toEqual([]);
  });

  it("notices a category that has no expenses any more", () => {
    const summary = summarizeOverview(
      {
        elapsed_days: null,
        periods: [
          month(10, [spent("food", 50)]),
          month(11, [spent("home", 20)]),
        ],
      },
      "m11",
      "2026-12-10",
    )!;
    expect(summary.changes.map((item) => [item.name, item.delta])).toEqual([
      ["Food", -50],
      ["Home", 20],
    ]);
    expect(summary.categories.map((item) => item.name)).toEqual(["Home"]);
  });

  it("adds fixed and other expenses of the same type", () => {
    const summary = summarizeOverview(
      {
        elapsed_days: null,
        periods: [
          month(11, [spent("home", 500, 500, true), spent("home", 20)]),
        ],
      },
      "m11",
      "2026-12-10",
    )!;
    expect(summary.labels("home")).toEqual([
      { id: "home-label", name: "Home type", amount: 520 },
    ]);
    expect(summary.average).toBeNull();
  });
});

describe("lastChartPeriodId", () => {
  const periods = overview.periods.map((period) => ({
    ...period,
    id: period.period_id,
    budget_id: "budget",
  }));

  it("keeps the chart in place while its periods are chosen", () => {
    expect(lastChartPeriodId(periods, "m12", "2026-12-10")).toBe("m12");
    expect(lastChartPeriodId(periods, "m7", "2026-12-10")).toBe("m12");
  });

  it("moves the chart for older and future periods", () => {
    expect(lastChartPeriodId(periods, "m6", "2026-12-10")).toBe("m6");
    expect(lastChartPeriodId(periods, "m12", "2026-11-10")).toBe("m12");
    expect(lastChartPeriodId(periods, "m7", "2026-01-10")).toBe("m7");
  });
});
