import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import {
  ActionButton,
  ArchiveActionButton,
  CancelActionButton,
  FieldError,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import {
  isValidDate,
  numberValue,
  today,
} from "@/features/budget/workspace/workspace-rules";
import { spendwiseApi, type Debt } from "@/lib/spendwise-api";
import { DebtForm } from "./DebtForm";
import { formatDate, formatMoney, isOverdue } from "./debt-rules";
import type { Debts } from "./useDebts";

export type OpenPanel = {
  debtId: string;
  panel: "edit" | "payment" | "delete";
} | null;

export function DebtCard({
  debt,
  debts,
  open,
  onOpen,
}: {
  debt: Debt;
  debts: Debts;
  open: OpenPanel;
  onOpen: (panel: OpenPanel) => void;
}) {
  const { t, i18n } = useTranslation();
  const panel = open?.debtId === debt.id ? open.panel : null;
  const close = () => onOpen(null);
  const show = (next: "edit" | "payment" | "delete") =>
    onOpen({ debtId: debt.id, panel: next });
  const money = (amount: number) =>
    formatMoney(amount, debt.currency_code, i18n.language);
  const date = (value: string) => formatDate(value, i18n.language);

  if (panel === "edit")
    return (
      <DebtForm
        debt={debt}
        defaultCurrency={debt.currency_code}
        error={debts.error}
        isSaving={debts.isSaving}
        onCancel={close}
        onSave={(input) =>
          void debts
            .change((token) => spendwiseApi.updateDebt(token, debt.id, input))
            .then((saved) => saved && close())
        }
      />
    );

  return (
    <View style={styles.card}>
      <View style={styles.statisticsHeading}>
        <View style={styles.entryText}>
          <Text style={styles.sectionTitle}>{debt.person_name}</Text>
          <Text style={styles.muted}>
            {t(
              debt.direction === "OWED_TO_ME"
                ? "debts.owesYou"
                : "debts.youOwe",
            )}
            {" · "}
            {date(debt.incurred_on)}
          </Text>
        </View>
        <Text style={styles.sectionTitle}>
          {money(debt.remaining || debt.amount)}
        </Text>
      </View>
      {debt.remaining && debt.remaining !== debt.amount ? (
        <Text style={styles.muted}>
          {t("debts.leftOf", { amount: money(debt.amount) })}
        </Text>
      ) : null}
      {debt.due_on && debt.remaining ? (
        <Text style={isOverdue(debt, today()) ? styles.error : styles.muted}>
          {t(isOverdue(debt, today()) ? "debts.overdue" : "debts.dueOn", {
            date: date(debt.due_on),
          })}
        </Text>
      ) : null}
      {debt.note ? <Text style={styles.muted}>{debt.note}</Text> : null}
      {debt.payments.map((payment) => (
        <View key={payment.id} style={styles.entry}>
          <Text style={[styles.muted, styles.entryText]}>
            {t("debts.paymentOn", { date: date(payment.paid_on) })}
          </Text>
          <Text style={styles.entryAmount}>{money(payment.amount)}</Text>
          <Pressable
            accessibilityLabel={t("debts.removePaymentLabel", {
              amount: money(payment.amount),
              date: date(payment.paid_on),
            })}
            accessibilityRole="button"
            disabled={debts.isSaving}
            hitSlop={12}
            onPress={() =>
              void debts.change((token) =>
                spendwiseApi.deleteDebtPayment(token, debt.id, payment.id),
              )
            }
          >
            <Text style={styles.link}>{t("debts.remove")}</Text>
          </Pressable>
        </View>
      ))}
      {panel === "payment" ? (
        <PaymentForm debt={debt} debts={debts} onClose={close} />
      ) : panel === "delete" ? (
        <View style={styles.archiveConfirmation}>
          <Text style={styles.label}>
            {t("debts.deleteConfirm", { name: debt.person_name })}
          </Text>
          <FieldError message={debts.error} />
          <View style={styles.rowWrap}>
            <ArchiveActionButton
              disabled={debts.isSaving}
              label={t("debts.delete")}
              onPress={() =>
                void debts
                  .change((token) => spendwiseApi.deleteDebt(token, debt.id))
                  .then((deleted) => deleted && close())
              }
            />
            <CancelActionButton label={t("common.cancel")} onPress={close} />
          </View>
        </View>
      ) : (
        <View style={styles.rowWrap}>
          {debt.remaining ? (
            <SecondaryActionButton
              label={t("debts.recordPayment")}
              onPress={() => show("payment")}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => show("edit")}
            style={styles.headerCreateButton}
          >
            <Text style={styles.link}>{t("debts.edit")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => show("delete")}
            style={styles.headerCreateButton}
          >
            <Text style={styles.link}>{t("debts.delete")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function PaymentForm({
  debt,
  debts,
  onClose,
}: {
  debt: Debt;
  debts: Debts;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [amount, setAmount] = useState(String(debt.remaining));
  const [paidOn, setPaidOn] = useState(today());
  const [error, setError] = useState("");

  function save() {
    const value = numberValue(amount);
    if (value === null || value > debt.remaining) {
      setError(
        t("debts.paymentInvalid", {
          amount: formatMoney(
            debt.remaining,
            debt.currency_code,
            i18n.language,
          ),
        }),
      );
      return;
    }
    if (!isValidDate(paidOn)) {
      setError(t("debts.dateInvalid"));
      return;
    }
    void debts
      .change((token) =>
        spendwiseApi.recordDebtPayment(token, debt.id, {
          amount: value,
          paid_on: paidOn,
        }),
      )
      .then((saved) => saved && onClose());
  }

  return (
    <View style={styles.correctionForm}>
      <Text style={styles.label}>{t("debts.paymentAmount")}</Text>
      <TextInput
        accessibilityLabel={t("debts.paymentAmount")}
        keyboardType="decimal-pad"
        onChangeText={(value) => {
          setAmount(value);
          setError("");
        }}
        style={[styles.input, error ? styles.inputInvalid : null]}
        value={amount}
      />
      <Text style={styles.label}>{t("debts.paymentDate")}</Text>
      <DateInput
        accessibilityLabel={t("debts.paymentDate")}
        onChangeText={(value) => {
          setPaidOn(value);
          setError("");
        }}
        style={styles.input}
        value={paidOn}
      />
      <FieldError message={error || debts.error} />
      <ActionButton
        disabled={debts.isSaving}
        label={debts.isSaving ? t("common.saving") : t("debts.savePayment")}
        onPress={save}
      />
      <CancelActionButton label={t("common.cancel")} onPress={onClose} />
    </View>
  );
}
