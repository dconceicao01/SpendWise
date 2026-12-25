import { useCallback } from "react";
import { useTranslation } from "react-i18next";

/** Writes amounts the way the chosen language does. */
export function useTripMoney() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  return useCallback(
    (amount: number, currency: string) => {
      try {
        return new Intl.NumberFormat(language, {
          style: "currency",
          currency,
        }).format(amount);
      } catch {
        return `${amount} ${currency}`;
      }
    },
    [language],
  );
}
