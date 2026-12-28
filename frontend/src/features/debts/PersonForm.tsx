import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  ActionButton,
  CancelActionButton,
  FieldError,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import type { DebtList, DebtPerson } from "@/lib/spendwise-api";
import type { Debts } from "./useDebts";

export function PersonForm({
  debts,
  people,
  person,
  onClose,
  onSave,
}: {
  debts: Debts;
  people: DebtPerson[];
  /** The person being renamed, or undefined for a new one. */
  person?: DebtPerson;
  onClose: () => void;
  onSave: (token: string, name: string) => Promise<DebtList>;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(person?.name ?? "");
  const [error, setError] = useState("");

  function save() {
    const cleanName = name.trim();
    const isTaken = people.some(
      (other) =>
        other.id !== person?.id &&
        other.name.toLowerCase() === cleanName.toLowerCase(),
    );
    if (!cleanName || isTaken) {
      setError(t(isTaken ? "debts.personTaken" : "debts.personNameInvalid"));
      return;
    }
    void debts
      .change((token) => onSave(token, cleanName), t("debts.personTaken"))
      .then((saved) => saved && onClose());
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {t(person ? "debts.renamePerson" : "debts.newPerson")}
      </Text>
      <Text style={styles.label}>{t("debts.personName")}</Text>
      <TextInput
        accessibilityLabel={t("debts.personName")}
        maxLength={80}
        onChangeText={(value) => {
          setName(value);
          setError("");
        }}
        style={[styles.input, error ? styles.inputInvalid : null]}
        value={name}
      />
      <FieldError message={error || debts.error} />
      <ActionButton
        disabled={debts.isSaving}
        label={debts.isSaving ? t("common.saving") : t("common.save")}
        onPress={save}
      />
      <CancelActionButton label={t("common.cancel")} onPress={onClose} />
    </View>
  );
}
