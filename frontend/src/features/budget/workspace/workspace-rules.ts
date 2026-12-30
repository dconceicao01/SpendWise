import type { TFunction } from "i18next";
import { amountUnits } from "@/lib/money";
import {
  SpendWiseApiError,
  type AllocationSet,
  type BudgetCategory,
  type BudgetPeriodFrequency,
} from "@/lib/spendwise-api";
import type { BudgetAllocationSummary } from "./types";

export function summarizeAllocations(
  categories: BudgetCategory[],
  allocationSets: AllocationSet[],
): BudgetAllocationSummary["items"] {
  const activeSet = allocationSets.find((item) => item.status === "ACTIVE");
  if (!activeSet) return [];
  const percentages = new Map(
    activeSet.items.map((item) => [item.categoryId, item.percentage]),
  );
  return categories
    .filter((category) => !category.archived_at)
    .flatMap((category) => {
      const percentage = percentages.get(category.id);
      return percentage === undefined
        ? []
        : [{ categoryId: category.id, name: category.name, percentage }];
    });
}

export const today = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
export const initialListLimit = 10;

/** A typed amount above zero, or null when the currency has no such amount. */
export function numberValue(value: string, currency: string) {
  return amountUnits(value, currency)
    ? Number(value.trim().replace(",", "."))
    : null;
}

export function isValidDate(value: string) {
  if (!datePattern.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export const budgetPeriodFrequencies: Exclude<
  BudgetPeriodFrequency,
  "CUSTOM"
>[] = [
  "WEEKLY",
  "FORTNIGHTLY",
  "MONTHLY",
  "EVERY_TWO_MONTHS",
  "QUARTERLY",
  "EVERY_SIX_MONTHS",
  "ANNUAL",
];

export function periodEndForFrequency(
  start: string,
  frequency: BudgetPeriodFrequency,
  budgetEnd: string,
) {
  const [year, month, day] = start.split("-").map(Number);
  const startDate = new Date(Date.UTC(year, month - 1, day));
  let nextStart: Date;
  if (frequency === "WEEKLY" || frequency === "FORTNIGHTLY") {
    nextStart = new Date(startDate);
    nextStart.setUTCDate(
      nextStart.getUTCDate() + (frequency === "WEEKLY" ? 7 : 14),
    );
  } else {
    const months =
      frequency === "ANNUAL"
        ? 12
        : frequency === "EVERY_SIX_MONTHS"
          ? 6
          : frequency === "QUARTERLY"
            ? 3
            : frequency === "EVERY_TWO_MONTHS"
              ? 2
              : 1;
    const firstOfTargetMonth = new Date(Date.UTC(year, month - 1 + months, 1));
    const targetYear = firstOfTargetMonth.getUTCFullYear();
    const targetMonth = firstOfTargetMonth.getUTCMonth();
    const lastDay = new Date(
      Date.UTC(targetYear, targetMonth + 1, 0),
    ).getUTCDate();
    nextStart = new Date(
      Date.UTC(targetYear, targetMonth, Math.min(day, lastDay)),
    );
  }
  const endDate = new Date(nextStart);
  endDate.setUTCDate(endDate.getUTCDate() - 1);
  if (budgetEnd) {
    const [endYear, endMonth, endDay] = budgetEnd.split("-").map(Number);
    const configuredEnd = new Date(Date.UTC(endYear, endMonth - 1, endDay));
    if (configuredEnd < endDate) return budgetEnd;
  }
  return endDate.toISOString().slice(0, 10);
}

/** The message for a failed load, by what the API answered. */
export function loadErrorMessage(
  error: unknown,
  t: TFunction,
  fallback: string,
) {
  if (!(error instanceof SpendWiseApiError)) return fallback;
  if (error.status === 401) return t("budget.sessionError");
  if (error.status === 0) return t("budget.apiUnavailable");
  return t("budget.apiOperationError");
}
