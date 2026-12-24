import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  AnnualSummary,
  MonthlySummary,
} from "@/features/budget/budget-summary";
import {
  spendwiseApi,
  type AnnualStatisticsResponse,
} from "@/lib/spendwise-api";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";
import {
  buildAnnualCategoryStats,
  buildAnnualMonths,
  buildAnnualTrendStats,
  monthKey,
} from "./workspace-statistics";

export function useAnnualStatistics({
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
  const { clearFieldError, setFieldErrors, setIsError, setNotice } = feedback;
  const { workspaceView } = navigation;
  const { categories, periods, selectedBudgetId } = data;

  const [annualYear, setAnnualYear] = useState(
    String(new Date().getFullYear()),
  );
  const [annualSummary, setAnnualSummary] = useState<AnnualSummary | null>(
    null,
  );
  const [annualSummaryBudgetId, setAnnualSummaryBudgetId] = useState("");
  const [annualMonths, setAnnualMonths] = useState<MonthlySummary[]>([]);
  const [annualStatistics, setAnnualStatistics] =
    useState<AnnualStatisticsResponse | null>(null);
  const [annualRefreshKey, setAnnualRefreshKey] = useState(0);
  const [isLoadingAnnual, setIsLoadingAnnual] = useState(false);
  const [annualLoadFailed, setAnnualLoadFailed] = useState(false);
  const [dashboardMonthSummary, setDashboardMonthSummary] =
    useState<MonthlySummary | null>(null);
  const [dashboardMonthBudgetId, setDashboardMonthBudgetId] = useState("");
  const annualRequestId = useRef(0);
  const currentMonthKey = monthKey(new Date());
  const annualHasActivity = annualMonths.some(
    (item) => item.income !== 0 || item.expense !== 0 || item.adjustment !== 0,
  );
  const annualCategoryStats = useMemo(
    () => buildAnnualCategoryStats(categories, annualStatistics),
    [annualStatistics, categories],
  );
  const annualTrendStats = useMemo(
    () => buildAnnualTrendStats(annualMonths),
    [annualMonths],
  );
  const annualRemaining = annualSummary
    ? annualSummary.income - annualSummary.expense + annualSummary.adjustment
    : 0;
  const annualRemainingPercentage =
    annualSummary && annualSummary.income > 0
      ? (annualRemaining / annualSummary.income) * 100
      : null;
  const annualDataReady =
    annualSummary !== null && annualSummaryBudgetId === selectedBudgetId;
  const dashboardStatsReady = dashboardMonthBudgetId === selectedBudgetId;

  const loadAnnualSummary = useCallback(async () => {
    if (
      !selectedBudgetId ||
      !/^\d{4}$/.test(annualYear) ||
      Number(annualYear) < 1
    )
      return;

    const requestId = ++annualRequestId.current;
    // Defer state updates to the async continuation when this loader is
    // triggered by the dashboard effect.
    await Promise.resolve();
    const year = Number(annualYear);
    setAnnualLoadFailed(false);
    setIsLoadingAnnual(true);
    try {
      const summary = await spendwiseApi.getAnnualStatistics(
        accessToken,
        selectedBudgetId,
        year,
      );
      if (requestId !== annualRequestId.current) return;
      const nextAnnualSummary = {
        income: summary.income,
        expense: summary.expense,
        adjustment: summary.adjustment,
      };
      const nextAnnualMonths = buildAnnualMonths(year, summary.months);
      setAnnualSummary(nextAnnualSummary);
      setAnnualMonths(nextAnnualMonths);
      setAnnualStatistics(summary);
      setAnnualSummaryBudgetId(selectedBudgetId);
      if (year === new Date().getFullYear()) {
        const currentMonth = nextAnnualMonths.find(
          (month) => month.month === currentMonthKey,
        );
        setDashboardMonthSummary(currentMonth ?? null);
        setDashboardMonthBudgetId(selectedBudgetId);
      }
    } catch {
      if (requestId !== annualRequestId.current) return;
      setAnnualLoadFailed(true);
    } finally {
      if (requestId === annualRequestId.current) setIsLoadingAnnual(false);
    }
  }, [accessToken, annualYear, currentMonthKey, selectedBudgetId]);

  useEffect(() => {
    if (
      !selectedBudgetId ||
      !periods.length ||
      !/^\d{4}$/.test(annualYear) ||
      Number(annualYear) < 1 ||
      (workspaceView !== "dashboard" && workspaceView !== "statistics")
    )
      return;
    const timer = setTimeout(
      () => {
        void Promise.resolve().then(loadAnnualSummary);
      },
      workspaceView === "dashboard" ? 450 : 0,
    );
    return () => clearTimeout(timer);
  }, [
    annualRefreshKey,
    annualYear,
    loadAnnualSummary,
    periods.length,
    selectedBudgetId,
    workspaceView,
  ]);

  const handleLoadAnnualSummary = () => {
    if (
      !selectedBudgetId ||
      !/^\d{4}$/.test(annualYear) ||
      Number(annualYear) < 1
    ) {
      setFieldErrors({ annualYear: t("dashboard.invalidYear") });
      setNotice("");
      setIsError(false);
      return;
    }
    setIsError(false);
    setNotice("");
    void loadAnnualSummary();
  };

  function changeAnnualYear(value: string) {
    setAnnualYear(value);
    setAnnualSummary(null);
    setAnnualStatistics(null);
    setAnnualMonths([]);
    setAnnualSummaryBudgetId("");
    clearFieldError("annualYear");
  }

  function resetAnnualStatistics() {
    annualRequestId.current += 1;
    setIsLoadingAnnual(false);
    setAnnualLoadFailed(false);
    setAnnualSummary(null);
    setAnnualStatistics(null);
    setAnnualSummaryBudgetId("");
    setAnnualMonths([]);
    setDashboardMonthSummary(null);
    setDashboardMonthBudgetId("");
  }
  return {
    annualYear,
    annualSummary,
    annualMonths,
    annualRefreshKey,
    setAnnualRefreshKey,
    isLoadingAnnual,
    annualLoadFailed,
    dashboardMonthSummary,
    annualHasActivity,
    annualCategoryStats,
    annualTrendStats,
    annualRemaining,
    annualRemainingPercentage,
    annualDataReady,
    dashboardStatsReady,
    loadAnnualSummary,
    handleLoadAnnualSummary,
    changeAnnualYear,
    resetAnnualStatistics,
  };
}

export type AnnualStatistics = ReturnType<typeof useAnnualStatistics>;
