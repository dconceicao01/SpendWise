import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import { formatDay } from "@/features/budget/format-date";
import { ReceiptScanner } from "@/features/budget/ReceiptScanner";
import { VoiceExpense } from "@/features/budget/VoiceExpense";
import {
  ActionButton,
  Choice,
  FieldError,
  InlineLoadFailure,
} from "./WorkspaceUi";
import { ExpenseSplitFields } from "./ExpenseSplitFields";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { isValidDate, numberValue, today } from "./workspace-rules";

const detailFields = [
  "movementDate",
  "scheduleEndDate",
  "expenseSplit",
  "supplierNipc",
];

export function MovementEntryForm({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors, isSaving, movementNotice } =
    workspace.feedback;
  const { tab } = workspace.navigation;
  const { selectedBudget, selectedBudgetId } = workspace.data;
  const {
    amount,
    fillFromReceipt,
    fillFromSpeech,
    incomeDescription,
    incomeRecurring,
    isRecurring,
    setAmount,
    setIncomeDescription,
    setIncomeRecurring,
    submitMovement,
  } = workspace.movementForm;

  const canScanReceipts = selectedBudget?.currency_code === "EUR";

  const amountField = (
    <>
      <Text style={styles.label}>
        {tab === "income"
          ? t("movement.incomeAmount")
          : tab === "expense"
            ? t("movement.expenseAmount")
            : t("movement.amount")}
      </Text>
      <TextInput
        accessibilityLabel={t("movement.amount")}
        keyboardType="decimal-pad"
        onChangeText={(value) => {
          setAmount(value);
          clearFieldError("movementAmount");
        }}
        placeholder="0,00"
        style={[
          styles.input,
          fieldErrors.movementAmount && styles.inputInvalid,
        ]}
        value={amount}
      />
      <FieldError message={fieldErrors.movementAmount} />
    </>
  );

  return (
    <View style={styles.card}>
      {tab === "expense" ? (
        <View style={styles.quickEntry}>
          <View style={styles.rowWrap}>
            {canScanReceipts ? (
              <ReceiptScanner
                key={selectedBudgetId}
                disabled={isSaving}
                onReceipt={fillFromReceipt}
              />
            ) : null}
            <VoiceExpense
              key={`voice:${selectedBudgetId}`}
              disabled={isSaving}
              onSpoken={fillFromSpeech}
            />
          </View>
          <Text style={styles.muted}>
            {t(canScanReceipts ? "receipt.help" : "voice.help")}
          </Text>
        </View>
      ) : null}
      {tab === "expense" ? amountField : null}
      {tab === "income" ? (
        <>
          <View style={styles.rowWrap}>
            <Choice
              label={t("schedule.single")}
              selected={!incomeRecurring}
              onPress={() => setIncomeRecurring(false)}
            />
            <Choice
              label={t("schedule.recurring")}
              selected={incomeRecurring}
              onPress={() => setIncomeRecurring(true)}
            />
          </View>
          {incomeRecurring ? (
            <Text style={styles.muted}>
              {t("schedule.recurringDescription")}
            </Text>
          ) : null}
        </>
      ) : (
        <MovementCategoryFields workspace={workspace} />
      )}
      {tab !== "expense" ? amountField : null}
      {tab !== "expense" ? <DateField workspace={workspace} /> : null}
      {tab === "income" ? (
        <>
          <Text style={styles.label}>{t("movement.incomeDescription")}</Text>
          <TextInput
            accessibilityLabel={t("movement.incomeDescription")}
            maxLength={500}
            onChangeText={setIncomeDescription}
            placeholder={t("movement.incomeDescriptionPlaceholder")}
            style={styles.input}
            value={incomeDescription}
          />
        </>
      ) : null}
      {tab === "expense" ? (
        <ExpenseDetails workspace={workspace} />
      ) : isRecurring ? (
        <RecurringFields workspace={workspace} />
      ) : null}
      {tab === "adjustment" ? <AdjustmentFields workspace={workspace} /> : null}
      {movementNotice ? (
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole={movementNotice.isError ? "alert" : undefined}
          style={[
            styles.movementNotice,
            movementNotice.isError && styles.movementNoticeError,
          ]}
        >
          {movementNotice.message}
        </Text>
      ) : null}
      <ActionButton
        disabled={isSaving}
        label={
          isSaving
            ? t("common.saving")
            : isRecurring
              ? t(
                  tab === "income"
                    ? "schedule.create"
                    : "schedule.expense.create",
                )
              : t("common.save")
        }
        onPress={submitMovement}
      />
    </View>
  );
}

