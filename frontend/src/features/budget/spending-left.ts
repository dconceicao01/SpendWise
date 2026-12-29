import type { CategoryBalance } from "@/features/budget/budget-summary";

/** Days from a date to the end of a period, both included. Null outside it. */
export function daysLeftInPeriod(
  period: { starts_on: string; ends_on: string },
  date: string,
): number | null {
  if (date < period.starts_on || date > period.ends_on) return null;
  const day = (value: string) => Date.parse(`${value}T00:00:00Z`) / 86_400_000;
  return day(period.ends_on) - day(date) + 1;
}

/** What can be spent on each of the days left, rounded down to the cent. */
export function amountPerDay(left: number, daysLeft: number) {
  return Math.floor((left / daysLeft) * 100) / 100;
}

/** How full a category's bar is, from 0 to 100, and whether it was overspent. */
export function categoryUsage(
  item: Pick<CategoryBalance, "allocated" | "spent" | "adjusted" | "balance">,
) {
  const available = item.allocated + item.adjusted;
  const overspent = item.balance < 0;
  const percentage = overspent
    ? 100
    : available > 0
      ? Math.min(Math.max((item.spent / available) * 100, 0), 100)
      : 0;
  return { available, overspent, percentage };
}

/** Overspent categories first, then those with the least left. */
export function byUrgency(balances: CategoryBalance[]): CategoryBalance[] {
  const usage = new Map(balances.map((item) => [item, categoryUsage(item)]));
  const rank = (item: CategoryBalance) =>
    usage.get(item)?.overspent ? 101 : (usage.get(item)?.percentage ?? 0);
  return [...balances].sort(
    (left, right) =>
      rank(right) - rank(left) ||
      (rank(left) > 100 ? left.balance - right.balance : 0),
  );
}
