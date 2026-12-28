import type { ExpenseEntry, IncomeEntry } from "@/lib/spendwise-api";

export type MovementFilter = "all" | "expense" | "income";
export type Movement =
  | { kind: "income"; id: string; date: string; entry: IncomeEntry }
  | { kind: "expense"; id: string; date: string; entry: ExpenseEntry };

/**
 * Incomes and expenses together, newest first. Each kind arrives in pages, so
 * days that one of them has not reached yet wait for its next page. Otherwise
 * older movements would later appear above others already on screen.
 */
export function listMovements(
  incomes: IncomeEntry[],
  expenses: ExpenseEntry[],
  hasMore: { income: boolean; expense: boolean },
  filter: MovementFilter,
): Movement[] {
  const incomeMovements = incomes.map((entry): Movement => ({
    kind: "income",
    id: entry.id,
    date: entry.occurred_on,
    entry,
  }));
  const expenseMovements = expenses.map((entry): Movement => ({
    kind: "expense",
    id: entry.id,
    date: entry.spent_on,
    entry,
  }));
  if (filter === "income") return incomeMovements;
  if (filter === "expense") return expenseMovements;

  const reached = [
    hasMore.income ? incomeMovements.at(-1)?.date : undefined,
    hasMore.expense ? expenseMovements.at(-1)?.date : undefined,
  ]
    .filter((date) => date !== undefined)
    .sort()
    .at(-1);
  return [...expenseMovements, ...incomeMovements]
    .filter((movement) => !reached || movement.date >= reached)
    .sort((left, right) => right.date.localeCompare(left.date));
}
