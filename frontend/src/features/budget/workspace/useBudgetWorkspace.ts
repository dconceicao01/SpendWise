import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { MovementTab, WorkspaceSection } from "./types";
import { useAnnualStatistics } from "./useAnnualStatistics";
import { useBudgetData } from "./useBudgetData";
import { useBudgetForm } from "./useBudgetForm";
import { useFeedback } from "./useFeedback";
import { useIncomeCorrection } from "./useIncomeCorrection";
import { useInvoices } from "./useInvoices";
import { useMovementData } from "./useMovementData";
import { useMovementForm } from "./useMovementForm";
import { useSavings } from "./useSavings";
import { useSettlement } from "./useSettlement";
import { useWorkspaceNavigationState } from "./useWorkspaceNavigationState";

/** Puts together the state and actions behind every view of the workspace. */
export function useBudgetWorkspace(accessToken: string) {
  const { i18n } = useTranslation();
  const feedback = useFeedback();
  const navigation = useWorkspaceNavigationState();
  const data = useBudgetData({ accessToken, feedback, navigation });
  const movements = useMovementData({
    accessToken,
    feedback,
    navigation,
    data,
  });
  const annual = useAnnualStatistics({
    accessToken,
    feedback,
    navigation,
    data,
  });
  const savings = useSavings({
    accessToken,
    feedback,
    navigation,
    data,
    movements,
    annual,
  });
  const settlement = useSettlement({
    accessToken,
    feedback,
    navigation,
    data,
  });
  const movementForm = useMovementForm({
    accessToken,
    feedback,
    navigation,
    data,
    movements,
    annual,
    settlement,
  });
  const incomeCorrection = useIncomeCorrection({
    accessToken,
    feedback,
    data,
    movements,
    annual,
  });
  const budgetForm = useBudgetForm({ accessToken, feedback, navigation, data });
  const invoices = useInvoices({ accessToken, feedback, navigation, data });
  const { selectedBudget, selectedBudgetId } = data;
  const { currency } = budgetForm;

  const percentageFormat = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        maximumFractionDigits: 2,
      }),
    [i18n.language],
  );
  const formatAmount = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        style: "currency",
        currency: selectedBudget?.currency_code ?? currency,
        maximumFractionDigits: 4,
      }),
    [currency, i18n.language, selectedBudget?.currency_code],
  );

  function selectBudget(budgetId: string) {
    if (budgetId === selectedBudgetId) return;
    data.selectBudgetData(budgetId);
    movements.resetMovements();
    annual.resetAnnualStatistics();
    savings.resetSavings();
    invoices.resetInvoices();
    settlement.resetSettlement();
    const next = data.budgets.find((item) => item.id === budgetId);
    if (
      navigation.workspaceView === "settlement" &&
      next?.budget_type !== "SHARED"
    )
      navigation.setWorkspaceView("dashboard");
  }

  function openSection(section: WorkspaceSection) {
    if (
      section === "budgets" ||
      section === "savings" ||
      section === "settlement"
    ) {
      settlement.resetSettlement();
      navigation.setWorkspaceView(section);
    } else if (section === "invoices") {
      invoices.openInvoices();
    } else {
      openMovements(section);
      feedback.setFieldErrors({});
    }
  }

  function openMovements(tab: MovementTab) {
    navigation.setTab(tab);
    navigation.setWorkspaceView("movement");
  }

  return {
    accessToken,
    feedback,
    navigation,
    data,
    movements,
    annual,
    savings,
    settlement,
    movementForm,
    incomeCorrection,
    budgetForm,
    invoices,
    actions: { selectBudget, openSection, openMovements },
    format: { formatAmount, percentageFormat },
  };
}

export type BudgetWorkspaceState = ReturnType<typeof useBudgetWorkspace>;
