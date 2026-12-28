import { useEffect, useState } from "react";
import type { TFunction } from "i18next";
import {
  spendwiseApi,
  type DebtDirection,
  type DebtList,
} from "@/lib/spendwise-api";
import { formatMoney, totalsByCurrency } from "./debt-rules";

/** Null until the debts are known, so other screens work without them. */
export function useDebtList(accessToken: string) {
  const [list, setList] = useState<DebtList | null>(null);
  useEffect(() => {
    let isCurrent = true;
    void spendwiseApi
      .listDebts(accessToken)
      .then((next) => isCurrent && setList(next))
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [accessToken]);
  return list;
}

/** What is owed on each side, or nothing when everything is paid. */
export function debtSummary(list: DebtList, t: TFunction, language: string) {
  const directions: DebtDirection[] = ["OWED_TO_ME", "I_OWE"];
  return directions
    .flatMap((direction) => {
      const totals = totalsByCurrency(list.debts, direction);
      if (!totals.length) return [];
      const amounts = totals
        .map(({ currency, amount }) => formatMoney(amount, currency, language))
        .join(" + ");
      return `${t(direction === "OWED_TO_ME" ? "debts.owedToMe" : "debts.iOwe")}: ${amounts}`;
    })
    .join(" · ");
}
