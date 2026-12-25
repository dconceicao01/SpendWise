import { useTranslation } from "react-i18next";
import { ModeHeader } from "@/features/modes/ModeHeader";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function WorkspaceHeader({
  workspace,
  onOpenTrips,
  onSignOut,
  userEmail,
}: {
  workspace: BudgetWorkspaceState;
  onOpenTrips: (selectedBudgetId: string) => void;
  onSignOut: () => void;
  userEmail?: string;
}) {
  const { t } = useTranslation();
  const { workspaceView } = workspace.navigation;
  const { budgets, selectedBudgetId } = workspace.data;
  const { editingBudgetId, isCreatingBudget, startCreatingBudget } =
    workspace.budgetForm;
  const isBudgetForm = isCreatingBudget || Boolean(editingBudgetId);
  const title =
    workspaceView === "dashboard"
      ? t("mobileNav.home")
      : workspaceView === "newExpense"
        ? t("movement.saveExpense")
        : workspaceView === "movement"
          ? t("mobileNav.movements")
          : workspaceView === "statistics"
            ? t("dashboard.statisticsTitle")
            : workspaceView === "invoices"
              ? t("movement.invoiceListTitle")
              : workspaceView === "savings"
                ? t("savings.title")
                : t("budget.title");

  return (
    <ModeHeader
      mode="budget"
      title={title}
      create={
        budgets.length > 0 && !editingBudgetId
          ? { label: t("budget.new"), onPress: startCreatingBudget }
          : undefined
      }
      isForm={isBudgetForm || workspaceView === "newExpense"}
      showNotice={workspaceView !== "newExpense"}
      showProfile={!isBudgetForm}
      onChangeMode={() => onOpenTrips(selectedBudgetId)}
      onOpenProfile={() => workspace.actions.openDestination("profile")}
      onSignOut={onSignOut}
      userEmail={userEmail}
    />
  );
}
