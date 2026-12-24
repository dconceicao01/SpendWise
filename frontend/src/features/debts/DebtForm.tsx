import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import {
  ActionButton,
  CancelActionButton,
  Choice,
  FieldError,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import { today } from "@/features/budget/workspace/workspace-rules";
import type { Debt, DebtInput } from "@/lib/spendwise-api";
import {
  validateDebt,
  type DebtFormErrors,
  type DebtFormValues,
} from "./debt-rules";

export function DebtForm({
  debt,
  defaultCurrency,
  error,
  isSaving,
  onCancel,
  onSave,
}: {
  /** The debt being corrected, or undefined for a new one. */
  debt?: Debt;
  defaultCurrency: string;
  error: string;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (input: DebtInput) => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState<DebtFormValues>({
    direction: debt?.direction ?? "OWED_TO_ME",
    person: debt?.person_name ?? "",
    amount: debt ? String(debt.amount) : "",
    currency: debt?.currency_code ?? defaultCurrency,
    date: debt?.incurred_on ?? today(),
    dueDate: debt?.due_on ?? null,
    note: debt?.note ?? "",
  });
  const [errors, setErrors] = useState<DebtFormErrors>({});
  const change = (next: Partial<DebtFormValues>) => {
    setValues((current) => ({ ...current, ...next }));
    setErrors({});
  };
  const save = () => {
    const result = validateDebt(
      values,
      debt ? Math.round((debt.amount - debt.remaining) * 10_000) / 10_000 : 0,
    );
    if ("errors" in result) setErrors(result.errors);
    else onSave(result.input);
  };

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {debt ? t("debts.editTitle") : t("debts.newTitle")}
      </Text>
      <View
        accessibilityLabel={t("debts.direction")}
        role="group"
        style={styles.rowWrap}
      >
        <Choice
          label={t("debts.lent")}
          selected={values.direction === "OWED_TO_ME"}
          onPress={() => change({ direction: "OWED_TO_ME" })}
        />
        <Choice
          label={t("debts.borrowed")}
          selected={values.direction === "I_OWE"}
          onPress={() => change({ direction: "I_OWE" })}
        />
      </View>
      <Text style={styles.label}>{t("debts.person")}</Text>
      <TextInput
        accessibilityLabel={t("debts.person")}
        maxLength={80}
        onChangeText={(person) => change({ person })}
        style={[styles.input, errors.person && styles.inputInvalid]}
        value={values.person}
      />
      <FieldError
        message={errors.person ? t("debts.personInvalid") : undefined}
      />
      <Text style={styles.label}>{t("debts.amount")}</Text>
      <TextInput
        accessibilityLabel={t("debts.amount")}
        keyboardType="decimal-pad"
        onChangeText={(amount) => change({ amount })}
        placeholder="0,00"
        style={[
          styles.input,
          (errors.amount || errors.amountPaid) && styles.inputInvalid,
        ]}
        value={values.amount}
      />
      <FieldError
        message={
          errors.amount
            ? t("debts.amountInvalid")
            : errors.amountPaid
              ? t("debts.amountBelowPaid")
              : undefined
        }
      />
      <Text style={styles.label}>{t("debts.currency")}</Text>
      <TextInput
        accessibilityLabel={t("debts.currency")}
        autoCapitalize="characters"
        maxLength={3}
        onChangeText={(currency) => change({ currency })}
        style={[styles.input, errors.currency && styles.inputInvalid]}
        value={values.currency}
      />
      <FieldError
        message={errors.currency ? t("debts.currencyInvalid") : undefined}
      />
      <Text style={styles.label}>{t("debts.date")}</Text>
      <DateInput
        accessibilityLabel={t("debts.date")}
        onChangeText={(date) => change({ date })}
        style={[styles.input, errors.date && styles.inputInvalid]}
        value={values.date}
      />
      <FieldError message={errors.date ? t("debts.dateInvalid") : undefined} />
      {values.dueDate === null ? (
        <View style={styles.inlineAction}>
          <SecondaryActionButton
            label={t("debts.addDueDate")}
            onPress={() => change({ dueDate: values.date })}
          />
        </View>
      ) : (
        <>
          <Text style={styles.label}>{t("debts.dueDate")}</Text>
          <DateInput
            accessibilityLabel={t("debts.dueDate")}
            onChangeText={(dueDate) => change({ dueDate })}
            style={[styles.input, errors.dueDate && styles.inputInvalid]}
            value={values.dueDate}
          />
          <FieldError
            message={errors.dueDate ? t("debts.dueDateInvalid") : undefined}
          />
          <CancelActionButton
            label={t("debts.removeDueDate")}
            onPress={() => change({ dueDate: null })}
          />
        </>
      )}
      <Text style={styles.label}>{t("debts.note")}</Text>
      <TextInput
        accessibilityLabel={t("debts.note")}
        maxLength={240}
        onChangeText={(note) => change({ note })}
        style={styles.input}
        value={values.note}
      />
      <FieldError message={error} />
      <ActionButton
        disabled={isSaving}
        label={isSaving ? t("common.saving") : t("common.save")}
        onPress={save}
      />
      <CancelActionButton label={t("common.cancel")} onPress={onCancel} />
    </View>
  );
}
