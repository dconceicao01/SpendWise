import type { Debt } from "@/lib/spendwise-api";
import { isOverdue, totalsByCurrency, validateDebt } from "./debt-rules";

const debt = (values: Partial<Debt>): Debt => ({
  id: "debt",
  direction: "OWED_TO_ME",
  person_name: "Ana",
  currency_code: "EUR",
  amount: 20,
  remaining: 20,
  incurred_on: "2026-12-01",
  due_on: null,
  note: null,
  payments: [],
  ...values,
});
const form = {
  direction: "I_OWE" as const,
  person: " Rui ",
  amount: "12,50",
  currency: "eur",
  date: "2026-12-01",
  dueDate: null,
  note: " ",
};

it("adds what is left in each currency separately", () => {
  const debts = [
    debt({ remaining: 0.1 }),
    debt({ remaining: 0.2 }),
    debt({ remaining: 5, currency_code: "BRL" }),
    debt({ remaining: 0 }),
    debt({ remaining: 7, direction: "I_OWE" }),
  ];
  expect(totalsByCurrency(debts, "OWED_TO_ME")).toEqual([
    { currency: "BRL", amount: 5 },
    { currency: "EUR", amount: 0.3 },
  ]);
  expect(totalsByCurrency([], "I_OWE")).toEqual([]);
});

it("marks only unpaid debts past their due date as overdue", () => {
  const late = debt({ due_on: "2026-12-23" });
  expect(isOverdue(late, "2026-12-24")).toBe(true);
  expect(isOverdue(late, "2026-12-23")).toBe(false);
  expect(isOverdue({ ...late, remaining: 0 }, "2026-12-24")).toBe(false);
  expect(isOverdue(debt({}), "2026-12-24")).toBe(false);
});

it("cleans the details of a debt before saving", () => {
  expect(validateDebt(form, 0)).toEqual({
    input: {
      direction: "I_OWE",
      person_name: "Rui",
      currency_code: "EUR",
      amount: 12.5,
      incurred_on: "2026-12-01",
      due_on: null,
      note: null,
    },
  });
});

it("reports every field that needs attention", () => {
  expect(
    validateDebt(
      {
        ...form,
        person: " ",
        amount: "0",
        currency: "€",
        dueDate: "2026-11-30",
      },
      0,
    ),
  ).toEqual({
    errors: { person: true, amount: true, currency: true, dueDate: true },
  });
  expect(validateDebt(form, 13)).toEqual({ errors: { amountPaid: true } });
});
