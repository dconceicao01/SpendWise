import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import { currentExpenseAmount } from "@/features/budget/expense-amount";
import type { ExpenseEntry, IncomeEntry } from "@/lib/spendwise-api";
import {
  ActionButton,
  CancelActionButton,
  Choice,
  EntryList,
  FieldError,
} from "./WorkspaceUi";
import { ExpensePayer } from "./ExpensePayer";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function MovementHistory({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { isLoadingMore } = workspace.feedback;
  const { tab } = workspace.navigation;
  const { categories } = workspace.data;
  const { adjustments, hasMoreMovements, loadMoreMovements } =
    workspace.movements;

  return (
    <>
      <Text style={styles.sectionTitle}>{t("movement.recent")}</Text>
      {tab === "income" ? (
        <IncomeHistory workspace={workspace} />
      ) : tab === "expense" ? (
        <ExpenseHistory workspace={workspace} />
      ) : (
        <EntryList
          empty={t(`movement.${tab}Empty`)}
          items={adjustments.map((item) => ({
            label: `${categories.find((category) => category.id === item.category_id)?.name ?? t("movement.adjustment")} · ${item.reason}`,
            date: item.occurred_on,
            amount: item.amount_delta,
          }))}
          format={formatAmount}
        />
      )}
      {hasMoreMovements[tab] ? (
        <Pressable
          accessibilityRole="button"
          disabled={isLoadingMore}
          onPress={() => void loadMoreMovements()}
          style={styles.loadMoreButton}
        >
          <Text style={styles.link}>
            {isLoadingMore ? t("common.loading") : t("common.loadMore")}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

function IncomeHistory({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { correctionEntryId, incomeCorrections, incomes } = workspace.movements;
  const { startIncomeCorrection } = workspace.incomeCorrection;

  return incomes.length ? (
    <View style={styles.list}>
      {incomes.map((income) => {
        const corrections = incomeCorrections.filter(
          (item) => item.income_entry_id === income.id,
        );
        return (
          <View key={income.id} style={styles.incomeRecord}>
            <View style={styles.entry}>
              <View style={styles.entryText}>
                <Text style={styles.entryTitle}>{t("movement.income")}</Text>
                <Text style={styles.muted}>{income.occurred_on}</Text>
                {income.description ? (
                  <Text style={styles.muted}>{income.description}</Text>
                ) : null}
              </View>
              <Text style={styles.entryAmount}>
                {formatAmount.format(income.amount)}
              </Text>
            </View>
            {corrections.map((correction) => (
              <View key={correction.id} style={styles.incomeCorrectionEntry}>
                <Text style={styles.muted}>
                  {t("movement.incomeCorrectionLabel")}:{" "}
                  {formatAmount.format(correction.amount_delta)}
                </Text>
                <Text style={styles.muted}>{correction.reason}</Text>
              </View>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => startIncomeCorrection(income.id)}
            >
              <Text style={styles.link}>{t("movement.correctIncome")}</Text>
            </Pressable>
            {correctionEntryId === income.id ? (
              <IncomeCorrectionForm workspace={workspace} income={income} />
            ) : null}
          </View>
        );
      })}
    </View>
  ) : (
    <Text style={styles.muted}>{t("movement.incomeEmpty")}</Text>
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

function ExpenseHistory({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { categories, selectedBudget } = workspace.data;
  const { expenses } = workspace.movements;
  const { editingExpenseId, editResult, startExpenseEdit } =
    workspace.expenseEdit;
  const canEdit = selectedBudget?.current_user_role !== "VIEWER";

  return expenses.length ? (
    <View style={styles.list}>
      {expenses.map((item) => {
        const amount = currentExpenseAmount(item);
        const result = editResult?.expenseId === item.id ? editResult : null;
        return (
          <View key={item.id} style={styles.incomeRecord}>
            <View style={styles.entry}>
              <View style={styles.entryText}>
                <Text style={styles.entryTitle}>
                  {categories.find(
                    (category) => category.id === item.category_id,
                  )?.name ?? t("movement.expense")}{" "}
                  · {item.label?.name ?? t("movement.unclassifiedLabel")}
                </Text>
                <Text style={styles.muted}>
                  {item.spent_on}
                  {item.description ? ` · ${item.description}` : ""}
                </Text>
                <Text style={styles.muted}>
                  {item.invoice_status === "REQUESTED" ? (
                    <>
                      {t("movement.invoiceRequestedValue")} ·{" "}
                      {t("movement.supplierNipc")}: {item.supplier_nipc}
                    </>
                  ) : (
                    t("movement.invoiceNotRequestedValue")
                  )}
                </Text>
                {amount !== item.amount ? (
                  <Text style={styles.muted}>
                    {t("movement.expenseCorrectedFrom", {
                      amount: formatAmount.format(item.amount),
                    })}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.entryAmount}>
                {formatAmount.format(amount ? -amount : 0)}
              </Text>
            </View>
            <ExpensePayer workspace={workspace} expense={item} />
            {result ? (
              <Text
                accessibilityLiveRegion="polite"
                accessibilityRole={result.isError ? "alert" : undefined}
                style={result.isError ? styles.error : styles.notice}
              >
                {result.message}
              </Text>
            ) : null}
            {editingExpenseId === item.id ? (
              <ExpenseEditForm workspace={workspace} expense={item} />
            ) : canEdit ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("movement.editExpenseLabel", {
                  name: item.description || item.label?.name,
                  date: item.spent_on,
                })}
                hitSlop={10}
                onPress={() => startExpenseEdit(item)}
                style={styles.editAction}
              >
                <Text style={styles.link}>{t("movement.editExpense")}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  ) : (
    <Text style={styles.muted}>{t("movement.expenseEmpty")}</Text>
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
