import { Text, TextInput } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import { ActionButton, FieldError, SecondaryActionButton } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function SavingsGoalForm({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors, isSaving } = workspace.feedback;
  const {
    cancelSavingsGoalEdit,
    editingSavingsGoalId,
    savingsGoalAutoPercent,
    savingsGoalName,
    savingsGoalTarget,
    savingsGoalTargetDate,
    setSavingsGoalAutoPercent,
    setSavingsGoalName,
    setSavingsGoalTarget,
    setSavingsGoalTargetDate,
    submitSavingsGoal,
  } = workspace.savings;

  return (
    <>
      <Text style={styles.label}>{t("savings.goalName")}</Text>
      <TextInput
        accessibilityLabel={t("savings.goalName")}
        value={savingsGoalName}
        onChangeText={(value) => {
          setSavingsGoalName(value);
          clearFieldError("savingsGoalName");
        }}
        maxLength={120}
        style={[
          styles.input,
          fieldErrors.savingsGoalName && styles.inputInvalid,
        ]}
      />
      <FieldError message={fieldErrors.savingsGoalName} />
      <Text style={styles.label}>{t("savings.targetAmountOptional")}</Text>
      <TextInput
        accessibilityLabel={t("savings.targetAmount")}
        value={savingsGoalTarget}
        onChangeText={(value) => {
          setSavingsGoalTarget(value);
          clearFieldError("savingsGoalTarget");
        }}
        keyboardType="decimal-pad"
        style={[
          styles.input,
          fieldErrors.savingsGoalTarget && styles.inputInvalid,
        ]}
      />
      <FieldError message={fieldErrors.savingsGoalTarget} />
      <Text style={styles.label}>{t("savings.targetDateOptional")}</Text>
      <DateInput
        accessibilityLabel={t("savings.targetDateOptional")}
        value={savingsGoalTargetDate}
        onChangeText={(value) => {
          setSavingsGoalTargetDate(value);
          clearFieldError("savingsGoalTargetDate");
        }}
        style={[
          styles.input,
          fieldErrors.savingsGoalTargetDate && styles.inputInvalid,
        ]}
      />
      <FieldError message={fieldErrors.savingsGoalTargetDate} />
      <Text style={styles.label}>
        {t("savings.automaticPercentageRequired")}
      </Text>
      <TextInput
        accessibilityLabel={t("savings.automaticPercentageOptional")}
        value={savingsGoalAutoPercent}
        onChangeText={(value) => {
          setSavingsGoalAutoPercent(value);
          clearFieldError("savingsGoalAutoPercent");
        }}
        keyboardType="decimal-pad"
        style={[
          styles.input,
          fieldErrors.savingsGoalAutoPercent && styles.inputInvalid,
        ]}
      />
      <FieldError message={fieldErrors.savingsGoalAutoPercent} />
      <Text style={styles.muted}>{t("savings.automaticHelp")}</Text>
      <ActionButton
        disabled={isSaving}
        label={
          isSaving
            ? t("common.saving")
            : t(editingSavingsGoalId ? "common.save" : "savings.createGoal")
        }
        onPress={() => void submitSavingsGoal()}
      />
      {editingSavingsGoalId ? (
        <SecondaryActionButton
          label={t("common.cancel")}
          onPress={cancelSavingsGoalEdit}
        />
      ) : null}
    </>
  );
}
