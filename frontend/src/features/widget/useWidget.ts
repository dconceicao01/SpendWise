import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { BudgetWorkspaceState } from "@/features/budget/workspace/useBudgetWorkspace";
import { today } from "@/features/budget/workspace/workspace-rules";
import {
  finishAddRequest,
  isAddRequested,
  subscribeAddRequest,
} from "./add-request";
import { widgetBudget, widgetMessage } from "./widget-content";
import { saveWidget, widgetBudgetId } from "./widget-storage";

/** Keeps the phone's widget up to date, and answers its "+". */
export function useWidget(workspace: BudgetWorkspaceState) {
  const { t, i18n } = useTranslation();
  const { formatAmount } = workspace.format;
  const {
    budgetLoadFailed,
    budgets,
    isLoading,
    selectedBudget,
    selectedPeriod,
  } = workspace.data;
  const {
    categoryBalances,
    periodIncomeTotal,
    periodRemaining,
    periodStatisticsReady,
    savingsPeriodReservedTotal,
  } = workspace.movements;
  const budgetsReady = !isLoading && !budgetLoadFailed;

  useEffect(() => {
    if (!budgetsReady) return;
    const shown = widgetBudgetId();
    // Archived, or the person is no longer a member of it.
    const isGone = shown && !budgets.some((budget) => budget.id === shown);
    if (isGone || !budgets.length) saveWidget(widgetMessage("empty", t));
  }, [budgets, budgetsReady, t]);

  useEffect(() => {
    if (!selectedBudget || !selectedPeriod || !periodStatisticsReady) return;
    const content = widgetBudget({
      budget: selectedBudget,
      categoryBalances,
      formatAmount,
      income: periodIncomeTotal,
      language: i18n.language,
      left: periodRemaining - savingsPeriodReservedTotal,
      period: selectedPeriod,
      t,
      today: today(),
    });
    if (content) saveWidget(content);
  }, [
    categoryBalances,
    formatAmount,
    i18n.language,
    periodIncomeTotal,
    periodRemaining,
    periodStatisticsReady,
    savingsPeriodReservedTotal,
    selectedBudget,
    selectedPeriod,
    t,
  ]);

  const addRequested = useSyncExternalStore(
    subscribeAddRequest,
    isAddRequested,
    () => false,
  );
  useEffect(() => {
    if (!addRequested || isLoading) return;
    finishAddRequest();
    if (!selectedBudget || selectedBudget.current_user_role === "VIEWER")
      return;
    workspace.budgetForm.closeBudgetForm();
    workspace.actions.openDestination("add");
  }, [addRequested, isLoading, selectedBudget, workspace]);
}
