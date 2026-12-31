import type { TFunction } from "i18next";
import { formatDay } from "@/features/budget/format-date";
import { formatMoney } from "@/features/debts/debt-rules";
import type {
  BankAnswer,
  BankConnection,
  BankNotice,
  BankTransaction,
} from "./bank-types";

const dayInMs = 86_400_000;

export function splitWaiting(transactions: BankTransaction[]) {
  return {
    ready: transactions.filter(({ suggestion }) => suggestion.ready),
    needsYou: transactions.filter(({ suggestion }) => !suggestion.ready),
  };
}

export function signedAmount(transaction: BankTransaction, language: string) {
  const amount = formatMoney(
    transaction.amount,
    transaction.currency_code,
    language,
  );
  return `${transaction.direction === "IN" ? "+" : "-"}${amount}`;
}

/**
 * How much the waiting list would change what is left in this budget and period.
 * Only what is new counts: not what is already there, moved between accounts or
 * still a question of what it is.
 */
export function effectOnBudget(
  transactions: BankTransaction[],
  budgetId: string,
  period: { starts_on: string; ends_on: string },
) {
  const cents = transactions
    .filter(
      ({ occurred_on: day, suggestion }) =>
        suggestion.budget_id === budgetId &&
        day >= period.starts_on &&
        day <= period.ends_on &&
        (suggestion.kind === "EXPENSE" ||
          (suggestion.kind === "INCOME" && suggestion.ready)),
    )
    .reduce(
      (total, { amount, direction }) =>
        total + (direction === "IN" ? 1 : -1) * Math.round(amount * 100),
      0,
    );
  return cents / 100;
}

function dayInWords(
  day: string,
  t: TFunction,
  language: string,
  today: string,
) {
  const daysAgo = Math.round((Date.parse(today) - Date.parse(day)) / dayInMs);
  if (daysAgo === 0) return t("bank.today");
  if (daysAgo === 1) return t("bank.yesterday");
  return t("bank.onDay", { date: formatDay(day, language, today) });
}

type Reply = {
  label: string;
  /** The answer the bank's data points to. */
  isMain?: boolean;
  /** Without one, the reply opens the details to choose there. */
  answer?: BankAnswer;
  /** Chosen beforehand in the details. */
  categoryId?: string;
};

