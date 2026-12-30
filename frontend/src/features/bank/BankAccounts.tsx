import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/auth-context";
import { styles } from "@/features/budget/workspace/styles";
import { ActionButton, Choice } from "@/features/budget/workspace/WorkspaceUi";
import { spendwiseApi, type Budget } from "@/lib/spendwise-api";
import { bankApi } from "./bank-api";
import { askForNotices } from "./bank-notices";
import {
  changeBank,
  loadBank,
  refreshBank,
  useBankOverview,
} from "./bank-store";
import { bankStyles } from "./bank-styles";
import type { BankAccount } from "./bank-types";
import { BankPage, SwitchRow } from "./BankUi";

type Choices = Pick<BankAccount, "budget_id" | "paid_by_me"> & {
  enabled: boolean;
};

/** Which accounts to connect, and where the transactions of each usually go. */
export function BankAccounts() {
  const { t } = useTranslation();
  const { isLoading, session } = useAuth();
  const { connection: connectionId } = useLocalSearchParams<{
    connection?: string;
  }>();
  const token = session?.access_token ?? "";
  const overview = useBankOverview();
  const connection = overview?.connections.find(
    ({ id }) => id === connectionId,
  );
  const [budgets, setBudgets] = useState<Budget[] | null>(null);
  const [changes, setChanges] = useState<Record<string, Partial<Choices>>>({});
  const [includePast, setIncludePast] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    let isCurrent = true;
    Promise.all([spendwiseApi.listBudgets(token), loadBank(token)])
      .then(([next]) => {
        if (isCurrent)
          setBudgets(
            next.filter(
              (budget) =>
                !budget.archived_at && budget.current_user_role !== "VIEWER",
            ),
          );
      })
      .catch(() => isCurrent && setError(t("common.error")));
    return () => {
      isCurrent = false;
    };
  }, [t, token]);

  const leave = () =>
    router.canGoBack() ? router.back() : router.replace("/");

  if (!isLoading && !session) return <Redirect href="/" />;
  if (!connection || !budgets)
    return (
      <BankPage
        back={{ title: t("bank.profile"), onPress: leave }}
        title={t("bank.whichAccounts")}
      >
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : (
          <ActivityIndicator color="#285c3c" />
        )}
      </BankPage>
    );

  const isNew = connection.accounts.every(({ enabled }) => enabled === null);
  const accounts = connection.accounts.map((account) => {
    const possible = budgets.filter(
      ({ currency_code: currency }) => currency === account.currency_code,
    );
    const change = changes[account.id];
    const budgetId = change?.budget_id ?? account.budget_id;
    return {
      account,
      possible,
      enabled: change?.enabled ?? account.enabled ?? false,
      paidByMe: change?.paid_by_me ?? account.paid_by_me,
      // With a single budget there is nothing to choose.
      budget:
        possible.find(({ id }) => id === budgetId) ??
        (possible.length === 1 ? possible[0] : undefined),
    };
  });
  const enabledCount = accounts.filter(({ enabled }) => enabled).length;
  const change = (id: string, values: Partial<Choices>) => {
    setError("");
    setChanges((current) => ({
      ...current,
      [id]: { ...current[id], ...values },
    }));
  };

  async function save() {
    if (accounts.some(({ enabled, budget }) => enabled && !budget)) {
      setError(t("bank.chooseBudgets"));
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await changeBank(() =>
        bankApi.saveAccounts(
          token,
          connection!.id,
          accounts.map(({ account, budget, enabled, paidByMe }) => ({
            id: account.id,
            enabled,
            budget_id: enabled ? (budget?.id ?? null) : null,
            paid_by_me: budget?.budget_type === "SHARED" && paidByMe,
          })),
          includePast,
        ),
      );
      if (enabledCount) await askForNotices();
      // The first update can take a while, so nobody waits for it here.
      void refreshBank(token).catch(() => undefined);
      if (isNew) router.replace("/");
      else leave();
    } catch {
      setError(t("common.error"));
      setIsSaving(false);
    }
  }

  return (
    <BankPage
      back={isNew ? undefined : { title: t("bank.profile"), onPress: leave }}
      title={t("bank.whichAccounts")}
    >
      <Text style={styles.muted}>{t("bank.changeLater")}</Text>
      {accounts.map(({ account, budget, enabled, paidByMe, possible }) => (
        <View key={account.id} style={bankStyles.card}>
          <SwitchRow
            hint={
              account.last_four
                ? t("bank.endsIn", { digits: account.last_four })
                : undefined
            }
            isFirst
            onChange={(value) => change(account.id, { enabled: value })}
            title={account.name}
            value={enabled}
          />
          {enabled ? (
            <>
              <Text style={styles.label}>{t("bank.usualBudget")}</Text>
              {possible.length ? (
                <View style={styles.rowWrap}>
                  {possible.map((item) => (
                    <Choice
                      key={item.id}
                      label={item.name}
                      onPress={() => change(account.id, { budget_id: item.id })}
                      selected={item.id === budget?.id}
                    />
                  ))}
                </View>
              ) : (
                <Text style={styles.error}>
                  {t("bank.noBudgetFor", { currency: account.currency_code })}
                </Text>
              )}
              {budget?.budget_type === "SHARED" ? (
                <>
                  <Text style={styles.label}>{t("bank.usualPayer")}</Text>
                  <View style={styles.rowWrap}>
                    <Choice
                      label={t("bank.pot")}
                      onPress={() => change(account.id, { paid_by_me: false })}
                      selected={!paidByMe}
                    />
                    <Choice
                      label={t("bank.me")}
                      onPress={() => change(account.id, { paid_by_me: true })}
                      selected={paidByMe}
                    />
                  </View>
                </>
              ) : null}
            </>
          ) : null}
        </View>
      ))}
      <View style={bankStyles.card}>
        <SwitchRow
          hint={t("bank.pastHint")}
          isFirst
          onChange={setIncludePast}
          title={t("bank.past")}
          value={includePast}
        />
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <ActionButton
        disabled={isSaving || (isNew && !enabledCount)}
        label={
          isSaving
            ? t("common.saving")
            : isNew && enabledCount
              ? t("bank.connectAccounts", { count: enabledCount })
              : t("bank.saveAccounts")
        }
        onPress={() => void save()}
      />
    </BankPage>
  );
}
