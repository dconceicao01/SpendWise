import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import { currentExpenseAmount } from "@/features/budget/expense-amount";
import {
  listMovements,
  type MovementFilter,
} from "@/features/budget/movement-list";
import type { ExpenseEntry, IncomeEntry } from "@/lib/spendwise-api";
import {
  ActionButton,
  CancelActionButton,
  Choice,
  EntryList,
  FieldError,
} from "./WorkspaceUi";
import { ExpensePayer } from "./ExpensePayer";
import { MovementSummary } from "./MovementSummary";
import { styles } from "./styles";
import type { MovementTab } from "./types";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

const filters = {
  all: { label: "movement.all", empty: "movement.empty" },
  expense: { label: "movement.expense", empty: "movement.expenseEmpty" },
  income: { label: "movement.income", empty: "movement.incomeEmpty" },
} as const satisfies Record<MovementFilter, { label: string; empty: string }>;

/** The incomes and expenses of a period. Pressing one shows its details. */
export function MovementHistory({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState("");
  const { movementFilter, setMovementFilter } = workspace.navigation;
  const { expenses, hasMoreMovements, incomes, periodStatisticsReady } =
    workspace.movements;
  const kinds: MovementTab[] =
    movementFilter === "all" ? ["expense", "income"] : [movementFilter];
  const movements = listMovements(
    incomes,
    expenses,
    hasMoreMovements,
    movementFilter,
  );

  return (
    <>
      <View style={styles.rowWrap}>
        {(Object.keys(filters) as MovementFilter[]).map((filter) => (
          <Choice
            key={filter}
            label={t(filters[filter].label)}
            selected={movementFilter === filter}
            onPress={() => setMovementFilter(filter)}
          />
        ))}
      </View>
      {movements.length ? (
        <View style={styles.menuList}>
          {movements.map((movement, index) => {
            const isOpen = openId === movement.id;
            return (
              <View
                key={movement.id}
                style={[
                  styles.movement,
                  index === movements.length - 1 && styles.movementLast,
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  aria-expanded={isOpen}
                  onPress={() => setOpenId(isOpen ? "" : movement.id)}
                >
                  <MovementSummary movement={movement} workspace={workspace} />
                </Pressable>
                {!isOpen ? null : movement.kind === "income" ? (
                  <IncomeDetails
                    workspace={workspace}
                    income={movement.entry}
                  />
                ) : (
                  <ExpenseDetails
                    workspace={workspace}
                    expense={movement.entry}
                  />
                )}
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.muted}>
          {t(
            periodStatisticsReady
              ? filters[movementFilter].empty
              : "common.loading",
          )}
        </Text>
      )}
      <LoadMore kinds={kinds} workspace={workspace} />
    </>
  );
}

/** The balance corrections already made in the period. */
export function AdjustmentHistory({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { categories } = workspace.data;
  return (
    <>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {t("movement.adjustmentHistory")}
      </Text>
      <EntryList
        empty={t("movement.adjustmentEmpty")}
        items={workspace.movements.adjustments.map((item) => ({
          label: `${categories.find((category) => category.id === item.category_id)?.name ?? t("movement.adjustment")} · ${item.reason}`,
          date: item.occurred_on,
          amount: item.amount_delta,
        }))}
        format={workspace.format.formatAmount}
      />
      <LoadMore kinds={["adjustment"]} workspace={workspace} />
    </>
  );
}

function LoadMore({
  kinds,
  workspace,
}: {
  kinds: MovementTab[];
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { isLoadingMore } = workspace.feedback;
  const { hasMoreMovements, loadMoreMovements } = workspace.movements;
  if (!kinds.some((kind) => hasMoreMovements[kind])) return null;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isLoadingMore}
      onPress={() => void loadMoreMovements(kinds)}
      style={styles.loadMoreButton}
    >
      <Text style={styles.link}>
        {isLoadingMore ? t("common.loading") : t("common.loadMore")}
      </Text>
    </Pressable>
  );
}

function IncomeDetails({
  workspace,
  income,
}: {
  workspace: BudgetWorkspaceState;
  income: IncomeEntry;
}) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { correctionEntryId, incomeCorrections } = workspace.movements;
  const { startIncomeCorrection } = workspace.incomeCorrection;
  const canEdit = workspace.data.selectedBudget?.current_user_role !== "VIEWER";
  const corrections = incomeCorrections.filter(
    (item) => item.income_entry_id === income.id,
  );

  return (
    <View style={styles.movementDetails}>
      {corrections.length ? (
        <Text style={styles.muted}>
          {t("movement.incomeCorrectedFrom", {
            amount: formatAmount.format(income.amount),
          })}
        </Text>
      ) : null}
      {corrections.map((correction) => (
        <View key={correction.id} style={styles.incomeCorrectionEntry}>
          <Text style={styles.muted}>
            {t("movement.incomeCorrectionLabel")}:{" "}
            {formatAmount.format(correction.amount_delta)}
          </Text>
          <Text style={styles.muted}>{correction.reason}</Text>
        </View>
      ))}
      {correctionEntryId === income.id ? (
        <IncomeCorrectionForm workspace={workspace} income={income} />
      ) : canEdit ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => startIncomeCorrection(income.id)}
          style={styles.editAction}
        >
          <Text style={styles.link}>{t("movement.correctIncome")}</Text>
        </Pressable>
      ) : corrections.length ? null : (
        <Text style={styles.muted}>{t("movement.noDetails")}</Text>
      )}
    </View>
  );
}

function IncomeCorrectionForm({
  workspace,
  income,
}: {
  workspace: BudgetWorkspaceState;
  income: IncomeEntry;
}) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors, isSaving } = workspace.feedback;
  const { setCorrectionEntryId } = workspace.movements;
  const {
    correctionAmount,
    correctionDate,
    correctionReason,
    correctionSign,
    setCorrectionAmount,
    setCorrectionDate,
    setCorrectionReason,
    setCorrectionSign,
    submitIncomeCorrection,
  } = workspace.incomeCorrection;

  return (
    <View style={styles.correctionForm}>
      <CancelActionButton
        label={t("common.cancel")}
        onPress={() => setCorrectionEntryId(null)}
      />
      <View style={styles.rowWrap}>
        <Choice
          label={t("movement.addToIncome")}
          selected={correctionSign === 1}
          onPress={() => setCorrectionSign(1)}
        />
        <Choice
          label={t("movement.removeFromIncome")}
          selected={correctionSign === -1}
          onPress={() => setCorrectionSign(-1)}
        />
      </View>
      <Text style={styles.label}>{t("movement.correctionAmount")}</Text>
      <TextInput
        accessibilityLabel={t("movement.correctionAmount")}
        keyboardType="decimal-pad"
        onChangeText={(value) => {
          setCorrectionAmount(value);
          clearFieldError("incomeCorrectionAmount");
        }}
        placeholder="0,00"
        style={[
          styles.input,
          fieldErrors.incomeCorrectionAmount && styles.inputInvalid,
        ]}
        value={correctionAmount}
      />
      <FieldError message={fieldErrors.incomeCorrectionAmount} />
      <Text style={styles.label}>{t("movement.correctionDate")}</Text>
      <Text style={styles.muted}>
        {t("movement.correctionDateDescription")}
      </Text>
      <DateInput
        accessibilityLabel={t("movement.correctionDate")}
        onChangeText={(value) => {
          setCorrectionDate(value);
          clearFieldError("incomeCorrectionDate");
        }}
        style={[
          styles.input,
          fieldErrors.incomeCorrectionDate && styles.inputInvalid,
        ]}
        value={correctionDate}
      />
      <FieldError message={fieldErrors.incomeCorrectionDate} />
      <Text style={styles.label}>{t("movement.correctionDescription")}</Text>
      <Text style={styles.muted}>
        {t("movement.correctionDescriptionHelp")}
      </Text>
      <TextInput
        accessibilityLabel={t("movement.correctionDescription")}
        maxLength={500}
        onChangeText={(value) => {
          setCorrectionReason(value);
          clearFieldError("incomeCorrectionReason");
        }}
        placeholder={t("movement.correctionDescriptionPlaceholder")}
        style={[
          styles.input,
          fieldErrors.incomeCorrectionReason && styles.inputInvalid,
        ]}
        value={correctionReason}
      />
      <FieldError message={fieldErrors.incomeCorrectionReason} />
      <ActionButton
        disabled={isSaving}
        label={
          isSaving ? t("common.saving") : t("movement.saveIncomeCorrection")
        }
        onPress={() => void submitIncomeCorrection(income)}
      />
    </View>
  );
}

function ExpenseDetails({
  workspace,
  expense,
}: {
  workspace: BudgetWorkspaceState;
  expense: ExpenseEntry;
}) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { editingExpenseId, editResult, startExpenseEdit } =
    workspace.expenseEdit;
  const canEdit = workspace.data.selectedBudget?.current_user_role !== "VIEWER";
  const result = editResult?.expenseId === expense.id ? editResult : null;

  return (
    <View style={styles.movementDetails}>
      <Text style={styles.muted}>
        {expense.invoice_status === "REQUESTED"
          ? `${t("movement.invoiceRequestedValue")} · ${t("movement.supplierNipc")}: ${expense.supplier_nipc}`
          : t("movement.invoiceNotRequestedValue")}
      </Text>
      {currentExpenseAmount(expense) !== expense.amount ? (
        <Text style={styles.muted}>
          {t("movement.expenseCorrectedFrom", {
            amount: formatAmount.format(expense.amount),
          })}
        </Text>
      ) : null}
      <ExpensePayer workspace={workspace} expense={expense} />
      {result ? (
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole={result.isError ? "alert" : undefined}
          style={result.isError ? styles.error : styles.notice}
        >
          {result.message}
        </Text>
      ) : null}
      {editingExpenseId === expense.id ? (
        <ExpenseEditForm workspace={workspace} expense={expense} />
      ) : canEdit ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("movement.editExpenseLabel", {
            name: expense.description || expense.label?.name,
            date: expense.spent_on,
          })}
          hitSlop={10}
          onPress={() => startExpenseEdit(expense)}
          style={styles.editAction}
        >
          <Text style={styles.link}>{t("movement.editExpense")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function ExpenseEditForm({
  workspace,
  expense,
}: {
  workspace: BudgetWorkspaceState;
  expense: ExpenseEntry;
}) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors, isSaving } = workspace.feedback;
  const { expenseLabelsByCategory } = workspace.data;
  const {
    cancelExpenseEdit,
    editedAmount,
    editedLabelId,
    setEditedAmount,
    setEditedLabelId,
    submitExpenseEdit,
  } = workspace.expenseEdit;

  return (
    <View style={styles.correctionForm}>
      <Text style={styles.label}>{t("movement.editedAmount")}</Text>
      <TextInput
        accessibilityLabel={t("movement.editedAmount")}
        keyboardType="decimal-pad"
        onChangeText={(value) => {
          setEditedAmount(value);
          clearFieldError("editedExpenseAmount");
        }}
        placeholder="0,00"
        style={[
          styles.input,
          fieldErrors.editedExpenseAmount && styles.inputInvalid,
        ]}
        value={editedAmount}
      />
      <FieldError message={fieldErrors.editedExpenseAmount} />
      <Text style={styles.muted}>{t("movement.editedAmountHelp")}</Text>
      <Text style={styles.label}>{t("movement.label")}</Text>
      <View style={styles.rowWrap}>
        {(expenseLabelsByCategory[expense.category_id] ?? []).map((label) => (
          <Choice
            key={label.id}
            label={label.name}
            selected={editedLabelId === label.id}
            onPress={() => setEditedLabelId(label.id)}
          />
        ))}
      </View>
      <Text style={styles.muted}>{t("movement.editExpenseLimits")}</Text>
      <ActionButton
        disabled={isSaving}
        label={isSaving ? t("common.saving") : t("movement.saveExpenseEdit")}
        onPress={() => void submitExpenseEdit(expense)}
      />
      <CancelActionButton
        label={t("common.cancel")}
        onPress={cancelExpenseEdit}
      />
    </View>
  );
}
