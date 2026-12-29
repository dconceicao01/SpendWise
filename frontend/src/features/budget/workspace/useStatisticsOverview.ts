import { useEffect, useState } from "react";
import { lastChartPeriodId } from "@/features/budget/statistics-overview";
import { spendwiseApi, type StatisticsOverview } from "@/lib/spendwise-api";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { today } from "./workspace-rules";

/** Loads the chart of the selected period once for all of its periods. */
export function useStatisticsOverview({
  accessToken,
  data,
}: Pick<BudgetWorkspaceState, "accessToken" | "data">) {
  const { periods, selectedBudgetId, selectedPeriodId } = data;
  const day = today();
  const lastPeriodId = lastChartPeriodId(periods, selectedPeriodId, day);
  const [attempt, setAttempt] = useState(0);
  const key = [selectedBudgetId, lastPeriodId, day, attempt].join(":");
  const [result, setResult] = useState<{
    key: string;
    overview: StatisticsOverview | null;
  } | null>(null);

  useEffect(() => {
    let isActive = true;
    spendwiseApi
      .getStatisticsOverview(accessToken, selectedBudgetId, lastPeriodId, day)
      .then(
        (overview) => isActive && setResult({ key, overview }),
        () => isActive && setResult({ key, overview: null }),
      );
    return () => {
      isActive = false;
    };
  }, [accessToken, day, key, lastPeriodId, selectedBudgetId]);

  const current = result?.key === key ? result : null;
  return {
    today: day,
    overview: current?.overview ?? null,
    hasFailed: current !== null && !current.overview,
    retry: () => setAttempt((count) => count + 1),
  };
}
