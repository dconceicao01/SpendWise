import { SpendWiseApiError } from "@/lib/spendwise-api";
import type { TFunction } from "i18next";
import {
  isValidDate,
  loadErrorMessage,
  numberValue,
  periodEndForFrequency,
  summarizeAllocations,
} from "./workspace-rules";

it("reads amounts with a comma or a point and refuses the rest", () => {
  expect(numberValue(" 12,50 ", "EUR")).toBe(12.5);
  expect(numberValue("0.01", "EUR")).toBe(0.01);
  for (const value of ["", "0", "-5", "1.234,50", "12.345", "abc"])
    expect(numberValue(value, "EUR")).toBeNull();
});

it("accepts only dates that exist", () => {
  expect(isValidDate("2028-02-29")).toBe(true);
  for (const value of ["2026-02-29", "2026-13-01", "2026-1-1", ""])
    expect(isValidDate(value)).toBe(false);
});

it.each([
  ["WEEKLY", "2026-12-28", "2027-01-03"],
  ["FORTNIGHTLY", "2026-12-01", "2026-12-14"],
  ["MONTHLY", "2026-12-01", "2026-12-31"],
  ["MONTHLY", "2026-01-31", "2026-02-27"],
  ["EVERY_TWO_MONTHS", "2026-12-01", "2027-01-31"],
  ["QUARTERLY", "2026-01-01", "2026-03-31"],
  ["EVERY_SIX_MONTHS", "2026-01-01", "2026-06-30"],
  ["ANNUAL", "2026-01-01", "2026-12-31"],
] as const)("ends a %s period from %s on %s", (frequency, start, end) => {
  expect(periodEndForFrequency(start, frequency, "")).toBe(end);
});

it("never runs a period past the end of the budget", () => {
  expect(periodEndForFrequency("2026-12-01", "MONTHLY", "2026-12-20")).toBe(
    "2026-12-20",
  );
  expect(periodEndForFrequency("2026-12-01", "MONTHLY", "2027-06-30")).toBe(
    "2026-12-31",
  );
});

it("summarizes the active split without archived categories", () => {
  const category = (id: string, archived_at: string | null = null) => ({
    id,
    budget_id: "home",
    name: id,
    archived_at,
  });
  const set = (status: "ACTIVE" | "RETIRED", percentage: number) => ({
    id: status,
    budgetId: "home",
    version: 1,
    status,
    items: ["food", "old"].map((categoryId) => ({ categoryId, percentage })),
  });
  const categories = [
    category("food"),
    category("old", "2026-01-01"),
    category("unassigned"),
  ];
  expect(
    summarizeAllocations(categories, [set("RETIRED", 10), set("ACTIVE", 50)]),
  ).toEqual([{ categoryId: "food", name: "food", percentage: 50 }]);
  expect(summarizeAllocations(categories, [set("RETIRED", 10)])).toEqual([]);
});

it("explains a failed load by its cause", () => {
  const t = ((key: string) => key) as unknown as TFunction;
  const message = (error: unknown) => loadErrorMessage(error, t, "fallback");
  expect(message(new SpendWiseApiError(401))).toBe("budget.sessionError");
  expect(message(new SpendWiseApiError(0))).toBe("budget.apiUnavailable");
  expect(message(new SpendWiseApiError(500))).toBe("budget.apiOperationError");
  expect(message(new Error("other"))).toBe("fallback");
});
