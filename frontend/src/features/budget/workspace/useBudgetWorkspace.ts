import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Destination } from "./types";
import { useAnnualStatistics } from "./useAnnualStatistics";
import { useBudgetData } from "./useBudgetData";
import { useBudgetForm } from "./useBudgetForm";
import { useExpenseEdit } from "./useExpenseEdit";
import { useFeedback } from "./useFeedback";
import { useIncomeCorrection } from "./useIncomeCorrection";
import { useInvoices } from "./useInvoices";
import { useMovementData } from "./useMovementData";
import { useMovementForm } from "./useMovementForm";
import { useSavings } from "./useSavings";
import { useSettlement } from "./useSettlement";
import { useWorkspaceHistory } from "./useWorkspaceHistory";
import {
  useWorkspaceNavigationState,
  type Place,
} from "./useWorkspaceNavigationState";
import { getStartingPlace } from "@/lib/app-place";

/** Puts together the state and actions behind every view of the workspace. */
export function useBudgetWorkspace(accessToken: string, initialBudgetId = "") {
  const [startingPlace] = useState(() => getStartingPlace("budget"));
  const place = startingPlace?.place as Partial<Place> | undefined;
  const startingBudgetId = startingPlace?.extra?.budgetId;
  const { i18n } = useTranslation();
  const feedback = useFeedback();
  const navigation = useWorkspaceNavigationState(place);
  const data = useBudgetData({
    accessToken,
    initialBudgetId:
      typeof startingBudgetId === "string" ? startingBudgetId : initialBudgetId,
    feedback,
    navigation,
  });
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
    initialGoalId: place?.goalId,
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
  const expenseEdit = useExpenseEdit({
    accessToken,
    feedback,
    data,
    movements,
    annual,
    settlement,
  });
  const budgetForm = useBudgetForm({ accessToken, feedback, navigation, data });
  const invoices = useInvoices({ accessToken, feedback, data });
  const { goBack } = useWorkspaceHistory({
    budgetForm,
    budgetId: data.selectedBudgetId,
    feedback,
    navigation,
    savings,
  });
  const { selectedBudget, selectedBudgetId } = data;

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
        // Not the code being typed in the budget form: an incomplete one throws.
        currency: selectedBudget?.currency_code ?? "EUR",
        maximumFractionDigits: 4,
      }),
    [i18n.language, selectedBudget?.currency_code],
  );

  function selectBudget(budgetId: string) {
    if (budgetId === selectedBudgetId) return;
    feedback.setMovementNotice(null);
    data.selectBudgetData(budgetId);
    movements.resetMovements();
    annual.resetAnnualStatistics();
    savings.resetSavings();
    invoices.resetInvoices();
    settlement.resetSettlement();
    const next = data.budgets.find((item) => item.id === budgetId);
    const isSharedOnly =
      navigation.workspaceView === "settlement" ||
      navigation.workspaceView === "members";
    if (isSharedOnly && next?.budget_type !== "SHARED")
      navigation.setWorkspaceView("dashboard");
  }

  function openDestination(destination: Destination) {
    feedback.setMovementNotice(null);
    feedback.setFieldErrors({});
    navigation.setShowAccountSettings(destination === "profile");
    if (destination === "profile") return;
    if (destination === "add" && navigation.workspaceView !== "add")
      movementForm.startNewMovement();
    if (destination === "settlement") settlement.resetSettlement();
    savings.setSelectedSavingsGoalId("");
    navigation.setDebtPersonId("");
    navigation.setWorkspaceView(destination);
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
    expenseEdit,
    budgetForm,
    invoices,
    actions: {
      selectBudget,
      openDestination,
      goBack,
    },
    format: { formatAmount, percentageFormat },
  };
}

export type BudgetWorkspaceState = ReturnType<typeof useBudgetWorkspace>;
