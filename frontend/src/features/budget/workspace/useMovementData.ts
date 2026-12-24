import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { calculateExpenseCategoryShares } from "@/features/budget/budget-summary";
import {
  spendwiseApi,
  type BudgetAdjustment,
  type ExpenseEntry,
  type IncomeCorrection,
  type IncomeEntry,
  type PeriodStatisticsResponse,
  type SavingsReservation,
} from "@/lib/spendwise-api";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";
import { loadErrorMessage } from "./workspace-rules";
import {
  buildCategoryBalances,
  buildLabelShares,
  monthKey,
} from "./workspace-statistics";

export function useMovementData({
  accessToken,
  feedback,
  navigation,
  data,
}: {
  accessToken: string;
  feedback: Feedback;
  navigation: WorkspaceNavigationState;
  data: BudgetData;
}) {
  const { t } = useTranslation();
  const { isLoadingMore, setIsError, setIsLoadingMore, setNotice } = feedback;
  const { tab, workspaceView } = navigation;
  const {
    categories,
    selectedBudgetId,
    selectedPeriodId,
    setSelectedPeriodId,
  } = data;

  const [incomes, setIncomes] = useState<IncomeEntry[]>([]);
  const [incomeCorrections, setIncomeCorrections] = useState<
    IncomeCorrection[]
  >([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [adjustments, setAdjustments] = useState<BudgetAdjustment[]>([]);
  const [hasMoreMovements, setHasMoreMovements] = useState({
    income: false,
    expense: false,
    adjustment: false,
  });
  const [savingsReservations, setSavingsReservations] = useState<
    SavingsReservation[]
  >([]);
  const [savingsPeriodReservedTotal, setSavingsPeriodReservedTotal] =
    useState(0);
  const [hasMoreSavingsReservations, setHasMoreSavingsReservations] =
    useState(false);
  const [periodStatistics, setPeriodStatistics] =
    useState<PeriodStatisticsResponse | null>(null);
  const [dashboardMonthIncomes, setDashboardMonthIncomes] = useState<
    IncomeEntry[]
  >([]);
  const [dashboardMonthExpenses, setDashboardMonthExpenses] = useState<
    ExpenseEntry[]
  >([]);
  const [correctionEntryId, setCorrectionEntryId] = useState<string | null>(
    null,
  );
  const movementRequestId = useRef(0);

  const periodStatisticsReady = periodStatistics?.periodId === selectedPeriodId;
  const currentStatistics = periodStatisticsReady ? periodStatistics : null;
  const categoryBalances = buildCategoryBalances(categories, currentStatistics);
  const expenseLabelShares = buildLabelShares(
    categories,
    currentStatistics?.labels ?? [],
  );
  const periodIncomeTotal = currentStatistics?.income ?? 0;
  const periodExpenseTotal = currentStatistics?.expense ?? 0;
  const periodAdjustmentTotal = currentStatistics?.adjustment ?? 0;
  const expenseCategoryShares =
    calculateExpenseCategoryShares(categoryBalances);
  const currentMonthKey = monthKey(new Date());
  const periodRemaining =
    periodIncomeTotal - periodExpenseTotal + periodAdjustmentTotal;
  const selectedPeriodReservations = savingsReservations.filter(
    (item) => item.period_id === selectedPeriodId,
  );
  const availableToReserve = Math.max(
    periodRemaining - savingsPeriodReservedTotal,
    0,
  );
  const currentMonthIncomes = dashboardMonthIncomes
    .filter((item) => item.occurred_on.startsWith(currentMonthKey))
    .sort((left, right) => right.occurred_on.localeCompare(left.occurred_on));
  const currentMonthExpenses = dashboardMonthExpenses
    .filter((item) => item.spent_on.startsWith(currentMonthKey))
    .sort((left, right) => right.spent_on.localeCompare(left.spent_on));

  const loadMovements = useCallback(async () => {
    if (!selectedBudgetId || !selectedPeriodId) return;
    const requestId = ++movementRequestId.current;
    try {
      const [
        nextIncomes,
        nextExpenses,
        nextAdjustments,
        nextIncomeCorrections,
        nextPeriodStatistics,
        nextSavingsReservations,
        nextSavingsPeriodTotal,
      ] = await Promise.all([
        spendwiseApi.listIncomes(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.listExpenses(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.listAdjustments(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.listIncomeCorrections(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.getPeriodStatistics(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
        ),
        spendwiseApi.listSavingsReservations(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.getSavingsPeriodReservationTotal(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
        ),
      ]);
      if (requestId !== movementRequestId.current) return;
      setIncomes(nextIncomes);
      setExpenses(nextExpenses);
      setAdjustments(nextAdjustments);
      setIncomeCorrections(nextIncomeCorrections);
      setPeriodStatistics(nextPeriodStatistics);
      setSavingsReservations(nextSavingsReservations);
      setHasMoreSavingsReservations(nextSavingsReservations.length === 20);
      setSavingsPeriodReservedTotal(nextSavingsPeriodTotal);
      setDashboardMonthIncomes(nextIncomes);
      setDashboardMonthExpenses(nextExpenses);
      setHasMoreMovements({
        income: nextIncomes.length === 20,
        expense: nextExpenses.length === 20,
        adjustment: nextAdjustments.length === 20,
      });
    } catch (error) {
      if (requestId !== movementRequestId.current) return;
      throw error;
    }
  }, [accessToken, selectedBudgetId, selectedPeriodId]);

  const loadMoreSavingsReservations = useCallback(async () => {
    if (
      !selectedBudgetId ||
      !selectedPeriodId ||
      isLoadingMore ||
      !hasMoreSavingsReservations
    )
      return;
    const requestId = movementRequestId.current;
    setIsLoadingMore(true);
    try {
      const next = await spendwiseApi.listSavingsReservations(
        accessToken,
        selectedBudgetId,
        selectedPeriodId,
        savingsReservations.length,
      );
      if (requestId !== movementRequestId.current) return;
      setSavingsReservations((current) => [...current, ...next]);
      setHasMoreSavingsReservations(next.length === 20);
    } catch {
      setIsError(true);
      setNotice(t("common.error"));
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    accessToken,
    hasMoreSavingsReservations,
    isLoadingMore,
    savingsReservations.length,
    selectedBudgetId,
    selectedPeriodId,
    setIsError,
    setIsLoadingMore,
    setNotice,
    t,
  ]);

  const loadMoreMovements = useCallback(async () => {
    if (!selectedBudgetId || !selectedPeriodId || isLoadingMore) return;
    const requestId = movementRequestId.current;
    setIsLoadingMore(true);
    try {
      if (tab === "income" && hasMoreMovements.income) {
        const [next, nextCorrections] = await Promise.all([
          spendwiseApi.listIncomes(
            accessToken,
            selectedBudgetId,
            selectedPeriodId,
            incomes.length,
          ),
          spendwiseApi.listIncomeCorrections(
            accessToken,
            selectedBudgetId,
            selectedPeriodId,
            incomeCorrections.length,
          ),
        ]);
        if (requestId !== movementRequestId.current) return;
        setIncomes((current) => [...current, ...next]);
        setIncomeCorrections((current) => [...current, ...nextCorrections]);
        setHasMoreMovements((current) => ({
          ...current,
          income: next.length === 20,
        }));
      } else if (tab === "expense" && hasMoreMovements.expense) {
        const next = await spendwiseApi.listExpenses(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          expenses.length,
        );
        if (requestId !== movementRequestId.current) return;
        setExpenses((current) => [...current, ...next]);
        setHasMoreMovements((current) => ({
          ...current,
          expense: next.length === 20,
        }));
      } else if (tab === "adjustment" && hasMoreMovements.adjustment) {
        const next = await spendwiseApi.listAdjustments(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          adjustments.length,
        );
        if (requestId !== movementRequestId.current) return;
        setAdjustments((current) => [...current, ...next]);
        setHasMoreMovements((current) => ({
          ...current,
          adjustment: next.length === 20,
        }));
      }
    } catch {
      setIsError(true);
      setNotice(t("common.error"));
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    accessToken,
    adjustments.length,
    expenses.length,
    hasMoreMovements,
    incomeCorrections.length,
    incomes.length,
    isLoadingMore,
    selectedBudgetId,
    selectedPeriodId,
    setIsError,
    setIsLoadingMore,
    setNotice,
    t,
    tab,
  ]);

  useEffect(() => {
    if (workspaceView === "budgets") return;
    const timer = setTimeout(() => {
      void loadMovements().catch((error: unknown) => {
        setIsError(true);
        setNotice(loadErrorMessage(error, t, t("movement.loadError")));
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMovements, setIsError, setNotice, t, workspaceView]);

  /** Clears the movements on screen. Pending answers for them are ignored. */
  function clearPeriodMovements() {
    movementRequestId.current += 1;
    setPeriodStatistics(null);
    setSavingsReservations([]);
    setSavingsPeriodReservedTotal(0);
    setHasMoreSavingsReservations(false);
    setHasMoreMovements({ income: false, expense: false, adjustment: false });
    setIncomes([]);
    setIncomeCorrections([]);
    setExpenses([]);
    setAdjustments([]);
    setCorrectionEntryId(null);
  }

  function selectPeriod(periodId: string) {
    setSelectedPeriodId(periodId);
    clearPeriodMovements();
  }

  function resetMovements() {
    clearPeriodMovements();
    setDashboardMonthIncomes([]);
    setDashboardMonthExpenses([]);
  }
  return {
    incomes,
    incomeCorrections,
    expenses,
    adjustments,
    hasMoreMovements,
    setSavingsReservations,
    setSavingsPeriodReservedTotal,
    hasMoreSavingsReservations,
    setHasMoreSavingsReservations,
    correctionEntryId,
    setCorrectionEntryId,
    categoryBalances,
    expenseCategoryShares,
    expenseLabelShares,
    periodIncomeTotal,
    periodExpenseTotal,
    periodAdjustmentTotal,
    periodRemaining,
    periodStatisticsReady,
    savingsPeriodReservedTotal,
    selectedPeriodReservations,
    availableToReserve,
    currentMonthIncomes,
    currentMonthExpenses,
    loadMovements,
    loadMoreSavingsReservations,
    loadMoreMovements,
    selectPeriod,
    resetMovements,
  };
}

export type MovementData = ReturnType<typeof useMovementData>;
