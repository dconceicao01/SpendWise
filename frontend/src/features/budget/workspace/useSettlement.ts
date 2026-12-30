import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { currentExpenseAmount } from "@/features/budget/expense-amount";
import { toPayment, type ExpenseSplit } from "@/features/budget/expense-split";
import {
  SpendWiseApiError,
  spendwiseApi,
  type BudgetSettlement,
  type CreateExpenseInput,
  type ExpenseEntry,
  type ExpensePayments,
  type SettlementTransfer,
} from "@/lib/spendwise-api";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";
import { numberValue } from "./workspace-rules";

const noPayments: ExpensePayments = { payments: [], trip_expense_ids: [] };

/** Who paid the expenses of a shared budget, and who owes whom. */
export function useSettlement({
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
  const { t, i18n } = useTranslation();
  const { setIsSaving } = feedback;
  const { workspaceView } = navigation;
  const { selectedBudget, selectedPeriodId } = data;
  const sharedBudgetId =
    selectedBudget?.budget_type === "SHARED" ? selectedBudget.id : "";
  const currency = selectedBudget?.currency_code ?? "EUR";

  const [loaded, setLoaded] = useState<{
    budgetId: string;
    settlement: BudgetSettlement | null;
  } | null>(null);
  const [loadedPayments, setLoadedPayments] = useState<
    ExpensePayments & { periodId: string }
  >({ ...noPayments, periodId: "" });
  const [chosenSplit, setChosenSplit] = useState<{
    budgetId: string;
    split: ExpenseSplit;
  } | null>(null);
  const [transfer, setTransfer] = useState({ from: "", to: "", amount: "" });
  const [transferError, setTransferError] = useState("");
  const [transferNotice, setTransferNotice] = useState("");
  const requestId = useRef(0);

  // What was loaded for another budget or period is never shown.
  const current = loaded?.budgetId === sharedBudgetId ? loaded : null;
  const settlement = current?.settlement?.available ? current.settlement : null;
  const hasPayments = loadedPayments.periodId === selectedPeriodId;
  const { payments, trip_expense_ids: tripExpenseIds } = hasPayments
    ? loadedPayments
    : noPayments;
  const isLoading = Boolean(sharedBudgetId) && !current;
  const members = settlement?.members ?? [];
  const myMemberId = settlement?.my_member_id ?? "";
  const role = selectedBudget?.current_user_role;
  const canRecord = role === "OWNER" || role === "CONTRIBUTOR";

  const defaultSplit: ExpenseSplit = {
    // Budgets that only use a shared pot keep working as before.
    payerId: settlement?.in_use && canRecord ? myMemberId : "",
    participantIds: members
      .filter((member) => member.active && member.role !== "VIEWER")
      .map((member) => member.member_id),
    customAmounts: null,
  };
  const newSplit =
    chosenSplit?.budgetId === sharedBudgetId ? chosenSplit.split : defaultSplit;

  const reload = useCallback(async () => {
    const request = ++requestId.current;
    if (!sharedBudgetId) return;
    try {
      const [settlement, nextPayments] = await Promise.all([
        spendwiseApi.getSettlement(accessToken, sharedBudgetId),
        selectedPeriodId
          ? spendwiseApi.listExpensePayments(
              accessToken,
              sharedBudgetId,
              selectedPeriodId,
            )
          : noPayments,
      ]);
      if (request !== requestId.current) return;
      setLoaded({ budgetId: sharedBudgetId, settlement });
      setLoadedPayments({ ...nextPayments, periodId: selectedPeriodId });
    } catch (error) {
      if (request !== requestId.current) return;
      // An older API does not have balances yet. That is not a failure.
      const isMissing =
        error instanceof SpendWiseApiError && error.status === 404;
      setLoaded({
        budgetId: sharedBudgetId,
        settlement: isMissing
          ? {
              available: false,
              my_member_id: null,
              in_use: false,
              members: [],
              suggestions: [],
              settlements: [],
            }
          : null,
      });
    }
  }, [accessToken, selectedPeriodId, sharedBudgetId]);

  // Every change of screen also shows what the other members did meanwhile.
  useEffect(() => {
    const timer = setTimeout(() => void reload(), 0);
    return () => clearTimeout(timer);
  }, [reload, workspaceView]);

  function resetSettlement() {
    setTransfer({ from: "", to: "", amount: "" });
    setTransferError("");
    setTransferNotice("");
  }

  const formatAmount = (amount: number) =>
    new Intl.NumberFormat(i18n.language, {
      style: "currency",
      currency,
      maximumFractionDigits: 4,
    }).format(amount);

  function memberName(memberId: string) {
    if (memberId === myMemberId) return t("settlement.you");
    return (
      members.find((member) => member.member_id === memberId)?.display_name ??
      t("settlement.formerMember")
    );
  }

  function splitError(split: ExpenseSplit, amount: number) {
    const result = toPayment(split, amount, currency);
    if (!("error" in result)) return "";
    return result.error === "participants"
      ? t("settlement.participantsRequired")
      : t("settlement.customInvalid", { amount: formatAmount(amount) });
  }

  function paymentFor(split: ExpenseSplit, amount: number) {
    const result = toPayment(split, amount, currency);
    if ("error" in result) throw new Error("The split is not valid");
    return result.payment;
  }

  /** Records an expense together with who paid it, when somebody did. */
  async function createExpense(input: CreateExpenseInput) {
    const budgetId = data.selectedBudgetId;
    const payment = settlement ? paymentFor(newSplit, input.amount) : null;
    if (!payment) {
      await spendwiseApi.createExpense(accessToken, budgetId, input);
      return;
    }
    await spendwiseApi.createSharedExpense(
      accessToken,
      budgetId,
      input,
      payment,
    );
    // The next expense is probably shared in the same way.
    setChosenSplit({ budgetId, split: { ...newSplit, customAmounts: null } });
    await reload();
  }

  /** Returns the reason when it could not be saved. */
  async function changePayment(expense: ExpenseEntry, split: ExpenseSplit) {
    const amount = currentExpenseAmount(expense);
    const invalid = splitError(split, amount);
    if (invalid) return invalid;
    setIsSaving(true);
    try {
      await spendwiseApi.setExpensePayment(
        accessToken,
        sharedBudgetId,
        expense.id,
        paymentFor(split, amount),
      );
      await reload();
      return "";
    } catch {
      return t("settlement.payerError");
    } finally {
      setIsSaving(false);
    }
  }

  const canSettle = (from: string, to: string) =>
    role === "OWNER" || (canRecord && [from, to].includes(myMemberId));

  function chooseSuggestion(suggestion: SettlementTransfer) {
    setTransferError("");
    fillTransfer(suggestion);
  }

  function fillTransfer(suggestion: SettlementTransfer) {
    setTransfer({
      from: suggestion.from_member_id,
      to: suggestion.to_member_id,
      amount: i18n.language.startsWith("pt")
        ? String(suggestion.amount).replace(".", ",")
        : String(suggestion.amount),
    });
  }

  async function saveChange(
    change: () => Promise<BudgetSettlement>,
    message: string,
  ) {
    const budgetId = sharedBudgetId;
    setTransferNotice("");
    setTransferError("");
    setIsSaving(true);
    try {
      const updated = await change();
      requestId.current += 1;
      setLoaded({ budgetId, settlement: updated });
      resetSettlement();
      setTransferNotice(message);
    } catch {
      setTransferError(t("settlement.saveError"));
      await reload();
      return false;
    } finally {
      setIsSaving(false);
    }
    return true;
  }

  /** Records what the person says was already paid of a suggestion. */
  async function recordPaid(suggestion: SettlementTransfer) {
    const isSaved = await saveChange(
      () =>
        spendwiseApi.recordSettlement(accessToken, sharedBudgetId, suggestion),
      t("settlement.saved"),
    );
    // Left in the form, so that the payment isn't forgotten.
    if (!isSaved) fillTransfer(suggestion);
  }

  async function saveTransfer() {
    const amount = numberValue(transfer.amount);
    const { from, to } = transfer;
    if (!amount || !from || !to) {
      setTransferError(t("settlement.invalid"));
      return;
    }
    const balance = (memberId: string) =>
      members.find((member) => member.member_id === memberId)?.balance ?? 0;
    const limit = Math.min(-balance(from), balance(to));
    if (amount > limit) {
      setTransferError(
        t("settlement.tooMuch", { amount: formatAmount(limit) }),
      );
      return;
    }
    await saveChange(
      () =>
        spendwiseApi.recordSettlement(accessToken, sharedBudgetId, {
          from_member_id: from,
          to_member_id: to,
          amount,
        }),
      t("settlement.saved"),
    );
  }

  const undoTransfer = (settlementId: string) =>
    saveChange(
      () =>
        spendwiseApi.undoSettlement(accessToken, sharedBudgetId, settlementId),
      t("settlement.undone"),
    );

  const myBalance =
    members.find((member) => member.member_id === myMemberId)?.balance ?? 0;
  const mySummary = !settlement?.in_use
    ? t("settlement.summaryUnused")
    : myBalance > 0
      ? t("settlement.summaryOwed", { amount: formatAmount(myBalance) })
      : myBalance < 0
        ? t("settlement.summaryOwing", { amount: formatAmount(-myBalance) })
        : t("settlement.summarySettled");

  return {
    settlement,
    isAvailable: Boolean(settlement),
    isLoading,
    resetSettlement,
    hasFailed: Boolean(current && !current.settlement),
    reload,
    currency,
    members,
    memberName,
    formatAmount,
    mySummary,
    myMemberId,
    canRecord,
    canSettle,
    defaultSplit,
    newSplit,
    setNewSplit: (split: ExpenseSplit) =>
      setChosenSplit({ budgetId: sharedBudgetId, split }),
    newExpenseError: (amount: number) =>
      isLoading
        ? t("common.loading")
        : settlement
          ? splitError(newSplit, amount)
          : "",
    createExpense,
    hasPayments,
    payments,
    tripExpenseIds,
    changePayment,
    transfer,
    setTransfer,
    transferError,
    setTransferError,
    transferNotice,
    chooseSuggestion,
    recordPaid,
    saveTransfer,
    undoTransfer,
  };
}

export type Settlement = ReturnType<typeof useSettlement>;
