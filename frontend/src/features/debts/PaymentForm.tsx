import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import {
  ActionButton,
  CancelActionButton,
  FieldError,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import {
  isValidDate,
  numberValue,
  today,
} from "@/features/budget/workspace/workspace-rules";
import { MbWayPayment } from "@/features/mbway/MbWayPayment";
import type { DebtList } from "@/lib/spendwise-api";
import { formatMoney } from "./debt-rules";
import type { Debts } from "./useDebts";

export function PaymentForm({
  currency,
  debts,
  isReceiving,
  name,
  remaining,
  onClose,
  onSave,
}: {
  currency: string;
  debts: Debts;
  /** The other person is the one who pays. */
  isReceiving: boolean;
  /** The other person. */
  name: string;
  /** The most that can be paid. */
  remaining: number;
  onClose: () => void;
  onSave: (
    token: string,
    payment: { amount: number; paid_on: string },
  ) => Promise<DebtList>;
}) {
  const { t, i18n } = useTranslation();
  const [amount, setAmount] = useState(String(remaining));
  const [paidOn, setPaidOn] = useState(today());
  const [error, setError] = useState("");

  const typed = numberValue(amount, currency) ?? 0;

  function save() {
    const value = numberValue(amount, currency);
    if (value === null || value > remaining) {
      setError(
        t("debts.paymentInvalid", {
          amount: formatMoney(remaining, currency, i18n.language),
        }),
      );
      return;
    }
    if (!isValidDate(paidOn)) {
      setError(t("debts.dateInvalid"));
      return;
    }
    void debts
      .change((token) => onSave(token, { amount: value, paid_on: paidOn }))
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
      {typed <= remaining ? (
        <MbWayPayment
          key={typed}
          amount={typed}
          currency={currency}
          disabled={debts.isSaving}
          isRequest={isReceiving}
          name={name}
          onPaid={save}
        />
      ) : null}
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
