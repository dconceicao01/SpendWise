import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ReceiptOutcome } from "@/features/budget/ReceiptScanner";
import type { VoiceOutcome } from "@/features/budget/VoiceExpense";
import { classifySpokenExpense } from "@/features/budget/voice-classification";
import { parseSpokenExpense } from "@/features/budget/voice-expense";
import { suggestPeriodDate } from "@/features/budget/period-dates";
import {
  isLikelyDuplicate,
  latestDescription,
  suggestClassification,
  type ReceiptExpense,
} from "@/features/budget/receipt-qr";
import { currencyDecimals } from "@/lib/money";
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
import type { Settlement } from "./useSettlement";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";
import { isValidDate, numberValue, today } from "./workspace-rules";

export function useMovementForm({
  accessToken,
  feedback,
  navigation,
  data,
  movements,
  annual,
  settlement,
}: {
  accessToken: string;
  feedback: Feedback;
  navigation: WorkspaceNavigationState;
  data: BudgetData;
  movements: MovementData;
  annual: AnnualStatistics;
  settlement: Settlement;
}) {
  const { t, i18n } = useTranslation();
  const {
    setFieldErrors,
    setIsError,
    setIsSaving,
    setMovementNotice,
    setNotice,
  } = feedback;
  const { tab, workspaceView } = navigation;
  const {
    activeCategories,
    currentWorkspaceRequest,
    expenseLabelsByCategory,
    expenseSchedules,
    loadWorkspace,
    orderedPeriods,
    selectedBudgetId,
    selectedPeriod,
    selectedPeriodId,
    setExpenseLabelsByCategory,
    selectedBudget,
  } = data;
  const currency = selectedBudget?.currency_code ?? "EUR";
  const { expenses, loadMovements, selectPeriod } = movements;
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
  const [pickedCategoryId, setMovementCategoryId] = useState("");
  const [pickedLabelId, setMovementLabelId] = useState("");
  const [newExpenseLabelName, setNewExpenseLabelName] = useState("");
  const [isAddingExpenseLabel, setIsAddingExpenseLabel] = useState(false);
  const [description, setDescription] = useState("");
  const [suggestedDescription, setSuggestedDescription] = useState("");
  const [invoiceStatus, setInvoiceStatus] = useState<
    "NOT_REQUESTED" | "REQUESTED"
  >("NOT_REQUESTED");
  const [supplierNipc, setSupplierNipc] = useState("");
  const [showExpenseDetails, setShowExpenseDetails] = useState(false);
  // True once an expense is saved, while its day and category are still shown.
  const [isCarriedOver, setIsCarriedOver] = useState(false);
  // Speech that names no known category must not fall back to the latest one's.
  const [isCategoryUnclear, setIsCategoryUnclear] = useState(false);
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

  // Until a category is picked, an expense starts from the latest one's.
  const hasPickedCategory = activeCategories.some(
    (category) => category.id === pickedCategoryId,
  );
  const latestExpense =
    tab === "expense" && !hasPickedCategory && !isCategoryUnclear
      ? expenses
          .filter((expense) =>
            activeCategories.some(
              (category) => category.id === expense.category_id,
            ),
          )
          .sort((left, right) => right.spent_on.localeCompare(left.spent_on))[0]
      : undefined;
  const movementCategoryId = hasPickedCategory
    ? pickedCategoryId
    : (latestExpense?.category_id ?? "");
  const availableLabels = expenseLabelsByCategory[movementCategoryId] ?? [];
  const movementLabelId =
    [pickedLabelId, latestExpense?.label_id].find((labelId) =>
      availableLabels.some((label) => label.id === labelId),
    ) ?? "";

  function findPeriod(date: string) {
    return [selectedPeriod, ...orderedPeriods].find(
      (item) => item && item.starts_on <= date && date <= item.ends_on,
    );
  }

  /** Invoices from the latest back, page by page, up to a limit. */
  async function listPastInvoices(
    year: number,
    month: number | null,
    maxPages: number,
  ) {
    const invoices: ExpenseEntry[] = [];
    try {
      for (let page = 0; page < maxPages; page += 1) {
        const next = await spendwiseApi.listRequestedInvoices(
          accessToken,
          selectedBudgetId,
          year,
          month,
          invoices.length,
        );
        invoices.push(...next);
        if (next.length < 20) break;
      }
    } catch {
      // Keep the pages that did arrive.
    }
    return invoices;
  }

  /** Fills in the expense form from a receipt. Saving stays with the person. */
  async function fillFromReceipt(
    receipt: ReceiptExpense,
  ): Promise<ReceiptOutcome> {
    const period = findPeriod(receipt.date);
    if (!period) return "noPeriod";

    // Earlier invoices only help to suggest a category and a description and to
    // spot duplicates, so the form is still filled in when they cannot be loaded.
    const requestId = currentWorkspaceRequest();
    const [year, month] = receipt.date.split("-").map(Number);
    const lookups = await Promise.all([
      listPastInvoices(year, month, 1),
      listPastInvoices(year, null, 5),
      listPastInvoices(year - 1, null, 5),
    ]);
    if (requestId !== currentWorkspaceRequest()) return "filled";
    const pastExpenses = [...expenses, ...lookups.flat()];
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
    setShowExpenseDetails(true);
    setSupplierNipc(receipt.supplierNipc);
    // What the person wrote stays; an earlier suggestion gives way to a new one.
    if (!description.trim() || description === suggestedDescription) {
      const shopName = latestDescription(pastExpenses, receipt.supplierNipc);
      setDescription(shopName);
      setSuggestedDescription(shopName);
    }
    if (suggestion) {
      setMovementCategoryId(suggestion.categoryId);
      setMovementLabelId(suggestion.labelId);
    }
    setIsCarriedOver(false);
    setIsCategoryUnclear(false);
    setFieldErrors({});
    return isLikelyDuplicate(pastExpenses, receipt) ? "duplicate" : "filled";
  }

  /**
   * Fills in the expense form from what was said. Saying an amount describes a
   * new expense; without one, only what was said is added to the form.
   */
  function fillFromSpeech(transcript: string): VoiceOutcome {
    const isPt = i18n.language.startsWith("pt");
    const spoken = parseSpokenExpense(transcript, isPt ? "pt" : "en", today());
    if (!spoken.amount && !spoken.date && !spoken.description)
      return "notUnderstood";

    const errors: Record<string, string> = {};
    if (spoken.amount) {
      setAmount(isPt ? spoken.amount.replace(".", ",") : spoken.amount);
      setInvoiceStatus("NOT_REQUESTED");
      setSupplierNipc("");
    } else if (!numberValue(amount, currency)) {
      errors.movementAmount = t("voice.missingAmount");
    }

    // The day of the expense saved before this one is not this one's.
    const date = spoken.date ?? (isCarriedOver ? today() : movementDate);
    const period = findPeriod(date);
    if (period && period.id !== selectedPeriodId) selectPeriod(period.id);
    setMovementDateInput({
      key: `${selectedBudgetId}:${period?.id ?? selectedPeriodId}:expense`,
      value: date,
    });
    if (!period) errors.movementDate = t("voice.noPeriod");

    let categoryId =
      hasPickedCategory && !isCarriedOver ? pickedCategoryId : "";
    let labelId = categoryId ? movementLabelId : "";
    if (spoken.description) {
      setDescription(spoken.description);
      setSuggestedDescription("");
      setShowExpenseDetails(true);
      const found = classifySpokenExpense(
        spoken.description,
        activeCategories,
        expenseLabelsByCategory,
        expenses,
      );
      categoryId = found?.categoryId ?? "";
      labelId = found?.labelId ?? "";
    }
    setMovementCategoryId(categoryId);
    setMovementLabelId(labelId);
    setIsCategoryUnclear(!categoryId);
    if (!categoryId) errors.movementCategory = t("voice.missingCategory");
    else if (!labelId) errors.movementLabel = t("voice.missingLabel");

    setIsCarriedOver(false);
    setMovementNotice(null);
    setFieldErrors(errors);
    return Object.keys(errors).length ? "incomplete" : "filled";
  }

  /** Starts from today, even if an earlier period was being looked at. */
  function startNewMovement() {
    setMovementDateInput(null);
    setIsCategoryUnclear(false);
    const period = findPeriod(today());
    if (period && period.id !== selectedPeriodId) selectPeriod(period.id);
  }

  /** The quick form has no period picker, so the date chooses the period. */
  function changeMovementDate(value: string) {
    setIsCarriedOver(false);
    const period =
      workspaceView === "add" && isValidDate(value)
        ? findPeriod(value)
        : undefined;
    if (period && period.id !== selectedPeriodId) selectPeriod(period.id);
    setMovementDateInput({
      key: `${selectedBudgetId}:${period?.id ?? selectedPeriodId}:${tab}`,
      value,
    });
  }

  async function submitMovement() {
    if (!selectedBudgetId || !selectedPeriodId) return;
    setNotice("");
    setIsError(false);
    setMovementNotice(null);
    const parsedAmount = numberValue(amount, currency);
    const nextFieldErrors: Record<string, string> = {};
    if (!parsedAmount)
      nextFieldErrors.movementAmount = t("movement.amountInvalid", {
        decimals: currencyDecimals(currency),
      });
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
      setShowExpenseDetails(true);
    }
    if (tab === "expense" && !isRecurring && parsedAmount) {
      const splitError = settlement.newExpenseError(parsedAmount);
      if (splitError) nextFieldErrors.expenseSplit = splitError;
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
          setMovementNotice({ message: t("schedule.created"), isError: false });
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
          setMovementNotice({
            message: t("movement.incomeSaved"),
            isError: false,
          });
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
        setMovementNotice({
          message: t("schedule.expense.created"),
          isError: false,
        });
        setExpenseRecurring(false);
        setScheduleEndDate("");
        await loadWorkspace();
      } else if (tab === "expense") {
        await settlement.createExpense({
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
        setMovementNotice({
          message: t("movement.expenseSaved"),
          isError: false,
        });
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
        setMovementNotice({
          message: t("movement.adjustmentSaved"),
          isError: false,
        });
      }
      setAmount("");
      setIsCarriedOver(true);
      setDescription("");
      setInvoiceStatus("NOT_REQUESTED");
      setSupplierNipc("");
      setShowExpenseDetails(false);
      setIncomeDescription("");
      setReason("");
      await loadMovements();
      setAnnualRefreshKey((current) => current + 1);
    } catch {
      setMovementNotice({
        message: movementSaved
          ? t("movement.savedRefreshError")
          : t("movement.saveError"),
        isError: true,
      });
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
    startNewMovement,
    changeMovementDate,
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
    description,
    setDescription,
    invoiceStatus,
    setInvoiceStatus,
    supplierNipc,
    setSupplierNipc,
    showExpenseDetails,
    setShowExpenseDetails,
    adjustmentSign,
    setAdjustmentSign,
    reason,
    setReason,
    movementDate,
    fillFromReceipt,
    fillFromSpeech,
    submitMovement,
    addExpenseLabel,
    setIncomeScheduleStatus,
    setExpenseScheduleStatus,
  };
}

export type MovementForm = ReturnType<typeof useMovementForm>;