/** The one short question for a transaction, and its quick replies. */
export function askAbout(
  transaction: BankTransaction,
  t: TFunction,
  language: string,
  today: string,
): { question: string; replies: Reply[] } {
  const { direction, suggestion } = transaction;
  const isIncome = direction === "IN";
  const ignore: BankAnswer = { action: "IGNORE" };
  const money = (amount = 0) =>
    formatMoney(amount, transaction.currency_code, language);
  const whatItIs: Reply = isIncome
    ? {
        label: t("bank.answer.isIncome"),
        ...(suggestion.budget_id
          ? {
              answer: {
                action: "INCOME",
                details: { budget_id: suggestion.budget_id },
              },
            }
          : {}),
      }
    : { label: t("bank.answer.isExpense") };

  switch (suggestion.kind) {
    case "OWN_TRANSFER":
      return {
        question: t("bank.ask.transfer"),
        replies: [
          { label: t("bank.answer.ignore"), isMain: true, answer: ignore },
          { label: whatItIs.label },
        ],
      };
    case "CASH":
      return {
        question: t("bank.ask.cash"),
        replies: [
          { label: t("bank.answer.yes") },
          { label: t("bank.answer.each"), answer: ignore },
        ],
      };
    case "OTHER_MEMBER":
      return {
        question: t("bank.ask.otherMember", {
          name: suggestion.member_name ?? t("bank.ask.someone"),
        }),
        replies: [
          {
            label: t("bank.answer.ignoreMine"),
            isMain: true,
            answer: { action: "LINK", details: linkOf(transaction) },
          },
          {
            label: t("bank.answer.isAnother"),
            answer: { action: "NOT_THE_SAME" },
          },
        ],
      };
    case "RECURRING":
    case "DUPLICATE": {
      const when = dayInWords(
        suggestion.match_on ?? transaction.occurred_on,
        t,
        language,
        today,
      );
      return {
        question: isIncome
          ? t("bank.ask.duplicateIncome", { when })
          : t("bank.ask.duplicate", { title: suggestion.match_title, when }),
        replies: [
          {
            label: t(isIncome ? "bank.answer.sameIncome" : "bank.answer.same"),
            isMain: true,
            answer: { action: "LINK", details: linkOf(transaction) },
          },
          {
            label: t(
              isIncome ? "bank.answer.anotherIncome" : "bank.answer.another",
            ),
            answer: { action: "NOT_THE_SAME" },
          },
        ],
      };
    }
    case "REFUND":
      return {
        question: t("bank.ask.refund", {
          amount: money(suggestion.match_amount),
        }),
        replies: [
          {
            label: t("bank.answer.discount"),
            isMain: true,
            answer: {
              action: "REFUND",
              details: { expense_id: suggestion.expense_id },
            },
          },
          {
            label: t("bank.answer.somethingElse"),
            answer: { action: "NOT_THE_SAME" },
          },
        ],
      };
    case "DEBT":
    case "SETTLEMENT":
      return {
        question: t(isIncome ? "bank.ask.owesYou" : "bank.ask.youOwe", {
          name: suggestion.member_name,
          amount: money(suggestion.match_amount),
        }),
        replies: [
          {
            label: t(
              suggestion.kind === "DEBT"
                ? "bank.answer.payDebt"
                : "bank.answer.settle",
            ),
            isMain: true,
            answer:
              suggestion.kind === "DEBT"
                ? {
                    action: "DEBT",
                    details: { person_id: suggestion.person_id },
                  }
                : {
                    action: "SETTLEMENT",
                    details: {
                      budget_id: suggestion.budget_id,
                      member_id: suggestion.member_id,
                    },
                  },
          },
          // A shared budget's suggestion says where to settle, not where income goes.
          suggestion.kind === "DEBT" ? whatItIs : { label: whatItIs.label },
        ],
      };
    case "INCOME":
      return {
        question: t("bank.ask.income"),
        replies: [
          suggestion.budget_id
            ? {
                label: t("bank.answer.yes"),
                isMain: true,
                answer: {
                  action: "INCOME",
                  details: { budget_id: suggestion.budget_id, remember: true },
                },
              }
            : { label: t("bank.answer.yes") },
          { label: t("bank.answer.ignore"), answer: ignore },
        ],
      };
    case "EXPENSE":
      if (!suggestion.budget_id || !suggestion.options?.length)
        return {
          question: t("bank.ask.budget"),
          replies: [
            { label: t("bank.answer.choose") },
            { label: t("bank.answer.ignore"), answer: ignore },
          ],
        };
      return {
        question: t("bank.ask.category"),
        replies: [
          ...suggestion.options.map((option) => ({
            label: option.category_name,
            categoryId: option.category_id,
            ...(option.label_id
              ? {
                  answer: {
                    action: "EXPENSE" as const,
                    details: {
                      budget_id: suggestion.budget_id,
                      category_id: option.category_id,
                      label_id: option.label_id,
                      paid_by_member_id: suggestion.paid_by_member_id,
                      remember: true,
                    },
                  },
                }
              : {}),
          })),
          { label: t("bank.answer.other") },
        ],
      };
  }
}

function linkOf({ suggestion }: BankTransaction) {
  return { link_kind: suggestion.link_kind, link_id: suggestion.link_id };
}

/** What a sure transaction will become, in one line. */
export function readyDescription(transaction: BankTransaction, t: TFunction) {
  const { direction, suggestion } = transaction;
  if (suggestion.kind === "RECURRING")
    return t(direction === "IN" ? "bank.recurringIncome" : "bank.recurring");
  return [
    suggestion.budget_name,
    direction === "IN" ? t("bank.income") : suggestion.category_name,
  ].join(" · ");
}

export function permissionState(connection: BankConnection, now: number) {
  const left = Date.parse(connection.valid_until) - now;
  if (left <= 0) return "ended";
  return left < 7 * dayInMs ? "ending" : "valid";
}

/** The text of the phone's notifications, or none when there is nothing new. */
export function noticeTexts(
  notice: BankNotice,
  t: TFunction,
  language: string,
) {
  const texts: { title: string; body: string; opens: "list" | "profile" }[] =
    [];
  if (notice.count) {
    const money = (key: "out" | "in", amount?: number) =>
      amount && notice.currency_code
        ? [
            t(`bank.notice.${key}`, {
              amount: formatMoney(amount, notice.currency_code, language),
            }),
          ]
        : [];
    const amounts = notice.hide_amounts
      ? []
      : [...money("out", notice.money_out), ...money("in", notice.money_in)];
    texts.push({
      title: t("bank.notice.new", { count: notice.count }),
      body: amounts.join(" · ") || t("bank.notice.tap"),
      opens: "list",
    });
  }
  if (notice.waiting)
    texts.push({
      title: t("bank.waiting", { count: notice.waiting }),
      body: t("bank.notice.waitingText", { count: notice.waiting }),
      opens: "list",
    });
  if (notice.permission_ends_on)
    texts.push({
      title: t("bank.notice.permission", {
        date: new Intl.DateTimeFormat(language, {
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        }).format(new Date(notice.permission_ends_on)),
      }),
      body: t("bank.notice.permissionText"),
      opens: "profile",
    });
  return texts;
}
