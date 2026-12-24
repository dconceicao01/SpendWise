import { Pressable, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Choice, SecondaryActionButton } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { useWorkspaceLayout } from "./useWorkspaceLayout";

export function BudgetSelector({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { hasBottomMenu } = useWorkspaceLayout();
  const { setWorkspaceView, workspaceView } = workspace.navigation;
  const { budgets, selectedBudget, selectedBudgetId } = workspace.data;
  const { startCreatingBudget } = workspace.budgetForm;
  const { selectBudget } = workspace.actions;

  return (
    <>
      <Text style={styles.sectionTitle}>{t("budget.select")}</Text>
      {hasBottomMenu ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.rowWrap}>
            {budgets.map((budget) => (
              <Choice
                key={budget.id}
                label={budget.name}
                selected={budget.id === selectedBudgetId}
                onPress={() => selectBudget(budget.id)}
              />
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("budget.new")}
              onPress={startCreatingBudget}
              style={[styles.choice, styles.newBudgetChoice]}
            >
              <Text style={styles.choiceText}>＋</Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <View style={styles.rowWrap}>
          {budgets.map((budget) => (
            <Choice
              key={budget.id}
              label={budget.name}
              selected={budget.id === selectedBudgetId}
              onPress={() => selectBudget(budget.id)}
            />
          ))}
        </View>
      )}
      {selectedBudget ? (
        <Text style={styles.muted}>
          {selectedBudget.budget_type === "SHARED"
            ? t("budget.shared")
            : t("budget.personal")}{" "}
          · {selectedBudget.currency_code}
        </Text>
      ) : null}
      {!hasBottomMenu && workspaceView === "dashboard" ? (
        <SecondaryActionButton
          label={t("budget.openList")}
          onPress={() => setWorkspaceView("budgets")}
        />
      ) : null}
    </>
  );
}
