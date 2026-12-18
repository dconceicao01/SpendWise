type PeriodDates = { starts_on: string; ends_on: string };

// Prefer today's period, then the earliest upcoming period. Keep the latest
// historical period available when a budget has already ended.
export function suggestBudgetPeriod<T extends PeriodDates>(
  periods: T[],
  date: string,
): T | undefined {
  const ordered = [...periods].sort((a, b) =>
    a.starts_on.localeCompare(b.starts_on),
  );
  return (
    ordered.find(
      (period) => period.starts_on <= date && date <= period.ends_on,
    ) ??
    ordered.find((period) => period.starts_on > date) ??
    ordered.at(-1)
  );
}

export function suggestPeriodDate(period: PeriodDates, date: string): string {
  if (date < period.starts_on) return period.starts_on;
  if (date > period.ends_on) return period.ends_on;
  return date;
}
