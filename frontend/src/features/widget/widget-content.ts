import type { TFunction } from "i18next";
import type { CategoryBalance } from "@/features/budget/budget-summary";
import { formatPeriod } from "@/features/budget/format-date";
import {
  amountPerDay,
  byUrgency,
  categoryUsage,
  daysLeftInPeriod,
} from "@/features/budget/spending-left";

type WidgetMessage = { title: string; text: string; button: string };

/**
 * What the phone's widget shows, already written in the app's language. The
 * widget has no access to the account: it only chooses what to show from this.
 */
export type WidgetContent = {
  message?: WidgetMessage;
  budget?: {
    id: string;
    name: string;
    title: string;
    amount: string;
    overspent: boolean;
    /** The line below the amount, for each day until the period ends. */
    days: Record<string, string>;
    categoriesTitle: string;
    categories: {
      name: string;
      left: string;
      overspent: boolean;
      percentage: number;
    }[];
    hidden: { amount: string; note: string; left: string };
    /** Shown once the period ends, until the app is opened again. */
    ended: WidgetMessage;
    labels: { add: string; hide: string; show: string };
  };
};

const shownCategories = 3;

export function widgetMessage(
  kind: "signedOut" | "empty",
  t: TFunction,
): WidgetContent {
  return {
    message:
      kind === "signedOut"
        ? {
            title: "SpendWise",
            text: t("widget.signedOut"),
            button: t("widget.signIn"),
          }
        : {
            title: "SpendWise",
            text: t("widget.empty"),
            button: t("widget.open"),
          },
  };
}

function datesBetween(first: string, last: string) {
  const dates: string[] = [];
  const day = new Date(`${first}T00:00:00Z`);
  for (let date = first; date <= last; date = day.toISOString().slice(0, 10)) {
    dates.push(date);
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}

/** Null when the period is not the current one: the widget is only about now. */
export function widgetBudget({
  budget,
  categoryBalances,
  formatAmount,
  income,
  language,
  left,
  period,
  t,
  today,
}: {
  budget: { id: string; name: string };
  categoryBalances: CategoryBalance[];
  formatAmount: Intl.NumberFormat;
  income: number;
  language: string;
  left: number;
  period: { starts_on: string; ends_on: string };
  t: TFunction;
  today: string;
}): WidgetContent | null {
  if (daysLeftInPeriod(period, today) === null) return null;
  const overspent = left < 0;
  const periodName = formatPeriod(period, language);

  function dayText(date: string) {
    const daysLeft = daysLeftInPeriod(period, date);
    if (left > 0 && daysLeft === 1) return t("widget.lastDay");
    if (left > 0 && daysLeft)
      return t("widget.perDay", {
        amount: formatAmount.format(amountPerDay(left, daysLeft)),
        days: daysLeft,
      });
    return income === 0 && !overspent ? t("widget.noIncome") : periodName;
  }

  const zero = formatAmount.formatToParts(0);
  const currency = zero.find((part) => part.type === "currency")?.value ?? "";
  const hiddenAmount =
    zero[0]?.type === "currency" ? `${currency} ••••` : `•••• ${currency}`;
  // The name of a period is a month only when it is exactly one.
  const isMonth = !periodName.includes("–");

  return {
    budget: {
      id: budget.id,
      name: budget.name,
      title: t(overspent ? "dashboard.overspentTitle" : "dashboard.leftTitle"),
      amount: formatAmount.format(Math.abs(left)),
      overspent,
      days: Object.fromEntries(
        datesBetween(today, period.ends_on).map((date) => [
          date,
          dayText(date),
        ]),
      ),
      categoriesTitle: t("widget.categories"),
      categories: byUrgency(categoryBalances)
        .slice(0, shownCategories)
        .map((item) => {
          const usage = categoryUsage(item);
          return {
            name: item.category.name,
            left: formatAmount.format(item.balance),
            overspent: usage.overspent,
            percentage: Math.round(usage.percentage),
          };
        }),
      hidden: {
        amount: hiddenAmount,
        note: t("widget.hidden"),
        left: "••••",
      },
      ended: {
        title: t(isMonth ? "widget.newMonth" : "widget.newPeriod"),
        text: t("widget.newPeriodText"),
        button: t("widget.open"),
      },
      labels: {
        add: t("widget.add"),
        hide: t("widget.hide"),
        show: t("widget.show"),
      },
    },
  };
}