function MovementCategoryFields({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors, isSaving } = workspace.feedback;
  const { tab } = workspace.navigation;
  const { activeCategories, expenseLabelsByCategory } = workspace.data;
  const {
    addExpenseLabel,
    isAddingExpenseLabel,
    movementCategoryId,
    movementLabelId,
    newExpenseLabelName,
    setIsAddingExpenseLabel,
    setMovementCategoryId,
    setMovementLabelId,
    setNewExpenseLabelName,
  } = workspace.movementForm;

  return (
    <>
      <Text style={styles.label}>{t("movement.category")}</Text>
      <View style={styles.rowWrap}>
        {activeCategories.map((category) => (
          <Choice
            key={category.id}
            label={category.name}
            selected={movementCategoryId === category.id}
            onPress={() => {
              setMovementCategoryId(category.id);
              setMovementLabelId("");
              clearFieldError("movementCategory");
            }}
          />
        ))}
      </View>
      <FieldError message={fieldErrors.movementCategory} />
      {tab === "expense" ? (
        <>
          <Text style={styles.label}>{t("movement.label")}</Text>
          <View style={styles.rowWrap}>
            {(expenseLabelsByCategory[movementCategoryId] ?? []).map(
              (label) => (
                <Choice
                  key={label.id}
                  label={label.name}
                  selected={movementLabelId === label.id}
                  onPress={() => {
                    setMovementLabelId(label.id);
                    clearFieldError("movementLabel");
                  }}
                />
              ),
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => setIsAddingExpenseLabel((current) => !current)}
            >
              <Text style={styles.link}>{t("movement.addLabel")}</Text>
            </Pressable>
          </View>
          <FieldError message={fieldErrors.movementLabel} />
          {isAddingExpenseLabel ? (
            <View>
              <TextInput
                accessibilityLabel={t("movement.newLabel")}
                maxLength={80}
                onChangeText={(value) => {
                  setNewExpenseLabelName(value);
                  clearFieldError("newExpenseLabel");
                }}
                placeholder={t("movement.newLabelPlaceholder")}
                style={[
                  styles.input,
                  fieldErrors.newExpenseLabel && styles.inputInvalid,
                ]}
                value={newExpenseLabelName}
              />
              <FieldError message={fieldErrors.newExpenseLabel} />
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => void addExpenseLabel()}
              >
                <Text style={styles.link}>{t("movement.saveLabel")}</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** Only in shared budgets: who paid the expense and who shares it. */
function NewExpenseSplit({
  workspace,
  isRecurring,
}: {
  workspace: BudgetWorkspaceState;
  isRecurring: boolean;
}) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors } = workspace.feedback;
  const { amount } = workspace.movementForm;
  const { hasFailed, isAvailable, newSplit, reload, setNewSplit } =
    workspace.settlement;

  if (isRecurring) {
    return isAvailable ? (
      <Text style={styles.muted}>{t("settlement.recurringFromPot")}</Text>
    ) : null;
  }
  if (hasFailed) {
    return (
      <InlineLoadFailure
        message={t("settlement.payerLoadError")}
        retryLabel={t("common.retry")}
        onRetry={() => {
          // Keeps the fields open once there is nothing left to retry.
          workspace.movementForm.setShowExpenseDetails(true);
          void reload();
        }}
      />
    );
  }
  if (!isAvailable) return null;
  return (
    <ExpenseSplitFields
      amount={numberValue(amount, workspace.settlement.currency)}
      error={fieldErrors.expenseSplit}
      split={newSplit}
      workspace={workspace}
      onChange={(split) => {
        setNewSplit(split);
        clearFieldError("expenseSplit");
      }}
    />
  );
}

function RecurringFields({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors } = workspace.feedback;
  const {
    scheduleEndDate,
    scheduleFrequency,
    setScheduleEndDate,
    setScheduleFrequency,
    setShortMonthBehavior,
    shortMonthBehavior,
  } = workspace.movementForm;

  return (
    <>
      <Text style={styles.label}>{t("schedule.frequency")}</Text>
      <View style={styles.rowWrap}>
        {(["WEEKLY", "FORTNIGHTLY", "MONTHLY"] as const).map((frequency) => (
          <Choice
            key={frequency}
            label={t(`schedule.frequencies.${frequency}`)}
            selected={scheduleFrequency === frequency}
            onPress={() => setScheduleFrequency(frequency)}
          />
        ))}
      </View>
      {scheduleFrequency === "MONTHLY" ? (
        <>
          <Text style={styles.label}>{t("schedule.shortMonths")}</Text>
          <Text style={styles.muted}>
            {t("schedule.shortMonthDescription")}
          </Text>
          <View style={styles.rowWrap}>
            {(["LAST_DAY", "SKIP"] as const).map((behavior) => (
              <Choice
                key={behavior}
                label={t(`schedule.shortMonthBehaviors.${behavior}`)}
                selected={shortMonthBehavior === behavior}
                onPress={() => setShortMonthBehavior(behavior)}
              />
            ))}
          </View>
        </>
      ) : null}
      <Text style={styles.label}>{t("schedule.endDateOptional")}</Text>
      {scheduleEndDate ? (
        <DateInput
          accessibilityLabel={t("schedule.endDateOptional")}
          onChangeText={(value) => {
            setScheduleEndDate(value);
            clearFieldError("scheduleEndDate");
          }}
          style={[
            styles.input,
            fieldErrors.scheduleEndDate && styles.inputInvalid,
          ]}
          value={scheduleEndDate}
        />
      ) : (
        <Choice
          label={t("schedule.selectEndDate")}
          selected={false}
          onPress={() => setScheduleEndDate(today())}
        />
      )}
      <Choice
        label={t("schedule.noEndDate")}
        selected={!scheduleEndDate}
        onPress={() => setScheduleEndDate("")}
      />
      <FieldError message={fieldErrors.scheduleEndDate} />
    </>
  );
}

function DateField({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors } = workspace.feedback;
  const { changeMovementDate, isRecurring, movementDate } =
    workspace.movementForm;

  return (
    <>
      <Text style={styles.label}>
        {isRecurring ? t("schedule.startDate") : t("movement.date")}
      </Text>
      <DateInput
        accessibilityLabel={
          isRecurring ? t("schedule.startDate") : t("movement.date")
        }
        onChangeText={(value) => {
          changeMovementDate(value);
          clearFieldError("movementDate");
          clearFieldError("scheduleEndDate");
        }}
        style={[styles.input, fieldErrors.movementDate && styles.inputInvalid]}
        value={movementDate}
      />
      <FieldError message={fieldErrors.movementDate} />
    </>
  );
}

/** What will be saved with the expense, for when the fields are closed. */
function useExpenseSummary(workspace: BudgetWorkspaceState) {
  const { t, i18n } = useTranslation();
  const { description, invoiceStatus, isRecurring, movementDate } =
    workspace.movementForm;
  const { isAvailable, memberName, myMemberId, newSplit } =
    workspace.settlement;
  const now = today();
  const lowerFirst = (text: string) =>
    text.charAt(0).toLocaleLowerCase(i18n.language) + text.slice(1);

  const parts = [
    movementDate === now
      ? t("movement.today")
      : isValidDate(movementDate)
        ? formatDay(movementDate, i18n.language, now)
        : movementDate,
  ];
  if (isRecurring) parts.push(lowerFirst(t("schedule.recurring")));
  else {
    if (isAvailable && newSplit.payerId)
      parts.push(
        lowerFirst(
          newSplit.payerId === myMemberId
            ? t("settlement.paidByYou")
            : t("settlement.paidByValue", {
                name: memberName(newSplit.payerId),
              }),
        ),
        t("settlement.splitShort", { count: newSplit.participantIds.length }),
      );
    else if (isAvailable) parts.push(lowerFirst(t("settlement.paidFromPot")));
    if (invoiceStatus === "REQUESTED")
      parts.push(lowerFirst(t("movement.invoiceRequestedValue")));
  }
  if (description.trim()) parts.push(description.trim());
  return parts.join(" · ");
}

/** The choices that are usually right, closed until somebody changes them. */
function ExpenseDetails({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { fieldErrors } = workspace.feedback;
  const {
    canRepeatExpenses,
    isRecurring,
    setExpenseRecurring,
    setShowExpenseDetails,
    showExpenseDetails,
  } = workspace.movementForm;
  const summary = useExpenseSummary(workspace);
  // A problem with one of these fields has to be visible.
  const isOpen =
    showExpenseDetails ||
    workspace.settlement.hasFailed ||
    detailFields.some((field) => Boolean(fieldErrors[field]));

  return (
    <>
      <Pressable
        accessibilityRole="button"
        aria-expanded={isOpen}
        onPress={() => setShowExpenseDetails(!isOpen)}
        style={styles.expenseDetails}
      >
        <View style={styles.entryText}>
          <Text style={styles.entryTitle}>{t("movement.moreDetails")}</Text>
          <Text style={styles.muted}>{summary}</Text>
        </View>
        <Text style={styles.link}>
          {t(isOpen ? "movement.closeDetails" : "movement.changeDetails")}
        </Text>
      </Pressable>
      {isOpen ? (
        <>
          <DateField workspace={workspace} />
          {canRepeatExpenses ? (
            <>
              <View style={styles.rowWrap}>
                <Choice
                  label={t("schedule.single")}
                  selected={!isRecurring}
                  onPress={() => setExpenseRecurring(false)}
                />
                <Choice
                  label={t("schedule.recurring")}
                  selected={isRecurring}
                  onPress={() => setExpenseRecurring(true)}
                />
              </View>
              {isRecurring ? (
                <Text style={styles.muted}>
                  {t("schedule.expense.recurringDescription")}
                </Text>
              ) : null}
            </>
          ) : null}
          {isRecurring ? <RecurringFields workspace={workspace} /> : null}
          <NewExpenseSplit workspace={workspace} isRecurring={isRecurring} />
          <DescriptionField workspace={workspace} />
          {/* Generated expenses never ask for an invoice. */}
          {isRecurring ? null : <InvoiceFields workspace={workspace} />}
        </>
      ) : null}
    </>
  );
}

function DescriptionField({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { description, setDescription } = workspace.movementForm;

  return (
    <>
      <Text style={styles.label}>{t("movement.description")}</Text>
      <TextInput
        accessibilityLabel={t("movement.description")}
        maxLength={500}
        onChangeText={setDescription}
        placeholder={t("movement.descriptionPlaceholder")}
        style={styles.input}
        value={description}
      />
    </>
  );
}

function InvoiceFields({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors } = workspace.feedback;
  const { invoiceStatus, setInvoiceStatus, setSupplierNipc, supplierNipc } =
    workspace.movementForm;

  return (
    <>
      <Text style={styles.label}>{t("movement.invoiceStatus")}</Text>
      <View style={styles.rowWrap}>
        <Choice
          label={t("movement.invoiceNotRequested")}
          selected={invoiceStatus === "NOT_REQUESTED"}
          onPress={() => {
            setInvoiceStatus("NOT_REQUESTED");
            setSupplierNipc("");
            clearFieldError("supplierNipc");
          }}
        />
        <Choice
          label={t("movement.invoiceRequested")}
          selected={invoiceStatus === "REQUESTED"}
          onPress={() => setInvoiceStatus("REQUESTED")}
        />
      </View>
      {invoiceStatus === "REQUESTED" ? (
        <>
          <Text style={styles.label}>{t("movement.supplierNipc")}</Text>
          <TextInput
            accessibilityLabel={t("movement.supplierNipc")}
            keyboardType="number-pad"
            maxLength={9}
            onChangeText={(value) => {
              setSupplierNipc(value.replace(/[^0-9]/g, "").slice(0, 9));
              clearFieldError("supplierNipc");
            }}
            placeholder={t("movement.supplierNipcPlaceholder")}
            style={[
              styles.input,
              fieldErrors.supplierNipc && styles.inputInvalid,
            ]}
            value={supplierNipc}
          />
          <FieldError message={fieldErrors.supplierNipc} />
        </>
      ) : null}
    </>
  );
}

function AdjustmentFields({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors } = workspace.feedback;
  const { adjustmentSign, reason, setAdjustmentSign, setReason } =
    workspace.movementForm;

  return (
    <>
      <Text style={styles.label}>{t("movement.adjustmentSign")}</Text>
      <View style={styles.rowWrap}>
        <Choice
          label={t("movement.positiveAdjustment")}
          selected={adjustmentSign === 1}
          onPress={() => setAdjustmentSign(1)}
        />
        <Choice
          label={t("movement.negativeAdjustment")}
          selected={adjustmentSign === -1}
          onPress={() => setAdjustmentSign(-1)}
        />
      </View>
      <Text style={styles.label}>{t("movement.reason")}</Text>
      <TextInput
        accessibilityLabel={t("movement.reason")}
        maxLength={500}
        onChangeText={(value) => {
          setReason(value);
          clearFieldError("movementReason");
        }}
        placeholder={t("movement.reasonPlaceholder")}
        style={[
          styles.input,
          fieldErrors.movementReason && styles.inputInvalid,
        ]}
        value={reason}
      />
      <FieldError message={fieldErrors.movementReason} />
    </>
  );
}
