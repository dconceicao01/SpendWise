import {
  isValidDate,
  numberValue,
} from "@/features/budget/workspace/workspace-rules";
import type { Debt, DebtDirection, DebtInput } from "@/lib/spendwise-api";

// The database keeps four decimals, so whole ten-thousandths add up exactly.
const scale = 10_000;

/** Above zero when the other person owes, below zero when the owner does. */
export type Balance = { currency: string; amount: number };

function signed(direction: DebtDirection, amount: number) {
  const units = Math.round(amount * scale);
  return direction === "OWED_TO_ME" ? units : -units;
}

function addTo(totals: Map<string, number>, key: string, units: number) {
  totals.set(key, (totals.get(key) ?? 0) + units);
}

function sorted(totals: Map<string, number>): Balance[] {
  return [...totals]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, units]) => ({ currency, amount: units / scale }));
}

/**
 * What is left between the owner and one person, in each currency with unpaid
 * debts. The amount is zero when both sides cancel out.
 */
export function personBalances(debts: Debt[]) {
  const totals = new Map<string, number>();
  for (const debt of debts)
    if (debt.remaining)
      addTo(totals, debt.currency_code, signed(debt.direction, debt.remaining));
  return sorted(totals);
}

export function debtsByPerson(debts: Debt[]) {
  const people = new Map<string, Debt[]>();
  for (const debt of debts)
    people.set(debt.person_id, [...(people.get(debt.person_id) ?? []), debt]);
  return people;
}

/** Adds up the balance of each person, so that it matches the list of people. */
export function totalsByCurrency(debts: Debt[], direction: DebtDirection) {
  const totals = new Map<string, number>();
  for (const personDebts of debtsByPerson(debts).values())
    for (const { currency, amount } of personBalances(personDebts)) {
      const units = signed(direction, amount);
      if (units > 0) addTo(totals, currency, units);
    }
  return sorted(totals);
}

export type JointPayment = {
  id: string;
  /** Removing any part removes the whole payment. */
  part: { debtId: string; paymentId: string };
  paidOn: string;
  currency: string;
  amount: number;
};

/** Payments that covered several debts of one person, most recent first. */
export function jointPayments(debts: Debt[]): JointPayment[] {
  const joint = new Map<string, JointPayment & { units: number }>();
  for (const debt of debts)
    for (const payment of debt.payments) {
      if (!payment.joint_id) continue;
      const units = signed(debt.direction, payment.amount);
      const found = joint.get(payment.joint_id);
      if (found) found.units += units;
      else
        joint.set(payment.joint_id, {
          id: payment.joint_id,
          part: { debtId: debt.id, paymentId: payment.id },
          paidOn: payment.paid_on,
          currency: debt.currency_code,
          amount: 0,
          units,
        });
    }
  return [...joint.values()]
    .map(({ units, ...payment }) => ({
      ...payment,
      amount: Math.abs(units) / scale,
    }))
    .sort((left, right) => right.paidOn.localeCompare(left.paidOn));
}

export function hasJointPayment(debt: Debt) {
  return debt.payments.some((payment) => payment.joint_id);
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
