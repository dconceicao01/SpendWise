import type { Debt } from "@/lib/spendwise-api";
import {
  isOverdue,
  jointPayments,
  personBalances,
  totalsByCurrency,
  validateDebt,
} from "./debt-rules";

const debt = (values: Partial<Debt>): Debt => ({
  id: "debt",
  direction: "OWED_TO_ME",
  person_id: "ana",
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
    debt({ remaining: 7, direction: "I_OWE", person_id: "rui" }),
  ];
  expect(totalsByCurrency(debts, "OWED_TO_ME")).toEqual([
    { currency: "BRL", amount: 5 },
    { currency: "EUR", amount: 0.3 },
  ]);
  expect(totalsByCurrency([], "I_OWE")).toEqual([]);
});

it("weighs up both sides of each person before adding people together", () => {
  const debts = [
    debt({ remaining: 20 }),
    debt({ remaining: 15 }),
    debt({ remaining: 5, direction: "I_OWE" }),
    debt({ remaining: 8, direction: "I_OWE", person_id: "rui" }),
  ];
  expect(personBalances(debts.slice(0, 3))).toEqual([
    { currency: "EUR", amount: 30 },
  ]);
  expect(totalsByCurrency(debts, "OWED_TO_ME")).toEqual([
    { currency: "EUR", amount: 30 },
  ]);
  expect(totalsByCurrency(debts, "I_OWE")).toEqual([
    { currency: "EUR", amount: 8 },
  ]);
});

it("tells apart people who are even from people without unpaid debts", () => {
  const even = [debt({}), debt({ direction: "I_OWE" })];
  expect(personBalances(even)).toEqual([{ currency: "EUR", amount: 0 }]);
  expect(totalsByCurrency(even, "OWED_TO_ME")).toEqual([]);
  expect(personBalances([debt({ remaining: 0 })])).toEqual([]);
});

it("shows a payment for several debts as the amount that changed hands", () => {
  const part = (id: string, amount: number) => ({
    id,
    amount,
    paid_on: "2026-12-20",
    joint_id: "joint",
  });
  const debts = [
    debt({
      id: "a",
      payments: [
        part("p1", 20),
        { id: "own", amount: 1, paid_on: "2026-12-10", joint_id: null },
      ],
    }),
    debt({ id: "b", payments: [part("p2", 15)] }),
    debt({ id: "c", direction: "I_OWE", payments: [part("p3", 5)] }),
  ];
  expect(jointPayments(debts)).toEqual([
    {
      id: "joint",
      part: { debtId: "a", paymentId: "p1" },
      paidOn: "2026-12-20",
      currency: "EUR",
      amount: 30,
    },
  ]);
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
