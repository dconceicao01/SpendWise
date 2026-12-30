import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { moneyFormat } from "@/lib/money";

/** Writes amounts the way the chosen language does. */
export function useTripMoney() {
  const { i18n } = useTranslation();
  const language = i18n.language;
  return useCallback(
    (amount: number, currency: string) => {
      try {
        return moneyFormat(language, currency).format(amount);
      } catch {
        return `${amount} ${currency}`;
      }
    },
    [language],
  );
}
