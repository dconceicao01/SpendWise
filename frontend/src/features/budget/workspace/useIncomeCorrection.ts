import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currencyDecimals } from "@/lib/money";
import { spendwiseApi, type IncomeEntry } from "@/lib/spendwise-api";
import type { AnnualStatistics } from "./useAnnualStatistics";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { MovementData } from "./useMovementData";
import { isValidDate, numberValue, today } from "./workspace-rules";

export function useIncomeCorrection({
  accessToken,
  feedback,
  data,
  movements,
  annual,
}: {
  accessToken: string;
  feedback: Feedback;
  data: BudgetData;
  movements: MovementData;
  annual: AnnualStatistics;
}) {
  const { t } = useTranslation();
  const { setFieldErrors, setIsError, setIsSaving, setNotice } = feedback;
  const { periods, selectedBudget, selectedBudgetId, selectedPeriodId } = data;
  const currency = selectedBudget?.currency_code ?? "EUR";
  const { loadMovements, setCorrectionEntryId } = movements;
  const { setAnnualRefreshKey } = annual;

  const [correctionAmount, setCorrectionAmount] = useState("");
  const [correctionSign, setCorrectionSign] = useState<1 | -1>(1);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionDate, setCorrectionDate] = useState(today());

  async function submitIncomeCorrection(income: IncomeEntry) {
    if (!selectedBudgetId) return;
    setNotice("");
    setIsError(false);
    const parsedAmount = numberValue(correctionAmount, currency);
    const nextFieldErrors: Record<string, string> = {};
    const selectedPeriod = periods.find(
      (period) => period.id === selectedPeriodId,
    );
    if (!parsedAmount) {
      nextFieldErrors.incomeCorrectionAmount = t("movement.amountInvalid", {
        decimals: currencyDecimals(currency),
      });
    }
    if (
      !selectedPeriod ||
      !isValidDate(correctionDate) ||
      correctionDate < selectedPeriod.starts_on ||
      correctionDate > selectedPeriod.ends_on
    ) {
      nextFieldErrors.incomeCorrectionDate = t(
        "movement.correctionDateInvalid",
      );
    }
    if (!correctionReason.trim()) {
      nextFieldErrors.incomeCorrectionReason = t(
        "movement.correctionDescriptionRequired",
      );
    }
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length || !parsedAmount) return;

    setIsSaving(true);
    let correctionSaved = false;
    try {
      await spendwiseApi.createIncomeCorrection(
        accessToken,
        selectedBudgetId,
        income.id,
        {
          period_id: selectedPeriodId,
          amount_delta: parsedAmount * correctionSign,
          occurred_on: correctionDate,
          reason: correctionReason.trim(),
        },
      );
      correctionSaved = true;
      setCorrectionAmount("");
      setCorrectionReason("");
      setCorrectionEntryId(null);
      setNotice(t("movement.incomeCorrectionSaved"));
      await loadMovements();
      setAnnualRefreshKey((current) => current + 1);
    } catch {
      setIsError(true);
      setNotice(
        correctionSaved
          ? t("movement.savedRefreshError")
          : t("movement.incomeCorrectionError"),
      );
    } finally {
      setIsSaving(false);
    }
  }

  function startIncomeCorrection(incomeId: string) {
    setCorrectionEntryId(incomeId);
    setCorrectionAmount("");
    setCorrectionReason("");
    setCorrectionSign(1);
    setCorrectionDate(today());
    setFieldErrors({});
  }
  return {
    correctionAmount,
    setCorrectionAmount,
    correctionSign,
    setCorrectionSign,
    correctionReason,
    setCorrectionReason,
    correctionDate,
    setCorrectionDate,
    submitIncomeCorrection,
    startIncomeCorrection,
  };
}

export type IncomeCorrectionForm = ReturnType<typeof useIncomeCorrection>;
