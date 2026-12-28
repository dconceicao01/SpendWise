import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { useWorkspaceLayout } from "./useWorkspaceLayout";

/** The name of the open budget. Pressing it shows the others. */
export function BudgetPicker({
  isOpen,
  onToggle,
  workspace,
}: {
  isOpen: boolean;
  onToggle: () => void;
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { isCompact } = useWorkspaceLayout();
  const { selectedBudget } = workspace.data;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("budget.change", { name: selectedBudget?.name })}
      aria-expanded={isOpen}
      onPress={onToggle}
      style={styles.budgetPicker}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.brand,
          isCompact && styles.brandCompact,
          { flexShrink: 1 },
        ]}
      >
        {selectedBudget?.name}
      </Text>
      <Text aria-hidden style={styles.budgetPickerArrow}>
        {isOpen ? "▴" : "▾"}
      </Text>
    </Pressable>
  );
}

export function BudgetPickerPanel({
  onClose,
  workspace,
}: {
  onClose: () => void;
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { budgets, selectedBudgetId } = workspace.data;
  const { openDestination, selectBudget } = workspace.actions;

  return (
    <View style={styles.budgetPickerPanel}>
      {budgets.map((budget) => {
        const isSelected = budget.id === selectedBudgetId;
        return (
          <Pressable
            key={budget.id}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            onPress={() => {
              selectBudget(budget.id);
              onClose();
            }}
            style={[
              styles.budgetPickerOption,
              isSelected && styles.choiceSelected,
            ]}
          >
            <View style={styles.entryText}>
              <Text style={styles.entryTitle}>{budget.name}</Text>
              <Text style={styles.muted}>
                {t(
                  budget.budget_type === "SHARED"
                    ? "budget.shared"
                    : "budget.personal",
                )}{" "}
                · {budget.currency_code}
              </Text>
            </View>
            {isSelected ? (
              <Text aria-hidden style={styles.entryTitle}>
                ✓
              </Text>
            ) : null}
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          onClose();
          workspace.budgetForm.startCreatingBudget();
        }}
        style={styles.budgetPickerOption}
      >
        <Text style={styles.link}>{t("budget.new")}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          onClose();
          openDestination("budgets");
        }}
        style={styles.budgetPickerOption}
      >
        <Text style={styles.link}>{t("budget.openList")}</Text>
      </Pressable>
    </View>
  );
}
