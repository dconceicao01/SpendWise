import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { styles } from "@/features/budget/workspace/styles";
import {
  ActionButton,
  ArchiveActionButton,
  CancelActionButton,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { today } from "@/features/budget/workspace/workspace-rules";
import { spendwiseApi } from "@/lib/spendwise-api";
import { bankApi } from "./bank-api";
import { askForNotices } from "./bank-notices";
import { permissionState } from "./bank-rules";
import { changeBank, useBankOverview } from "./bank-store";
import { bankStyles } from "./bank-styles";
import type {
  BankAccount,
  BankConnection,
  BankNotices,
  BankOverview,
} from "./bank-types";
import { SwitchRow } from "./BankUi";

const frequencies = [
  { value: "EACH", title: "bank.each", hint: "bank.eachHint" },
  { value: "DAILY", title: "bank.daily", hint: "bank.dailyHint" },
  { value: "NEVER", title: "bank.never", hint: null },
] as const;

/** The bank connections in the profile. Nothing while they are unavailable. */
export function BankSettings({ accessToken }: { accessToken: string }) {
  const { t } = useTranslation();
  const overview = useBankOverview();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());
  const [budgetNames, setBudgetNames] = useState<Record<string, string>>({});
  const isConnected = Boolean(overview?.connections.length);

  useEffect(() => {
    if (!isConnected) return;
    let isCurrent = true;
    spendwiseApi
      .listBudgets(accessToken)
      .then((budgets) => {
        if (isCurrent)
          setBudgetNames(
            Object.fromEntries(budgets.map(({ id, name }) => [id, name])),
          );
      })
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [accessToken, isConnected]);

  if (!overview) return null;
  const { connections, notices } = overview;

  async function change(operation: () => Promise<BankOverview>) {
    setIsSaving(true);
    setError("");
    try {
      await changeBank(operation);
    } catch {
      setError(t("common.error"));
    }
    setIsSaving(false);
  }

  async function saveNotices(next: BankNotices) {
    await change(() => bankApi.saveNotices(accessToken, next));
    if (next.frequency !== "NEVER" && !(await askForNotices()))
      setError(t("bank.noticesBlocked"));
  }

  return (
    <>
      <View style={bankStyles.card}>
        <View style={bankStyles.heading}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {t("bank.title")}
          </Text>
          <Text style={bankStyles.badge}>{t("bank.premium")}</Text>
        </View>
        {connections.map((connection) => (
          <Connection
            key={connection.id}
            budgetNames={budgetNames}
            connection={connection}
            isSaving={isSaving}
            now={now}
            onDisconnect={() =>
              void change(() => bankApi.disconnect(accessToken, connection.id))
            }
          />
        ))}
        {!connections.length ? (
          <>
            <Text style={bankStyles.text}>{t("bank.intro")}</Text>
            <ActionButton
              label={t("bank.connectTitle")}
              onPress={() => router.push("/bank/connect")}
            />
          </>
        ) : overview.has_access ? (
          <SecondaryActionButton
            label={t("bank.connectAnother")}
            onPress={() => router.push("/bank/connect")}
          />
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </View>

      {connections.length ? (
        <View style={bankStyles.card}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {t("bank.notices")}
          </Text>
          {frequencies.map(({ value, title, hint }) => {
            const isSelected = notices.frequency === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected, disabled: isSaving }}
                aria-checked={isSelected}
                disabled={isSaving}
                onPress={() =>
                  void saveNotices({ ...notices, frequency: value })
                }
                style={[bankStyles.row, { justifyContent: "flex-start" }]}
              >
                <View
                  style={[
                    bankStyles.radio,
                    isSelected && bankStyles.radioSelected,
                  ]}
                />
                <View style={bankStyles.rowText}>
                  <Text style={bankStyles.rowTitle}>{t(title)}</Text>
                  {hint ? <Text style={styles.muted}>{t(hint)}</Text> : null}
                </View>
              </Pressable>
            );
          })}
          <SwitchRow
            onChange={(value) =>
              void saveNotices({ ...notices, hide_amounts: value })
            }
            title={t("bank.hideAmounts")}
            value={notices.hide_amounts}
          />
        </View>
      ) : null}
    </>
  );
}

