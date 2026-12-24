import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ReceiptOutcome } from "@/features/budget/ReceiptScanner";
import { suggestPeriodDate } from "@/features/budget/period-dates";
import {
  isLikelyDuplicate,
  suggestClassification,
  type ReceiptExpense,
} from "@/features/budget/receipt-qr";
import {
  spendwiseApi,
  type ExpenseEntry,
  type ExpenseSchedule,
  type IncomeSchedule,
  type IncomeScheduleFrequency,
  type MonthlyShortMonthBehavior,
} from "@/lib/spendwise-api";
import type { AnnualStatistics } from "./useAnnualStatistics";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { MovementData } from "./useMovementData";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";
import { isValidDate, numberValue, today } from "./workspace-rules";

export function useMovementForm({
  accessToken,
  feedback,
  navigation,
  data,
  movements,
  annual,
}: {
  accessToken: string;
  feedback: Feedback;
  navigation: WorkspaceNavigationState;
  data: BudgetData;
  movements: MovementData;
  annual: AnnualStatistics;
}) {
  const { t, i18n } = useTranslation();
  const { setFieldErrors, setIsError, setIsSaving, setNotice } = feedback;
  const { tab } = navigation;
  const {
    activeCategories,
    currentWorkspaceRequest,
    expenseSchedules,
    loadWorkspace,
    orderedPeriods,
    selectedBudgetId,
    selectedPeriod,
    selectedPeriodId,
    setExpenseLabelsByCategory,
  } = data;
  const { expenses, loadMovements, selectPeriod, setExpenses } = movements;
  const { setAnnualRefreshKey } = annual;

  const [amount, setAmount] = useState("");
  const [movementDateInput, setMovementDateInput] = useState<{
    key: string;
    value: string;
  } | null>(null);
  const [scheduleFrequency, setScheduleFrequency] =
    useState<IncomeScheduleFrequency>("MONTHLY");
  const [shortMonthBehavior, setShortMonthBehavior] =
    useState<MonthlyShortMonthBehavior>("LAST_DAY");
  const [scheduleEndDate, setScheduleEndDate] = useState("");
  const [incomeRecurring, setIncomeRecurring] = useState(false);
  const [expenseRecurring, setExpenseRecurring] = useState(false);
  const [incomeDescription, setIncomeDescription] = useState("");
  const [movementCategoryId, setMovementCategoryId] = useState("");
  const [movementLabelId, setMovementLabelId] = useState("");
  const [newExpenseLabelName, setNewExpenseLabelName] = useState("");
  const [isAddingExpenseLabel, setIsAddingExpenseLabel] = useState(false);
  const [reclassifyingExpenseId, setReclassifyingExpenseId] = useState<
    string | null
  >(null);
  const [description, setDescription] = useState("");
  const [invoiceStatus, setInvoiceStatus] = useState<
    "NOT_REQUESTED" | "REQUESTED"
  >("NOT_REQUESTED");
  const [supplierNipc, setSupplierNipc] = useState("");
  const [adjustmentSign, setAdjustmentSign] = useState<1 | -1>(1);
  const [reason, setReason] = useState("");
  const canRepeatExpenses = expenseSchedules !== null;
  const isRecurring =
    tab === "income"
      ? incomeRecurring
      : tab === "expense" && expenseRecurring && canRepeatExpenses;
  const movementDateKey = `${selectedBudgetId}:${selectedPeriodId}:${tab}`;
  const movementDate =
    movementDateInput?.key === movementDateKey
      ? movementDateInput.value
      : tab === "income" && selectedPeriod
        ? suggestPeriodDate(selectedPeriod, today())
        : today();

  /** Fills in the expense form from a receipt. Saving stays with the person. */
  async function fillFromReceipt(
    receipt: ReceiptExpense,
  ): Promise<ReceiptOutcome> {
    const period = [selectedPeriod, ...orderedPeriods].find(
      (item) =>
        item && item.starts_on <= receipt.date && receipt.date <= item.ends_on,
    );
    if (!period) return "noPeriod";

    // Earlier invoices only help to suggest a category and spot duplicates, so
    // the form is still filled in when they cannot be loaded.
    const requestId = currentWorkspaceRequest();
    const [year, month] = receipt.date.split("-").map(Number);
    const lookups = await Promise.allSettled(
      [month, null].map((lookupMonth) =>
        spendwiseApi.listRequestedInvoices(
          accessToken,
          selectedBudgetId,
          year,
          lookupMonth,
        ),
      ),
    );
    if (requestId !== currentWorkspaceRequest()) return "filled";
    const pastExpenses = [
      ...expenses,
      ...lookups.flatMap((lookup) =>
        lookup.status === "fulfilled" ? lookup.value : [],
      ),
    ];
    const suggestion = suggestClassification(
      pastExpenses,
      receipt.supplierNipc,
      activeCategories.map((category) => category.id),
    );

    if (period.id !== selectedPeriodId) selectPeriod(period.id);
    setMovementDateInput({
      key: `${selectedBudgetId}:${period.id}:expense`,
      value: receipt.date,
    });
    setAmount(
      i18n.language.startsWith("pt")
        ? receipt.amount.replace(".", ",")
        : receipt.amount,
    );
    setExpenseRecurring(false);
    setInvoiceStatus("REQUESTED");
    setSupplierNipc(receipt.supplierNipc);
    if (suggestion) {
      setMovementCategoryId(suggestion.categoryId);
      setMovementLabelId(suggestion.labelId);
    }
    setFieldErrors({});
    return isLikelyDuplicate(pastExpenses, receipt) ? "duplicate" : "filled";
  }

  async function submitMovement() {
    if (!selectedBudgetId || !selectedPeriodId) return;
    setNotice("");
    setIsError(false);
    const parsedAmount = numberValue(amount);
    const nextFieldErrors: Record<string, string> = {};
    if (!parsedAmount)
      nextFieldErrors.movementAmount = t("movement.amountInvalid");
    if (
      !isValidDate(movementDate) ||
      (tab === "income" &&
        !incomeRecurring &&
        selectedPeriod &&
        (movementDate < selectedPeriod.starts_on ||
          movementDate > selectedPeriod.ends_on))
    ) {
      nextFieldErrors.movementDate = t("movement.dateInvalid");
    }
    if (
      isRecurring &&
      scheduleEndDate &&
      (!isValidDate(scheduleEndDate) || scheduleEndDate < movementDate)
    ) {
      nextFieldErrors.scheduleEndDate = t("schedule.endDateInvalid");
    }
    if (tab !== "income" && !movementCategoryId) {
      nextFieldErrors.movementCategory = t("movement.categoryRequired");
    }
    if (tab === "expense" && !movementLabelId) {
      nextFieldErrors.movementLabel = t("movement.labelRequired");
    }
    if (
      tab === "expense" &&
      !isRecurring &&
      invoiceStatus === "REQUESTED" &&
      !/^[0-9]{9}$/.test(supplierNipc)
    ) {
      nextFieldErrors.supplierNipc = t("movement.supplierNipcRequired");
    }
    if (tab === "adjustment" && !reason.trim()) {
      nextFieldErrors.movementReason = t("movement.reasonRequired");
    }
    setFieldErrors(nextFieldErrors);
    if (!parsedAmount || Object.keys(nextFieldErrors).length) {
      return;
    }
    setIsSaving(true);
    let movementSaved = false;
    try {
      if (tab === "income") {
        if (incomeRecurring) {
          await spendwiseApi.createIncomeSchedule(
            accessToken,
            selectedBudgetId,
            {
              amount: parsedAmount,
              frequency: scheduleFrequency,
              monthlyShortMonthBehavior: shortMonthBehavior,
              startDate: movementDate,
              endDate: scheduleEndDate || null,
              description: incomeDescription.trim() || null,
            },
          );
          movementSaved = true;
          setNotice(t("schedule.created"));
          setScheduleEndDate("");
          await loadWorkspace();
          setIncomeDescription("");
        } else {
          await spendwiseApi.createIncome(accessToken, selectedBudgetId, {
            period_id: selectedPeriodId,
            amount: parsedAmount,
            occurred_on: movementDate,
            description: incomeDescription.trim() || null,
          });
          movementSaved = true;
          setNotice(t("movement.incomeSaved"));
        }
      } else if (tab === "expense" && isRecurring) {
        await spendwiseApi.createExpenseSchedule(
          accessToken,
          selectedBudgetId,
          {
            categoryId: movementCategoryId,
            labelId: movementLabelId,
            amount: parsedAmount,
            frequency: scheduleFrequency,
            monthlyShortMonthBehavior: shortMonthBehavior,
            startDate: movementDate,
            endDate: scheduleEndDate || null,
            description: description.trim() || null,
          },
        );
        movementSaved = true;
        setNotice(t("schedule.expense.created"));
        setExpenseRecurring(false);
        setScheduleEndDate("");
        await loadWorkspace();
      } else if (tab === "expense") {
        await spendwiseApi.createExpense(accessToken, selectedBudgetId, {
          period_id: selectedPeriodId,
          category_id: movementCategoryId,
          label_id: movementLabelId,
          amount: parsedAmount,
          spent_on: movementDate,
          description: description.trim() || null,
          invoice_status: invoiceStatus,
          supplier_nipc: invoiceStatus === "REQUESTED" ? supplierNipc : null,
        });
        movementSaved = true;
        setNotice(t("movement.expenseSaved"));
      } else {
        await spendwiseApi.createAdjustment(accessToken, selectedBudgetId, {
          period_id: selectedPeriodId,
          category_id: movementCategoryId,
          amount_delta: parsedAmount * adjustmentSign,
          reason: reason.trim(),
          occurred_on: movementDate,
          corrected_expense_entry_id: null,
        });
        movementSaved = true;
        setNotice(t("movement.adjustmentSaved"));
      }
      setAmount("");
      setDescription("");
      setInvoiceStatus("NOT_REQUESTED");
      setSupplierNipc("");
      setIncomeDescription("");
      setReason("");
      await loadMovements();
      setAnnualRefreshKey((current) => current + 1);
    } catch {
      setIsError(true);
      setNotice(
        movementSaved
          ? t("movement.savedRefreshError")
          : t("movement.saveError"),
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function addExpenseLabel() {
    const name = newExpenseLabelName.trim();
    if (!selectedBudgetId || !movementCategoryId || !name) {
      setFieldErrors((current) => ({
        ...current,
        newExpenseLabel: t("movement.labelNameRequired"),
      }));
      return;
    }
    setIsSaving(true);
    try {
      const created = await spendwiseApi.createExpenseLabel(
        accessToken,
        selectedBudgetId,
        movementCategoryId,
        name,
      );
      setExpenseLabelsByCategory((current) => ({
        ...current,
        [movementCategoryId]: [
          ...(current[movementCategoryId] ?? []),
          created,
        ].sort((left, right) => left.name.localeCompare(right.name)),
      }));
      setMovementLabelId(created.id);
      setNewExpenseLabelName("");
      setIsAddingExpenseLabel(false);
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.movementLabel;
        delete next.newExpenseLabel;
        return next;
      });
    } catch {
      setFieldErrors((current) => ({
        ...current,
        newExpenseLabel: t("movement.labelCreateError"),
      }));
    } finally {
      setIsSaving(false);
    }
  }

  async function reclassifyExpense(expense: ExpenseEntry, labelId: string) {
    if (!selectedBudgetId) return;
    setIsSaving(true);
    try {
      const updated = await spendwiseApi.updateExpenseLabel(
        accessToken,
        selectedBudgetId,
        expense.id,
        labelId,
      );
      setExpenses((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setReclassifyingExpenseId(null);
    } catch {
      setIsError(true);
      setNotice(t("movement.labelUpdateError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function setIncomeScheduleStatus(
    schedule: IncomeSchedule,
    status: "ACTIVE" | "PAUSED" | "CANCELLED",
  ) {
    if (!selectedBudgetId) return;
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.updateIncomeSchedule(
        accessToken,
        selectedBudgetId,
        schedule.id,
        status,
      );
      await loadWorkspace();
    } catch {
      setIsError(true);
      setNotice(t("schedule.saveError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function setExpenseScheduleStatus(
    schedule: ExpenseSchedule,
    status: "ACTIVE" | "PAUSED" | "CANCELLED",
  ) {
    if (!selectedBudgetId) return;
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.updateExpenseSchedule(
        accessToken,
        selectedBudgetId,
        schedule.id,
        status,
      );
      await loadWorkspace();
    } catch {
      setIsError(true);
      setNotice(t("schedule.expense.saveError"));
    } finally {
      setIsSaving(false);
    }
  }
  return {
    amount,
    setAmount,
    setMovementDateInput,
    scheduleFrequency,
    setScheduleFrequency,
    shortMonthBehavior,
    setShortMonthBehavior,
    scheduleEndDate,
    setScheduleEndDate,
    incomeRecurring,
    setIncomeRecurring,
    canRepeatExpenses,
    setExpenseRecurring,
    isRecurring,
    incomeDescription,
    setIncomeDescription,
    movementCategoryId,
    setMovementCategoryId,
    movementLabelId,
    setMovementLabelId,
    newExpenseLabelName,
    setNewExpenseLabelName,
    isAddingExpenseLabel,
    setIsAddingExpenseLabel,
    reclassifyingExpenseId,
    setReclassifyingExpenseId,
    description,
    setDescription,
    invoiceStatus,
    setInvoiceStatus,
    supplierNipc,
    setSupplierNipc,
    adjustmentSign,
    setAdjustmentSign,
    reason,
    setReason,
    movementDateKey,
    movementDate,
    fillFromReceipt,
    submitMovement,
    addExpenseLabel,
    reclassifyExpense,
    setIncomeScheduleStatus,
    setExpenseScheduleStatus,
  };
}

export type MovementForm = ReturnType<typeof useMovementForm>;
