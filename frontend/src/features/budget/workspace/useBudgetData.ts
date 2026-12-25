import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { suggestBudgetPeriod } from "@/features/budget/period-dates";
import {
  SpendWiseApiError,
  spendwiseApi,
  type AllocationSet,
  type Budget,
  type BudgetCategory,
  type BudgetPeriod,
  type ExpenseLabel,
  type ExpenseSchedule,
  type IncomeSchedule,
  type SavingsGoal,
  type SavingsGoalTotal,
} from "@/lib/spendwise-api";
import type { BudgetAllocationSummary } from "./types";
import type { Feedback } from "./useFeedback";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";
import {
  loadErrorMessage,
  summarizeAllocations,
  today,
} from "./workspace-rules";

export function useBudgetData({
  accessToken,
  initialBudgetId,
  feedback,
  navigation,
}: {
  accessToken: string;
  initialBudgetId: string;
  feedback: Feedback;
  navigation: WorkspaceNavigationState;
}) {
  const { t } = useTranslation();
  const { isLoadingMore, setIsError, setIsLoadingMore, setNotice } = feedback;
  const { workspaceView } = navigation;

  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [archivedBudgets, setArchivedBudgets] = useState<Budget[]>([]);
  const [budgetAllocationSummaries, setBudgetAllocationSummaries] = useState<
    Record<string, BudgetAllocationSummary>
  >({});
  const [selectedBudgetId, setSelectedBudgetId] = useState(initialBudgetId);
  const [allocationSets, setAllocationSets] = useState<AllocationSet[]>([]);
  const [periods, setPeriods] = useState<BudgetPeriod[]>([]);
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [expenseLabelsByCategory, setExpenseLabelsByCategory] = useState<
    Record<string, ExpenseLabel[]>
  >({});
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const [incomeSchedules, setIncomeSchedules] = useState<IncomeSchedule[]>([]);
  const [hasMoreSchedules, setHasMoreSchedules] = useState(false);
  /** Null while the API cannot offer recurring expenses. */
  const [expenseSchedules, setExpenseSchedules] = useState<
    ExpenseSchedule[] | null
  >(null);
  const [hasMoreExpenseSchedules, setHasMoreExpenseSchedules] = useState(false);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [archivedSavingsGoals, setArchivedSavingsGoals] = useState<
    SavingsGoal[]
  >([]);
  const [savingsGoalTotals, setSavingsGoalTotals] = useState<
    SavingsGoalTotal[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [budgetLoadFailed, setBudgetLoadFailed] = useState(false);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [workspaceLoadFailed, setWorkspaceLoadFailed] = useState(false);
  const budgetSummaryRequests = useRef(new Set<string>());
  const workspaceRequestId = useRef(0);

  const selectedBudget = budgets.find(
    (budget) => budget.id === selectedBudgetId,
  );
  const activeAllocationSet = allocationSets.find(
    (allocationSet) => allocationSet.status === "ACTIVE",
  );
  const activeAllocationPercentages = new Map(
    activeAllocationSet?.items.map((item) => [
      item.categoryId,
      item.percentage,
    ]) ?? [],
  );
  const activeCategories = categories.filter(
    (category) => !category.archived_at,
  );
  const selectedPeriod = periods.find(
    (period) => period.id === selectedPeriodId,
  );
  const orderedPeriods = useMemo(
    () =>
      [...periods].sort((left, right) =>
        left.starts_on.localeCompare(right.starts_on),
      ),
    [periods],
  );
  const selectedPeriodIndex = orderedPeriods.findIndex(
    (period) => period.id === selectedPeriodId,
  );

  const showBudgets = useCallback((nextBudgets: Budget[]) => {
    const activeBudgets = nextBudgets.filter((budget) => !budget.archived_at);
    setBudgets(activeBudgets);
    setArchivedBudgets(nextBudgets.filter((budget) => budget.archived_at));
    setSelectedBudgetId((current) =>
      activeBudgets.some((budget) => budget.id === current)
        ? current
        : (activeBudgets[0]?.id ?? ""),
    );
  }, []);

  const loadBudgets = useCallback(async () => {
    const nextBudgets = await spendwiseApi.listBudgets(accessToken);
    showBudgets(nextBudgets);
  }, [accessToken, showBudgets]);

  const loadWorkspace = useCallback(
    async (budgetId = selectedBudgetId) => {
      if (!budgetId) return;
      const requestId = ++workspaceRequestId.current;
      setIsLoadingWorkspace(true);
      setWorkspaceLoadFailed(false);
      try {
        const [
          nextPeriods,
          nextCategories,
          nextSchedules,
          nextExpenseSchedules,
          nextAllocationSets,
          nextSavingsGoals,
          nextSavingsGoalTotals,
        ] = await Promise.all([
          spendwiseApi.listPeriods(accessToken, budgetId),
          spendwiseApi.listCategories(accessToken, budgetId),
          spendwiseApi.listIncomeSchedules(accessToken, budgetId, 0),
          // The database may not have recurring expenses yet. The budget must
          // still open, only without that option.
          spendwiseApi
            .listExpenseSchedules(accessToken, budgetId, 0)
            .catch(() => null),
          spendwiseApi.listAllocationSets(accessToken, budgetId),
          spendwiseApi.listSavingsGoals(accessToken, budgetId),
          spendwiseApi.listSavingsGoalTotals(accessToken, budgetId),
        ]);
        const labelGroups = await Promise.all(
          nextCategories.map(
            async (category) =>
              [
                category.id,
                await spendwiseApi.listExpenseLabels(
                  accessToken,
                  budgetId,
                  category.id,
                ),
              ] as const,
          ),
        );
        if (requestId !== workspaceRequestId.current) return;
        setPeriods(nextPeriods);
        setCategories(nextCategories);
        setExpenseLabelsByCategory(Object.fromEntries(labelGroups));
        setIncomeSchedules(nextSchedules);
        setHasMoreSchedules(nextSchedules.length === 20);
        setExpenseSchedules(nextExpenseSchedules);
        setHasMoreExpenseSchedules(nextExpenseSchedules?.length === 20);
        setAllocationSets(nextAllocationSets);
        setSavingsGoals(nextSavingsGoals.filter((goal) => !goal.archived_at));
        setArchivedSavingsGoals(
          nextSavingsGoals.filter((goal) => !!goal.archived_at),
        );
        setSavingsGoalTotals(nextSavingsGoalTotals);
        setBudgetAllocationSummaries((current) => ({
          ...current,
          [budgetId]: {
            items: summarizeAllocations(nextCategories, nextAllocationSets),
            loading: false,
            failed: false,
          },
        }));
        setSelectedPeriodId((current) =>
          nextPeriods.some((period) => period.id === current)
            ? current
            : (suggestBudgetPeriod(nextPeriods, today())?.id ?? ""),
        );
      } catch (error) {
        if (requestId !== workspaceRequestId.current) return;
        setWorkspaceLoadFailed(true);
        throw error;
      } finally {
        if (requestId === workspaceRequestId.current) {
          setIsLoadingWorkspace(false);
        }
      }
    },
    [accessToken, selectedBudgetId],
  );

  const loadMoreSchedules = useCallback(async () => {
    if (!selectedBudgetId || isLoadingMore || !hasMoreSchedules) return;
    const requestId = workspaceRequestId.current;
    setIsLoadingMore(true);
    try {
      const next = await spendwiseApi.listIncomeSchedules(
        accessToken,
        selectedBudgetId,
        incomeSchedules.length,
      );
      if (requestId !== workspaceRequestId.current) return;
      setIncomeSchedules((current) => [...current, ...next]);
      setHasMoreSchedules(next.length === 20);
    } catch {
      setIsError(true);
      setNotice(t("common.error"));
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    accessToken,
    hasMoreSchedules,
    incomeSchedules.length,
    isLoadingMore,
    selectedBudgetId,
    setIsError,
    setIsLoadingMore,
    setNotice,
    t,
  ]);

  const expenseScheduleCount = expenseSchedules?.length ?? 0;
  const loadMoreExpenseSchedules = useCallback(async () => {
    if (!selectedBudgetId || isLoadingMore || !hasMoreExpenseSchedules) return;
    const requestId = workspaceRequestId.current;
    setIsLoadingMore(true);
    try {
      const next = await spendwiseApi.listExpenseSchedules(
        accessToken,
        selectedBudgetId,
        expenseScheduleCount,
      );
      if (requestId !== workspaceRequestId.current) return;
      setExpenseSchedules((current) => [...(current ?? []), ...next]);
      setHasMoreExpenseSchedules(next.length === 20);
    } catch {
      setIsError(true);
      setNotice(t("common.error"));
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    accessToken,
    expenseScheduleCount,
    hasMoreExpenseSchedules,
    isLoadingMore,
    selectedBudgetId,
    setIsError,
    setIsLoadingMore,
    setNotice,
    t,
  ]);

  useEffect(() => {
    let active = true;
    spendwiseApi
      .listBudgets(accessToken)
      .then((nextBudgets) => {
        if (!active) return;
        showBudgets(nextBudgets);
      })
      .catch((error: unknown) => {
        if (active) {
          setBudgetLoadFailed(true);
          setIsError(true);
          setNotice(
            error instanceof SpendWiseApiError && error.status === 401
              ? t("budget.sessionError")
              : error instanceof SpendWiseApiError && error.status === 0
                ? t("budget.apiUnavailable")
                : t("budget.apiError"),
          );
        }
      })
      .finally(() => active && setIsLoading(false));
    return () => {
      active = false;
    };
  }, [accessToken, setIsError, setNotice, showBudgets, t]);

  useEffect(() => {
    if (workspaceView !== "budgets" || !budgets.length) return;
    const missingBudgets = budgets.filter(
      (budget) =>
        !budgetAllocationSummaries[budget.id] &&
        !budgetSummaryRequests.current.has(budget.id),
    );
    if (!missingBudgets.length) return;

    for (const budget of missingBudgets) {
      budgetSummaryRequests.current.add(budget.id);
    }
    setBudgetAllocationSummaries((current) => ({
      ...current,
      ...Object.fromEntries(
        missingBudgets.map((budget) => [
          budget.id,
          { items: [], loading: true, failed: false },
        ]),
      ),
    }));

    void Promise.all(
      missingBudgets.map(async (budget) => {
        try {
          const [nextCategories, nextAllocationSets] = await Promise.all([
            spendwiseApi.listCategories(accessToken, budget.id),
            spendwiseApi.listAllocationSets(accessToken, budget.id),
          ]);
          return {
            budgetId: budget.id,
            summary: {
              items: summarizeAllocations(nextCategories, nextAllocationSets),
              loading: false,
              failed: false,
            },
          };
        } catch {
          return {
            budgetId: budget.id,
            summary: { items: [], loading: false, failed: true },
          };
        } finally {
          budgetSummaryRequests.current.delete(budget.id);
        }
      }),
    ).then((results) => {
      setBudgetAllocationSummaries((current) => ({
        ...current,
        ...Object.fromEntries(
          results.map(({ budgetId, summary }) => [budgetId, summary]),
        ),
      }));
    });
  }, [accessToken, budgetAllocationSummaries, budgets, workspaceView]);

  useEffect(() => {
    if (!selectedBudgetId) return;
    const timer = setTimeout(() => {
      void loadWorkspace().catch((error: unknown) => {
        setIsError(true);
        setNotice(loadErrorMessage(error, t, t("budget.loadError")));
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace, selectedBudgetId, setIsError, setNotice, t]);

  async function retryBudgetLoad() {
    setIsLoading(true);
    setBudgetLoadFailed(false);
    setNotice("");
    try {
      const nextBudgets = await spendwiseApi.listBudgets(accessToken);
      showBudgets(nextBudgets);
    } catch (error) {
      setBudgetLoadFailed(true);
      setIsError(true);
      setNotice(
        error instanceof SpendWiseApiError && error.status === 401
          ? t("budget.sessionError")
          : error instanceof SpendWiseApiError && error.status === 0
            ? t("budget.apiUnavailable")
            : t("budget.apiError"),
      );
    } finally {
      setIsLoading(false);
    }
  }

  /** Drops everything loaded for the previous budget and selects another. */
  function selectBudgetData(budgetId: string) {
    workspaceRequestId.current += 1;
    setSelectedBudgetId(budgetId);
    setIsLoadingWorkspace(true);
    setWorkspaceLoadFailed(false);
    setSelectedPeriodId("");
    setPeriods([]);
    setCategories([]);
    setAllocationSets([]);
    setExpenseSchedules(null);
    setHasMoreExpenseSchedules(false);
    setArchivedSavingsGoals([]);
    setSavingsGoalTotals([]);
  }

  /** Changes when newer data was asked for, so older answers can be ignored. */
  function currentWorkspaceRequest() {
    return workspaceRequestId.current;
  }
  return {
    budgets,
    setBudgets,
    archivedBudgets,
    budgetAllocationSummaries,
    selectedBudgetId,
    setSelectedBudgetId,
    setAllocationSets,
    periods,
    setPeriods,
    categories,
    setCategories,
    expenseLabelsByCategory,
    setExpenseLabelsByCategory,
    selectedPeriodId,
    setSelectedPeriodId,
    incomeSchedules,
    hasMoreSchedules,
    expenseSchedules,
    hasMoreExpenseSchedules,
    savingsGoals,
    archivedSavingsGoals,
    savingsGoalTotals,
    setSavingsGoalTotals,
    isLoading,
    budgetLoadFailed,
    isLoadingWorkspace,
    workspaceLoadFailed,
    selectedBudget,
    activeAllocationPercentages,
    activeCategories,
    selectedPeriod,
    orderedPeriods,
    selectedPeriodIndex,
    loadBudgets,
    loadWorkspace,
    loadMoreSchedules,
    loadMoreExpenseSchedules,
    retryBudgetLoad,
    selectBudgetData,
    currentWorkspaceRequest,
  };
}

export type BudgetData = ReturnType<typeof useBudgetData>;
