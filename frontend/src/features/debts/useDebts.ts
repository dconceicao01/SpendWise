import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  SpendWiseApiError,
  spendwiseApi,
  type DebtList,
} from "@/lib/spendwise-api";

/** Loads the signed-in person's debts. Every change answers with the new list. */
export function useDebts(accessToken: string) {
  const { t } = useTranslation();
  const [list, setList] = useState<DebtList | null>(null);
  const [currency, setCurrency] = useState("EUR");
  const [hasFailed, setHasFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    setHasFailed(false);
    try {
      setList(await spendwiseApi.listDebts(accessToken));
    } catch {
      setHasFailed(true);
    }
  }, [accessToken]);

  // Also when coming back from a person, whose debts may have changed.
  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => void load(), 0);
      return () => clearTimeout(timer);
    }, [load]),
  );

  // Only a suggestion for new debts, so a failure here is not shown.
  useEffect(() => {
    if (!accessToken) return;
    let isCurrent = true;
    void spendwiseApi
      .getProfile(accessToken)
      .then((profile) => {
        if (isCurrent && profile.default_currency)
          setCurrency(profile.default_currency);
      })
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [accessToken]);

  /** Resolves to true when the change was saved. */
  async function change(
    operation: (token: string) => Promise<DebtList>,
    conflictMessage = t("debts.conflict"),
  ) {
    setIsSaving(true);
    setError("");
    try {
      setList(await operation(accessToken));
      return true;
    } catch (failure) {
      const status = failure instanceof SpendWiseApiError ? failure.status : 0;
      setError(
        status === 409
          ? conflictMessage
          : status === 503
            ? t("debts.unavailable")
            : t("common.error"),
      );
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  return {
    change,
    clearError: () => setError(""),
    currency,
    error,
    hasFailed,
    isSaving,
    list,
    load,
  };
}

export type Debts = ReturnType<typeof useDebts>;
