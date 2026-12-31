import i18n from "@/i18n/i18n";
import {
  askAbout,
  effectOnBudget,
  noticeTexts,
  permissionState,
  splitWaiting,
} from "./bank-rules";
import type { BankSuggestion, BankTransaction } from "./bank-types";

const transaction = (
  suggestion: Partial<BankSuggestion>,
  values: Partial<BankTransaction> = {},
): BankTransaction => ({
  id: "one",
  direction: "OUT",
  amount: 23.4,
  currency_code: "EUR",
  occurred_on: "2026-12-30",
  counterparty: "Pingo Doce",
  account_name: "Conta à ordem",
  ...values,
  suggestion: {
    kind: "EXPENSE",
    ready: false,
    budget_id: "mine",
    ...suggestion,
  },
});
const ask = (value: BankTransaction) =>
  askAbout(value, i18n.t, "pt-PT", "2026-12-30");

beforeAll(() => i18n.changeLanguage("pt"));

it("separates what is sure from what needs the person", () => {
  const sure = transaction({ ready: true });
  const unsure = transaction({});
  expect(splitWaiting([unsure, sure])).toEqual({
    ready: [sure],
    needsYou: [unsure],
  });
});

it("only counts what is new in this budget and period", () => {
  const period = { starts_on: "2026-12-01", ends_on: "2026-12-31" };
  const waiting = [
    transaction({}),
    transaction(
      { kind: "INCOME", ready: true },
      { direction: "IN", amount: 100.1 },
    ),
    // Maybe not an income, already counted, elsewhere or another month.
    transaction({ kind: "INCOME" }, { direction: "IN", amount: 5 }),
    transaction({ kind: "DUPLICATE" }),
    transaction({ kind: "RECURRING", ready: true }),
    transaction({ kind: "OWN_TRANSFER" }),
    transaction({ budget_id: "other" }),
    transaction({}, { occurred_on: "2027-01-01" }),
  ];
  expect(effectOnBudget(waiting, "mine", period)).toBe(76.7);
});

it("confirms an expense in one tap only when the type is known", () => {
  const { question, replies } = ask(
    transaction({
      paid_by_member_id: "me",
      options: [
        { category_id: "food", category_name: "Compras", label_id: "shop" },
        { category_id: "home", category_name: "Casa", label_id: null },
      ],
    }),
  );
  expect(question).toBe("Que categoria é?");
  expect(replies).toEqual([
    {
      label: "Compras",
      categoryId: "food",
      answer: {
        action: "EXPENSE",
        details: {
          budget_id: "mine",
          category_id: "food",
          label_id: "shop",
          paid_by_member_id: "me",
          remember: true,
        },
      },
    },
    { label: "Casa", categoryId: "home" },
    { label: "Outra" },
  ]);
});

it("links to what is already there instead of counting it twice", () => {
  const { question, replies } = ask(
    transaction({
      kind: "DUPLICATE",
      match_title: "Jantar",
      match_on: "2026-12-29",
      link_kind: "EXPENSE",
      link_id: "dinner",
    }),
  );
  expect(question).toBe("É a despesa “Jantar” que adicionaste ontem?");
  expect(replies.map(({ answer }) => answer)).toEqual([
    { action: "LINK", details: { link_kind: "EXPENSE", link_id: "dinner" } },
    { action: "NOT_THE_SAME" },
  ]);
});

it("knows when the bank's permission needs attention", () => {
  const now = Date.parse("2026-12-30T10:00:00Z");
  const state = (valid_until: string) =>
    permissionState({ valid_until } as never, now);
  expect(state("2027-06-01T00:00:00Z")).toBe("valid");
  expect(state("2027-01-05T00:00:00Z")).toBe("ending");
  expect(state("2026-12-30T09:00:00Z")).toBe("ended");
});

describe("notifications", () => {
  const notice = {
    count: 3,
    hide_amounts: false,
    currency_code: "EUR",
    money_out: 77.7,
  };
  it("says how much went out and leaves out what is empty", () => {
    expect(noticeTexts(notice, i18n.t, "pt-PT")).toEqual([
      {
        title: "3 novos por confirmar",
        body: expect.stringMatching(/^Saíram \D*77,70\D*$/),
        opens: "list",
      },
    ]);
  });
  it("hides amounts when asked, and stays quiet without news", () => {
    expect(
      noticeTexts({ ...notice, hide_amounts: true }, i18n.t, "pt-PT")[0].body,
    ).toBe("Toca para ver.");
    expect(noticeTexts({}, i18n.t, "pt-PT")).toEqual([]);
    expect(noticeTexts({ count: 0 }, i18n.t, "pt-PT")).toEqual([]);
  });
  it("reminds of what still waits for an answer", () => {
    expect(noticeTexts({ waiting: 3 }, i18n.t, "pt-PT")).toEqual([
      {
        title: "3 por confirmar",
        body: "Continuam à espera da tua resposta.",
        opens: "list",
      },
    ]);
    expect(noticeTexts({ waiting: 1 }, i18n.t, "pt-PT")[0].body).toBe(
      "Continua à espera da tua resposta.",
    );
  });
  it("warns that the permission is ending", () => {
    expect(
      noticeTexts({ permission_ends_on: "2027-01-06" }, i18n.t, "pt-PT"),
    ).toEqual([
      {
        title: "A autorização do banco termina a 6 de janeiro",
        body: "Toca para renovar.",
        opens: "profile",
      },
    ]);
  });
});
