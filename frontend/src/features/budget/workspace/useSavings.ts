import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { currencyDecimals } from "@/lib/money";
import { spendwiseApi, type SavingsGoal } from "@/lib/spendwise-api";
import type { AnnualStatistics } from "./useAnnualStatistics";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { MovementData } from "./useMovementData";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";
import {
  initialListLimit,
  isValidDate,
  numberValue,
  today,
} from "./workspace-rules";

export function useSavings({
  accessToken,
  feedback,
  navigation,
  data,
  movements,
  annual,
  initialGoalId = "",
}: {
  accessToken: string;
  feedback: Feedback;
  navigation: WorkspaceNavigationState;
  data: BudgetData;
  movements: MovementData;
  annual: AnnualStatistics;
  initialGoalId?: string;
}) {
  const { t } = useTranslation();
  const { isSaving, setFieldErrors, setIsError, setIsSaving, setNotice } =
    feedback;
  const { workspaceView } = navigation;
  const {
    loadWorkspace,
    periods,
    savingsGoalTotals,
    savingsGoals,
    selectedBudgetId,
    selectedPeriodId,
    setSavingsGoalTotals,
    selectedBudget,
  } = data;
  const currency = selectedBudget?.currency_code ?? "EUR";
  const {
    availableToReserve,
    setHasMoreSavingsReservations,
    setSavingsPeriodReservedTotal,
    setSavingsReservations,
  } = movements;
  const { annualRefreshKey } = annual;

  const [selectedSavingsGoalId, setSelectedSavingsGoalId] =
    useState(initialGoalId);
  const [editingSavingsGoalId, setEditingSavingsGoalId] = useState("");
  const [confirmSavingsArchive, setConfirmSavingsArchive] = useState(false);
  const [showArchivedSavingsGoals, setShowArchivedSavingsGoals] =
    useState(false);
  const [dashboardGoalData, setDashboardGoalData] = useState<{
    key: string;
    remaining: number;
    reserved: number;
    failed?: boolean;
  } | null>(null);
  const [dashboardGoalRetry, setDashboardGoalRetry] = useState(0);
  const [visibleSavingsGoalCount, setVisibleSavingsGoalCount] =
    useState(initialListLimit);
  const [savingsGoalName, setSavingsGoalName] = useState("");
  const [showSavingsGoalForm, setShowSavingsGoalForm] = useState(false);
  const [savingsGoalTarget, setSavingsGoalTarget] = useState("");
  const [savingsGoalAutoPercent, setSavingsGoalAutoPercent] = useState("");
  const [savingsGoalTargetDate, setSavingsGoalTargetDate] = useState("");
  const [savingsReservationGoalId, setSavingsReservationGoalId] = useState("");
  const [savingsReservationAmount, setSavingsReservationAmount] = useState("");
  const currentGoalPeriod = periods.find(
    (period) => period.starts_on <= today() && today() <= period.ends_on,
  );
  const currentGoalPeriodId = currentGoalPeriod?.id;
  const hasSavingsGoals = savingsGoals.length > 0;
  const dashboardGoalKey = [
    selectedBudgetId,
    currentGoalPeriodId,
    annualRefreshKey,
    dashboardGoalRetry,
  ].join(":");
  const selectedSavingsGoal = savingsGoals.find(
    (goal) => goal.id === selectedSavingsGoalId,
  );

  useEffect(() => {
    if (
      workspaceView !== "savings" ||
      !selectedBudgetId ||
      !currentGoalPeriodId ||
      !hasSavingsGoals
    )
      return;
    let cancelled = false;
    void Promise.all([
      spendwiseApi.getPeriodStatistics(
        accessToken,
        selectedBudgetId,
        currentGoalPeriodId,
      ),
      spendwiseApi.getSavingsPeriodReservationTotal(
        accessToken,
        selectedBudgetId,
        currentGoalPeriodId,
      ),
    ])
      .then(([statistics, reserved]) => {
        if (!cancelled)
          setDashboardGoalData({
            key: dashboardGoalKey,
            remaining:
              statistics.income - statistics.expense + statistics.adjustment,
            reserved,
          });
      })
      .catch(() => {
        if (!cancelled)
          setDashboardGoalData({
            key: dashboardGoalKey,
            remaining: 0,
            reserved: 0,
            failed: true,
          });
      });
    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    selectedBudgetId,
    currentGoalPeriodId,
    hasSavingsGoals,
    dashboardGoalKey,
    workspaceView,
  ]);

  const currentGoalData =
    dashboardGoalData?.key === dashboardGoalKey ? dashboardGoalData : null;
  const savingsProgressByGoal = Object.fromEntries(
    savingsGoalTotals.map((item) => [item.goal_id, item.reserved_amount]),
  );

  async function submitSavingsGoal() {
    if (!selectedBudgetId) return;
    const parsedTarget = numberValue(savingsGoalTarget, currency);
    const parsedPercent = savingsGoalAutoPercent.trim()
      ? Number(savingsGoalAutoPercent.replace(",", "."))
      : null;
    const errors: Record<string, string> = {};
    if (!savingsGoalName.trim()) {
      errors.savingsGoalName = t("savings.goalNameRequired");
    }
    if (savingsGoalTarget.trim() && parsedTarget === null) {
      errors.savingsGoalTarget = t("savings.targetAmountInvalid", {
        decimals: currencyDecimals(currency),
      });
    }
    if (
      parsedPercent === null ||
      !Number.isFinite(parsedPercent) ||
      parsedPercent <= 0 ||
      parsedPercent > 100
    ) {
      errors.savingsGoalAutoPercent = t("savings.automaticPercentageInvalid");
    }
    if (savingsGoalTargetDate && !isValidDate(savingsGoalTargetDate)) {
      errors.savingsGoalTargetDate = t("savings.targetDateInvalid");
    }
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of [
        "savingsGoalName",
        "savingsGoalTarget",
        "savingsGoalAutoPercent",
        "savingsGoalTargetDate",
      ]) {
        delete next[key];
      }
      return { ...next, ...errors };
    });
    if (Object.keys(errors).length || parsedPercent === null) {
      setIsError(false);
      setNotice("");
      return;
    }
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      const input = {
        name: savingsGoalName.trim(),
        target_amount: parsedTarget,
        target_date: savingsGoalTargetDate || null,
        automatic_percentage: parsedPercent,
      };
      if (editingSavingsGoalId) {
        await spendwiseApi.updateSavingsGoal(
          accessToken,
          selectedBudgetId,
          editingSavingsGoalId,
          input,
        );
      } else {
        await spendwiseApi.createSavingsGoal(
          accessToken,
          selectedBudgetId,
          input,
        );
      }
      const updatedGoalId = editingSavingsGoalId;
      setEditingSavingsGoalId("");
      setSavingsGoalName("");
      setSavingsGoalTarget("");
      setSavingsGoalAutoPercent("");
      setSavingsGoalTargetDate("");
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.savingsGoalName;
        delete next.savingsGoalTarget;
        delete next.savingsGoalAutoPercent;
        delete next.savingsGoalTargetDate;
        return next;
      });
      await loadWorkspace(selectedBudgetId);
      setShowSavingsGoalForm(false);
      if (updatedGoalId) setSelectedSavingsGoalId(updatedGoalId);
      setNotice(
        t(updatedGoalId ? "savings.goalUpdated" : "savings.goalCreated"),
      );
    } catch {
      setIsError(true);
      setNotice(t("savings.goalCreateError"));
    } finally {
      setIsSaving(false);
    }
  }

  function editSavingsGoal(goal: SavingsGoal) {
    setEditingSavingsGoalId(goal.id);
    setSavingsGoalName(goal.name);
    setSavingsGoalTarget(goal.target_amount?.toString() ?? "");
    setSavingsGoalAutoPercent(goal.automatic_percentage?.toString() ?? "");
    setSavingsGoalTargetDate(goal.target_date ?? "");
    setFieldErrors({});
    setNotice("");
    setIsError(false);
    setConfirmSavingsArchive(false);
    setSelectedSavingsGoalId("");
    setShowSavingsGoalForm(true);
  }

  function cancelSavingsGoalEdit() {
    setEditingSavingsGoalId("");
    setSavingsGoalName("");
    setSavingsGoalTarget("");
    setSavingsGoalAutoPercent("");
    setSavingsGoalTargetDate("");
    setFieldErrors({});
    setShowSavingsGoalForm(false);
  }

  async function changeSavingsGoalArchive(goalId: string, archived: boolean) {
    if (!selectedBudgetId || isSaving) return;
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.setSavingsGoalArchived(
        accessToken,
        selectedBudgetId,
        goalId,
        archived,
      );
      setSelectedSavingsGoalId("");
      setConfirmSavingsArchive(false);
      await loadWorkspace(selectedBudgetId);
      setNotice(t(archived ? "savings.goalArchived" : "savings.goalRestored"));
    } catch {
      setIsError(true);
      setNotice(t("savings.goalManageError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function submitSavingsReservation() {
    if (!selectedBudgetId || !selectedPeriodId || !savingsReservationGoalId)
      return;
    const parsedAmount = numberValue(savingsReservationAmount, currency);
    if (!parsedAmount) {
      setFieldErrors((current) => ({
        ...current,
        savingsReservationAmount: t("savings.reservationAmountInvalid", {
          decimals: currencyDecimals(currency),
        }),
      }));
      setIsError(false);
      setNotice("");
      return;
    }
    if (parsedAmount > availableToReserve) {
      setFieldErrors((current) => ({
        ...current,
        savingsReservationAmount: t("savings.amountExceedsAvailable"),
      }));
      setIsError(false);
      setNotice("");
      return;
    }
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.savingsReservationAmount;
      return next;
    });
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.reserveForSavingsGoal(accessToken, selectedBudgetId, {
        goal_id: savingsReservationGoalId,
        period_id: selectedPeriodId,
        amount: parsedAmount,
      });
      setSavingsReservationAmount("");
      const [reservations, totals, periodTotal] = await Promise.all([
        spendwiseApi.listSavingsReservations(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.listSavingsGoalTotals(accessToken, selectedBudgetId),
        spendwiseApi.getSavingsPeriodReservationTotal(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
        ),
      ]);
      setSavingsReservations(reservations);
      setHasMoreSavingsReservations(reservations.length === 20);
      setSavingsGoalTotals(totals);
      setSavingsPeriodReservedTotal(periodTotal);
      setNotice(t("savings.reservationCreated"));
    } catch {
      setIsError(true);
      setNotice(t("savings.reservationError"));
    } finally {
      setIsSaving(false);
    }
  }

  function resetSavings() {
    setSelectedSavingsGoalId("");
    setEditingSavingsGoalId("");
    setConfirmSavingsArchive(false);
    setShowSavingsGoalForm(false);
    setShowArchivedSavingsGoals(false);
    setDashboardGoalData(null);
  }
  return {
    selectedSavingsGoalId,
    setSelectedSavingsGoalId,
    editingSavingsGoalId,
    confirmSavingsArchive,
    setConfirmSavingsArchive,
    showArchivedSavingsGoals,
    setShowArchivedSavingsGoals,
    setDashboardGoalRetry,
    visibleSavingsGoalCount,
    setVisibleSavingsGoalCount,
    savingsGoalName,
    setSavingsGoalName,
    showSavingsGoalForm,
    setShowSavingsGoalForm,
    savingsGoalTarget,
    setSavingsGoalTarget,
    savingsGoalAutoPercent,
    setSavingsGoalAutoPercent,
    savingsGoalTargetDate,
    setSavingsGoalTargetDate,
    savingsReservationGoalId,
    setSavingsReservationGoalId,
    savingsReservationAmount,
    setSavingsReservationAmount,
    currentGoalPeriod,
    currentGoalPeriodId,
    hasSavingsGoals,
    selectedSavingsGoal,
    currentGoalData,
    savingsProgressByGoal,
    submitSavingsGoal,
    editSavingsGoal,
    cancelSavingsGoalEdit,
    changeSavingsGoalArchive,
    submitSavingsReservation,
    resetSavings,
  };
}

export type Savings = ReturnType<typeof useSavings>;
