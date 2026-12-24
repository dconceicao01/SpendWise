import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ExpenseEntry } from "@/lib/spendwise-api";
import { currentExpenseAmount } from "../expense-amount";
import { fromPayment, type ExpenseSplit } from "../expense-split";
import { ExpenseSplitFields } from "./ExpenseSplitFields";
import { ActionButton, CancelActionButton } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

/** Shows who paid a recorded expense, and lets its author or the owner change it. */
export function ExpensePayer({
  workspace,
  expense,
}: {
  workspace: BudgetWorkspaceState;
  expense: ExpenseEntry;
}) {
  const { t } = useTranslation();
  const { isSaving } = workspace.feedback;
  const {
    canRecord,
    changePayment,
    currency,
    defaultSplit,
    hasPayments,
    isAvailable,
    memberName,
    myMemberId,
    payments,
    tripExpenseIds,
  } = workspace.settlement;
  const [split, setSplit] = useState<ExpenseSplit | null>(null);
  const [error, setError] = useState("");

  if (!isAvailable || !hasPayments) return null;
  if (tripExpenseIds.includes(expense.id)) {
    return <Text style={styles.muted}>{t("settlement.paidInTrip")}</Text>;
  }
  const payment = payments.find((item) => item.expense_id === expense.id);
  const payer = !payment
    ? ""
    : payment.paid_by_member_id === myMemberId
      ? t("settlement.paidByYou")
      : t("settlement.paidByValue", {
          name: memberName(payment.paid_by_member_id),
        });
  const amount = currentExpenseAmount(expense);
  const canChange =
    canRecord &&
    amount > 0 &&
    (workspace.data.selectedBudget?.current_user_role === "OWNER" ||
      expense.recorded_by_member_id === myMemberId);

  async function save(next: ExpenseSplit) {
    const failure = await changePayment(expense, next);
    setError(failure);
    if (!failure) setSplit(null);
  }

  return (
    <>
      <Text style={styles.muted}>
        {payment
          ? `${payer} · ${t("settlement.splitCount", { count: payment.shares.length })}`
          : t("settlement.paidFromPot")}
      </Text>
      {canChange && !split ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setError("");
            setSplit(
              payment
                ? fromPayment(payment, currency)
                : { ...defaultSplit, payerId: "" },
            );
          }}
        >
          <Text style={styles.link}>{t("settlement.change")}</Text>
        </Pressable>
      ) : null}
      {split ? (
        <View style={styles.correctionForm}>
          <CancelActionButton
            label={t("common.cancel")}
            onPress={() => setSplit(null)}
          />
          <ExpenseSplitFields
            amount={amount}
            error={error}
            split={split}
            workspace={workspace}
            onChange={(next) => {
              setSplit(next);
              setError("");
            }}
          />
          <ActionButton
            disabled={isSaving}
            label={isSaving ? t("common.saving") : t("settlement.savePayer")}
            onPress={() => void save(split)}
          />
        </View>
      ) : null}
    </>
  );
}
