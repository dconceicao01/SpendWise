import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { debtSummary, useDebtList } from "@/features/debts/useDebtList";
import { styles } from "./styles";
import type { Destination } from "./types";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

type Row = { title: string; description: string; onPress: () => void };

/** Everything that is used less often, in one place. */
export function MoreView({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t, i18n } = useTranslation();
  const debts = useDebtList(workspace.accessToken);
  const { activeCategories, savingsGoals, selectedBudget } = workspace.data;
  const { settlement } = workspace;
  const { openDestination } = workspace.actions;
  const { startEditingBudget } = workspace.budgetForm;
  const role = selectedBudget?.current_user_role;
  const open = (destination: Destination) => () => openDestination(destination);

  const people: Row[] = [];
  if (settlement.isAvailable)
    people.push({
      title: t("settlement.title"),
      description: settlement.mySummary,
      onPress: open("settlement"),
    });
  if (debts?.available)
    people.push({
      title: t("more.debts"),
      description:
        debtSummary(debts, t, i18n.language) || t("debts.shortcutHint"),
      onPress: open("debts"),
    });
  if (selectedBudget?.budget_type === "SHARED")
    people.push({
      title: t("more.members"),
      description: t("more.membersHint"),
      onPress: open("members"),
    });

  const planning: Row[] = selectedBudget
    ? [
        {
          title: t("savings.title"),
          description: savingsGoals.length
            ? savingsGoals.map((goal) => goal.name).join(", ")
            : t("savings.noGoals"),
          onPress: open("savings"),
        },
        {
          title: t("more.recurring"),
          description: t("more.recurringHint"),
          onPress: open("recurring"),
        },
        {
          title: t("movement.invoiceListTitle"),
          description: t("more.invoicesHint"),
          onPress: open("invoices"),
        },
      ]
    : [];

  const budget: Row[] = [];
  if (selectedBudget && role === "OWNER")
    budget.push({
      title: t("more.categories"),
      description: activeCategories.map((category) => category.name).join(", "),
      onPress: () => void startEditingBudget(selectedBudget),
    });
  if (selectedBudget)
    budget.push({
      title: t("more.adjustments"),
      description: t("more.adjustmentsHint"),
      onPress: open("adjustments"),
    });
  budget.push({
    title: t("budget.title"),
    description: t("more.budgetsHint"),
    onPress: open("budgets"),
  });

  return (
    <>
      <MenuGroup title={t("more.people")} rows={people} />
      <MenuGroup title={t("more.planning")} rows={planning} />
      <MenuGroup title={t("more.budget")} rows={budget} />
    </>
  );
}

function MenuGroup({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null;
  return (
    <View style={styles.menuGroup}>
      <Text accessibilityRole="header" style={styles.label}>
        {title}
      </Text>
      <View style={styles.menuList}>
        {rows.map((row, index) => (
          <Pressable
            key={row.title}
            accessibilityRole="button"
            onPress={row.onPress}
            style={[styles.menuRow, !index && styles.menuRowFirst]}
          >
            <View style={styles.entryText}>
              <Text style={styles.menuRowTitle}>{row.title}</Text>
              {row.description ? (
                <Text numberOfLines={2} style={styles.muted}>
                  {row.description}
                </Text>
              ) : null}
            </View>
            <Text aria-hidden style={styles.budgetHubArrow}>
              ›
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
