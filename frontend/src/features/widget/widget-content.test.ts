import i18n, { i18nReady } from "@/i18n/i18n";
import type { CategoryBalance } from "@/features/budget/budget-summary";
import { widgetBudget, widgetMessage } from "./widget-content";

const category = (name: string, allocated: number, spent: number) =>
  ({
    category: { id: name, name },
    allocated,
    spent,
    adjusted: 0,
    balance: allocated - spent,
  }) as CategoryBalance;

const december = { starts_on: "2026-12-01", ends_on: "2026-12-31" };

function content(overrides: Partial<Parameters<typeof widgetBudget>[0]> = {}) {
  return widgetBudget({
    budget: { id: "b1", name: "Casa partilhada" },
    categoryBalances: [
      category("Supermercado", 375, 188.05),
      category("Limpeza", 100, 10),
      category("Renda", 675, 620),
      category("Lazer", 75, 96),
    ],
    formatAmount: new Intl.NumberFormat("en", {
      style: "currency",
      currency: "EUR",
    }),
    income: 1500,
    language: i18n.language,
    left: 444.85,
    period: december,
    t: i18n.t,
    today: "2026-12-29",
    ...overrides,
  })?.budget;
}

beforeAll(async () => {
  await i18nReady;
  await i18n.changeLanguage("en");
});

describe("the budget on the widget", () => {
  it("has the amount left and a line for each day until the period ends", () => {
    expect(content()).toMatchObject({
      id: "b1",
      name: "Casa partilhada",
      title: "Left to spend",
      amount: "€444.85",
      overspent: false,
      days: {
        "2026-12-29": "€148.28 a day\nfor the 3 days left",
        "2026-12-30": "€222.42 a day\nfor the 2 days left",
        "2026-12-31": "Today is the last day",
      },
      hidden: { amount: "€ ••••" },
      ended: { title: "A new month started" },
    });
    expect(Object.keys(content()!.days)).toHaveLength(3);
  });

  it("shows the three categories closest to their limit", () => {
    expect(content()!.categories).toEqual([
      { name: "Lazer", left: "-€21.00", overspent: true, percentage: 100 },
      { name: "Renda", left: "€55.00", overspent: false, percentage: 92 },
      {
        name: "Supermercado",
        left: "€186.95",
        overspent: false,
        percentage: 50,
      },
    ]);
  });

  it("says when too much was spent, and when there is no income yet", () => {
    expect(content({ left: -36.2 })).toMatchObject({
      title: "Overspent by",
      amount: "€36.20",
      overspent: true,
      days: { "2026-12-29": "December 2026" },
    });
    expect(content({ left: 0, income: 0 })).toMatchObject({
      overspent: false,
      days: { "2026-12-29": "Add an income to start" },
    });
  });

  it("is only about the current period", () => {
    expect(content({ today: "2027-01-01" })).toBeUndefined();
    expect(content({ today: "2026-11-30" })).toBeUndefined();
    const week = { starts_on: "2026-12-28", ends_on: "2027-01-03" };
    expect(content({ period: week })).toMatchObject({
      ended: { title: "A new period started" },
    });
  });

  it("keeps the currency where the language writes it when hidden", () => {
    const formatAmount = new Intl.NumberFormat("pt-PT", {
      style: "currency",
      currency: "EUR",
    });
    expect(content({ formatAmount })!.hidden.amount).toBe("•••• €");
  });
});

it("has no numbers after signing out", () => {
  expect(widgetMessage("signedOut", i18n.t)).toEqual({
    message: {
      title: "SpendWise",
      text: "Sign in to see how much you can spend.",
      button: "Sign in",
    },
  });
});
