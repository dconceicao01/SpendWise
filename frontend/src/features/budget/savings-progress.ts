import { currencyDecimals } from "@/lib/money";

/** Estimate the same positive remainder used when a period closes. */
export function estimateSavingsContribution(
  remaining: number,
  periodReserved: number,
  percentage: number | null,
  target: number | null,
  confirmed: number,
  currency: string,
): number | null {
  if (percentage === null) return null;
  const available = Math.max(remaining - periodReserved, 0);
  // Rounded down like the database does. toFixed hides binary rounding errors.
  const scale = 10 ** currencyDecimals(currency);
  const parts = Number(((available * percentage * scale) / 100).toFixed(4));
  const estimate = Math.floor(parts) / scale;
  return target === null
    ? estimate
    : Math.min(estimate, Math.max(target - confirmed, 0));
}

export function nextCalendarDate(date: string): string {
  const next = new Date(date + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export function savingsProgressPercent(
  confirmed: number,
  target: number | null,
): number | null {
  if (target === null || target <= 0) return null;
  return Math.min(100, Math.max(0, (confirmed / target) * 100));
}
