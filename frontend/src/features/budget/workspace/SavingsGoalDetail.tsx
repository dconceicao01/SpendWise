import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SavingsGoalCard } from "@/features/budget/SavingsGoalCard";
import { SavingsGoalHistory } from "@/features/budget/SavingsGoalHistory";
import type { SavingsGoal } from "@/lib/spendwise-api";
import { ActionButton, SecondaryActionButton } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function SavingsGoalDetail({
  workspace,
  goal,
}: {
  workspace: BudgetWorkspaceState;
  goal: SavingsGoal;
}) {
  const { t } = useTranslation();
  const { accessToken } = workspace;
  const { formatAmount } = workspace.format;
  const { isError, isSaving, notice } = workspace.feedback;
  const { periods, selectedBudgetId } = workspace.data;
  const {
    changeSavingsGoalArchive,
    confirmSavingsArchive,
    editSavingsGoal,
    savingsProgressByGoal,
    setConfirmSavingsArchive,
    setSelectedSavingsGoalId,
  } = workspace.savings;

  return (
    <View style={styles.card}>
      <SavingsGoalCard
        goal={goal}
        confirmed={savingsProgressByGoal[goal.id] ?? 0}
        estimate={null}
        formatAmount={formatAmount}
      />
      <SecondaryActionButton
        label={t("savings.allGoals")}
        onPress={() => setSelectedSavingsGoalId("")}
      />
      <Text style={styles.muted}>{t("savings.changesNextPeriod")}</Text>
      <SecondaryActionButton
        label={t("savings.editGoal")}
        onPress={() => editSavingsGoal(goal)}
      />
      {confirmSavingsArchive ? (
        <View>
          <Text>{t("savings.archiveConfirm")}</Text>
          <ActionButton
            disabled={isSaving}
            label={t("savings.archiveGoal")}
            onPress={() => void changeSavingsGoalArchive(goal.id, true)}
          />
          <SecondaryActionButton
            label={t("common.cancel")}
            onPress={() => setConfirmSavingsArchive(false)}
          />
        </View>
      ) : (
        <SecondaryActionButton
          label={t("savings.archiveGoal")}
          onPress={() => setConfirmSavingsArchive(true)}
        />
      )}
      {notice ? (
        <Text style={isError ? styles.error : styles.muted}>{notice}</Text>
      ) : null}
      <SavingsGoalHistory
        key={selectedBudgetId + ":" + goal.id}
        accessToken={accessToken}
        budgetId={selectedBudgetId}
        goalId={goal.id}
        periods={periods}
        formatAmount={formatAmount}
      />
    </View>
  );
}
