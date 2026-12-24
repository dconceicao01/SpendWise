import type { ExpenseEntry } from "@/lib/spendwise-api";

/** What an expense is worth now, after any corrections to its amount. */
export function currentExpenseAmount(
  expense: Pick<ExpenseEntry, "amount" | "corrected_amount">,
) {
  return expense.corrected_amount ?? expense.amount;
}

/**
 * The balance change that turns an expense into a new amount. The first amount
 * stays on record. A cheaper expense gives money back, so the change is positive.
 */
export function expenseCorrection(
  expense: Pick<ExpenseEntry, "amount" | "corrected_amount">,
  newAmount: number,
) {
  return Number((currentExpenseAmount(expense) - newAmount).toFixed(4));
}
