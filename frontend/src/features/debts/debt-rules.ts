import {
  isValidDate,
  numberValue,
} from "@/features/budget/workspace/workspace-rules";
import type { Debt, DebtDirection, DebtInput } from "@/lib/spendwise-api";

// The database keeps four decimals, so whole ten-thousandths add up exactly.
const scale = 10_000;

export function totalsByCurrency(debts: Debt[], direction: DebtDirection) {
  const totals = new Map<string, number>();
  for (const debt of debts) {
    if (debt.direction !== direction || !debt.remaining) continue;
    totals.set(
      debt.currency_code,
      (totals.get(debt.currency_code) ?? 0) +
        Math.round(debt.remaining * scale),
    );
  }
  return [...totals]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, units]) => ({ currency, amount: units / scale }));
}

export function isOverdue(debt: Debt, today: string) {
  return Boolean(debt.remaining && debt.due_on && debt.due_on < today);
}

export function formatMoney(
  amount: number,
  currency: string,
  language: string,
) {
  return new Intl.NumberFormat(language, {
    style: "currency",
    currency,
    maximumFractionDigits: 4,
  }).format(amount);
}

export function formatDate(date: string, language: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(language);
}

export type DebtFormValues = {
  direction: DebtDirection;
  person: string;
  amount: string;
  currency: string;
  date: string;
  /** Null while there is no due date. */
  dueDate: string | null;
  note: string;
};
export type DebtFormErrors = Partial<
  Record<
    "person" | "amount" | "amountPaid" | "currency" | "date" | "dueDate",
    true
  >
>;

export function validateDebt(
  values: DebtFormValues,
  alreadyPaid: number,
): { input: DebtInput } | { errors: DebtFormErrors } {
  const errors: DebtFormErrors = {};
  const person = values.person.trim();
  const amount = numberValue(values.amount);
  const currency = values.currency.trim().toUpperCase();
  if (!person) errors.person = true;
  if (amount === null) errors.amount = true;
  else if (amount < alreadyPaid) errors.amountPaid = true;
  if (!/^[A-Z]{3}$/.test(currency)) errors.currency = true;
  if (!isValidDate(values.date)) errors.date = true;
  if (
    values.dueDate !== null &&
    (!isValidDate(values.dueDate) || values.dueDate < values.date)
  )
    errors.dueDate = true;
  if (amount === null || Object.keys(errors).length) return { errors };
  return {
    input: {
      direction: values.direction,
      person_name: person,
      currency_code: currency,
      amount,
      incurred_on: values.date,
      due_on: values.dueDate,
      note: values.note.trim() || null,
    },
  };
}
