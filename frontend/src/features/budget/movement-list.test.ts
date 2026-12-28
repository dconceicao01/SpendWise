import type { ExpenseEntry, IncomeEntry } from "@/lib/spendwise-api";
import { formatDay, formatPeriod } from "./format-date";
import { listMovements } from "./movement-list";

const income = (id: string, occurred_on: string) =>
  ({ id, occurred_on }) as IncomeEntry;
const expense = (id: string, spent_on: string) =>
  ({ id, spent_on }) as ExpenseEntry;
const ids = (...args: Parameters<typeof listMovements>) =>
  listMovements(...args).map((movement) => movement.id);

const incomes = [income("salary", "2026-12-01")];
const expenses = [
  expense("pizza", "2026-12-20"),
  expense("rent", "2026-12-02"),
];
const all = { income: false, expense: false };

it("mixes incomes and expenses, newest first", () => {
  expect(ids(incomes, expenses, all, "all")).toEqual([
    "pizza",
    "rent",
    "salary",
  ]);
  expect(ids(incomes, expenses, all, "income")).toEqual(["salary"]);
  expect(ids(incomes, expenses, all, "expense")).toEqual(["pizza", "rent"]);
});

it("holds back days that the next page may still add to", () => {
  const more = { income: false, expense: true };
  expect(ids(incomes, expenses, more, "all")).toEqual(["pizza", "rent"]);
});

it("names whole months and shows the days of other periods", () => {
  const december = { starts_on: "2026-12-01", ends_on: "2026-12-31" };
  expect(formatPeriod(december, "pt")).toBe("Dezembro de 2026");
  expect(formatPeriod({ ...december, ends_on: "2026-12-30" }, "en")).toBe(
    "Dec 1, 2026 – Dec 30, 2026",
  );
  expect(formatDay("2026-12-27", "en", "2026-12-28")).toBe("Dec 27");
  expect(formatDay("2025-12-27", "en", "2026-12-28")).toBe("Dec 27, 2025");
});