function Connection({
  budgetNames,
  connection,
  isSaving,
  now,
  onDisconnect,
}: {
  budgetNames: Record<string, string>;
  connection: BankConnection;
  isSaving: boolean;
  now: number;
  onDisconnect: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [isEnding, setIsEnding] = useState(false);
  const permission = permissionState(connection, now);
  const format = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(i18n.language, options).format(new Date(value));
  const updated = connection.last_synced_at;
  const isToday =
    updated &&
    format(updated, { dateStyle: "short" }) ===
      new Intl.DateTimeFormat(i18n.language, { dateStyle: "short" }).format(
        new Date(`${today()}T12:00:00`),
      );
  const place = (account: BankAccount) =>
    account.enabled === null
      ? t("bank.choosePending")
      : account.enabled
        ? t("bank.goesToBudget", {
            name: budgetNames[account.budget_id ?? ""] ?? "—",
          })
        : t("bank.off");

  return (
    <>
      <View style={bankStyles.row}>
        <View style={bankStyles.rowText}>
          <Text style={bankStyles.rowTitle}>{connection.bank_name}</Text>
          <Text style={styles.muted}>
            {updated
              ? t(isToday ? "bank.updatedToday" : "bank.updatedOn", {
                  time: format(updated, { timeStyle: "short" }),
                  date: format(updated, { day: "numeric", month: "short" }),
                })
              : t("bank.notUpdated")}
          </Text>
        </View>
      </View>
      {connection.accounts.map((account) => (
        <Pressable
          key={account.id}
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: "/bank/accounts",
              params: { connection: connection.id },
            })
          }
          style={bankStyles.row}
        >
          <View style={bankStyles.rowText}>
            <Text style={bankStyles.rowTitle}>
              {[account.name, account.last_four].filter(Boolean).join(" · ")}
            </Text>
            <Text style={styles.muted}>{place(account)}</Text>
          </View>
          <Text aria-hidden style={bankStyles.arrow}>
            ›
          </Text>
        </Pressable>
      ))}
      <View style={bankStyles.row}>
        <View style={bankStyles.rowText}>
          {permission === "valid" ? (
            <>
              <Text style={bankStyles.rowTitle}>
                {t("bank.permissionUntil", {
                  date: format(connection.valid_until, { dateStyle: "long" }),
                })}
              </Text>
              <Text style={styles.muted}>{t("bank.warnBefore")}</Text>
            </>
          ) : (
            <Text style={styles.error}>
              {t(
                permission === "ended"
                  ? "bank.permissionEnded"
                  : "bank.permissionEnding",
              )}
            </Text>
          )}
        </View>
      </View>
      {isEnding ? (
        <View style={styles.archiveConfirmation}>
          <Text style={bankStyles.text}>{t("bank.disconnectConfirm")}</Text>
          <View style={bankStyles.replies}>
            <ArchiveActionButton
              disabled={isSaving}
              label={t("bank.disconnectNow", { bank: connection.bank_name })}
              onPress={onDisconnect}
            />
            <CancelActionButton
              label={t("common.cancel")}
              onPress={() => setIsEnding(false)}
            />
          </View>
        </View>
      ) : (
        <View style={bankStyles.replies}>
          {permission !== "valid" ? (
            <SecondaryActionButton
              label={t("bank.renew")}
              onPress={() => router.push("/bank/connect")}
            />
          ) : null}
          <ArchiveActionButton
            label={t("bank.disconnect")}
            onPress={() => setIsEnding(true)}
          />
        </View>
      )}
    </>
  );
}
