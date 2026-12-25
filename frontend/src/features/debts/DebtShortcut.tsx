import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/auth-context";
import { DashboardShortcut } from "@/features/budget/workspace/DashboardCards";
import { spendwiseApi, type DebtList } from "@/lib/spendwise-api";
import { formatMoney, totalsByCurrency } from "./debt-rules";

/** Hidden until the debts are known, so Home works the same without them. */
export function DebtShortcut() {
  const { t, i18n } = useTranslation();
  const accessToken = useAuth().session?.access_token;
  const [list, setList] = useState<DebtList | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!accessToken) return;
      let isCurrent = true;
      void spendwiseApi
        .listDebts(accessToken)
        .then((next) => isCurrent && setList(next))
        .catch(() => undefined);
      return () => {
        isCurrent = false;
      };
    }, [accessToken]),
  );

  if (!list?.available) return null;
  const summary = (["OWED_TO_ME", "I_OWE"] as const).flatMap((direction) => {
    const totals = totalsByCurrency(list.debts, direction);
    if (!totals.length) return [];
    const amounts = totals
      .map(({ currency, amount }) =>
        formatMoney(amount, currency, i18n.language),
      )
      .join(" + ");
    return `${t(direction === "OWED_TO_ME" ? "debts.owedToMe" : "debts.iOwe")}: ${amounts}`;
  });
  return (
    <DashboardShortcut
      title={t("debts.title")}
      description={summary.join(" · ") || t("debts.shortcutHint")}
      action={t("debts.open")}
      onPress={() => router.push("/debts")}
    />
  );
}
