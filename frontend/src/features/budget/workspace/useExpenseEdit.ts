import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  currentExpenseAmount,
  expenseCorrection,
} from "@/features/budget/expense-amount";
import { currencyDecimals } from "@/lib/money";
import { spendwiseApi, type ExpenseEntry } from "@/lib/spendwise-api";
import type { AnnualStatistics } from "./useAnnualStatistics";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { MovementData } from "./useMovementData";
import type { Settlement } from "./useSettlement";
import { numberValue } from "./workspace-rules";

export function useExpenseEdit({
  accessToken,
  feedback,
  data,
  movements,
  annual,
  settlement,
}: {
  accessToken: string;
  feedback: Feedback;
  data: BudgetData;
  movements: MovementData;
  annual: AnnualStatistics;
  settlement: Settlement;
}) {
  const { t, i18n } = useTranslation();
  const { setFieldErrors, setIsError, setIsSaving, setNotice } = feedback;
  const { selectedBudget, selectedBudgetId } = data;
  const currency = selectedBudget?.currency_code ?? "EUR";
  const { loadMovements } = movements;
  const { setAnnualRefreshKey } = annual;

  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editedAmount, setEditedAmount] = useState("");
  const [editedLabelId, setEditedLabelId] = useState("");
  const [editResult, setEditResult] = useState<{
    expenseId: string;
    message: string;
    isError: boolean;
  } | null>(null);

  function startExpenseEdit(expense: ExpenseEntry) {
    const amount = String(currentExpenseAmount(expense));
    setEditingExpenseId(expense.id);
    setEditedAmount(
      i18n.language.startsWith("pt") ? amount.replace(".", ",") : amount,
    );
    setEditedLabelId(expense.label_id);
    setEditResult(null);
    setFieldErrors({});
  }

  function cancelExpenseEdit() {
    setEditingExpenseId(null);
    setEditResult(null);
    setFieldErrors({});
  }

  async function submitExpenseEdit(expense: ExpenseEntry) {
    if (!selectedBudgetId) return;
    setNotice("");
    setIsError(false);
    setEditResult(null);
    // Zero cancels an expense that should not have been recorded.
    const newAmount = /^0+([.,]0{1,4})?$/.test(editedAmount.trim())
      ? 0
      : numberValue(editedAmount, currency);
    if (newAmount === null) {
      setFieldErrors({
        editedExpenseAmount: t("movement.editAmountInvalid", {
          decimals: currencyDecimals(currency),
        }),
      });
      return;
    }
    setFieldErrors({});
    const amountDelta = expenseCorrection(expense, newAmount);
    const labelChanged = editedLabelId !== expense.label_id;
    if (!amountDelta && !labelChanged) {
      setEditingExpenseId(null);
      return;
    }

    setIsSaving(true);
    let saved = false;
    try {
      // The type goes first: repeating it after a failure changes nothing,
      // while repeating a correction would count it twice.
      if (labelChanged) {
        await spendwiseApi.updateExpenseLabel(
          accessToken,
          selectedBudgetId,
          expense.id,
          editedLabelId,
        );
      }
      if (amountDelta) {
        await spendwiseApi.createAdjustment(accessToken, selectedBudgetId, {
          period_id: expense.period_id,
          category_id: expense.category_id,
          amount_delta: amountDelta,
          reason: t("movement.expenseCorrectionReason"),
          occurred_on: expense.spent_on,
          corrected_expense_entry_id: expense.id,
        });
      }
      saved = true;
      setEditingExpenseId(null);
      setEditResult({
        expenseId: expense.id,
        message: t("movement.expenseUpdated"),
        isError: false,
      });
      // A new amount also changes who owes whom.
      if (amountDelta) await settlement.reload();
      await loadMovements();
      setAnnualRefreshKey((current) => current + 1);
    } catch {
      // The answer may have been lost after saving, so start again from what
      // the server has instead of risking the same correction twice.
      if (!saved) await loadMovements().catch(() => undefined);
      setEditResult({
        expenseId: expense.id,
        message: saved
          ? t("movement.savedRefreshError")
          : t("movement.expenseUpdateError"),
        isError: true,
      });
    } finally {
      setIsSaving(false);
    }
  }

  return {
    editingExpenseId,
    editedAmount,
    setEditedAmount,
    editedLabelId,
    setEditedLabelId,
    editResult,
    startExpenseEdit,
    cancelExpenseEdit,
    submitExpenseEdit,
  };
}

export type ExpenseEditForm = ReturnType<typeof useExpenseEdit>;
