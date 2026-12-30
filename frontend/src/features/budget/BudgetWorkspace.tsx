import { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAndroidBack } from "@/lib/use-android-back";
import { AccountSettings } from "@/features/profile/AccountSettings";
import { ToConfirm } from "@/features/bank/ToConfirm";
import { useBankRequest } from "@/features/bank/useBankRequest";
import { DebtsWorkspace } from "@/features/debts/DebtsWorkspace";
import { useWidget } from "@/features/widget/useWidget";
import { ExpenseDestination } from "@/features/modes/ExpenseDestination";
import { BudgetFormView } from "./workspace/BudgetFormView";
import { BudgetListView, EmptyBudgets } from "./workspace/BudgetListView";
import { DashboardView, OwedCards } from "./workspace/DashboardView";
import { InvoicesView } from "./workspace/InvoicesView";
import { MovementEntryForm } from "./workspace/MovementEntryForm";
import { MembersView } from "./workspace/MembersView";
import { MoreView } from "./workspace/MoreView";
import {
  AdjustmentHistory,
  MovementHistory,
} from "./workspace/MovementHistory";
import { PeriodSection } from "./workspace/PeriodSection";
import {
  ExpenseSchedules,
  IncomeSchedules,
} from "./workspace/RecurringSchedules";
import { SavingsGoalDetail } from "./workspace/SavingsGoalDetail";
import { SavingsGoalsView } from "./workspace/SavingsGoalsView";
import { SettlementView } from "./workspace/SettlementView";
import { StatisticsView } from "./workspace/StatisticsView";
import { styles } from "./workspace/styles";
import {
  useBudgetWorkspace,
  type BudgetWorkspaceState,
} from "./workspace/useBudgetWorkspace";
import { useWorkspaceLayout } from "./workspace/useWorkspaceLayout";
import { ViewTitle, WorkspaceHeader } from "./workspace/WorkspaceHeader";
import { WorkspaceNavigation } from "./workspace/WorkspaceNavigation";
import { ActionButton, Choice } from "./workspace/WorkspaceUi";

type Props = {
  accessToken: string;
  initialBudgetId?: string;
  onOpenTrips: (selectedBudgetId: string) => void;
  onSignOut: () => void;
  userEmail?: string;
};

export function BudgetWorkspace({
  accessToken,
  initialBudgetId,
  onOpenTrips,
  onSignOut,
  userEmail,
}: Props) {
  const { t } = useTranslation();
  const { hasBottomMenu, isCompact, isNative } = useWorkspaceLayout();
  const workspace = useBudgetWorkspace(accessToken, initialBudgetId);
  const { notice, isError } = workspace.feedback;
  const {
    debtPersonId,
    registerCloseForm,
    setDebtPersonId,
    setShowAccountSettings,
    showAccountSettings,
    workspaceView,
  } = workspace.navigation;
  const {
    budgets,
    selectedBudget,
    isLoading,
    budgetLoadFailed,
    retryBudgetLoad,
  } = workspace.data;
  const { isCreatingBudget, editingBudgetId } = workspace.budgetForm;
  const { goBack, openDestination } = workspace.actions;
  const isBudgetFormOpen = isCreatingBudget || Boolean(editingBudgetId);
  useAndroidBack(goBack);
  useWidget(workspace);
  useBankRequest(workspace);
  const [isBankDetailOpen, setIsBankDetailOpen] = useState(false);

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#285c3c" />
        <Text style={styles.muted}>{t("common.loading")}</Text>
      </View>
    );
  }

  const navigation = (
    <WorkspaceNavigation
      canAdd={
        !budgetLoadFailed &&
        Boolean(selectedBudget) &&
        selectedBudget?.current_user_role !== "VIEWER"
      }
      current={showAccountSettings ? "profile" : workspaceView}
      onSelect={openDestination}
    />
  );

  if (showAccountSettings) {
    const settings = (
      <AccountSettings
        accessToken={accessToken}
        onBack={() => setShowAccountSettings(false)}
        onSignOut={onSignOut}
        showBack={!hasBottomMenu}
      />
    );
    return (
      <View style={styles.mobileWorkspaceShell}>
        {hasBottomMenu ? (
          <>
            {settings}
            {navigation}
          </>
        ) : (
          // Scrolls the whole window, like the other pages on wide screens.
          <ScrollView
            contentContainerStyle={styles.page}
            keyboardShouldPersistTaps="handled"
          >
            {navigation}
            {settings}
          </ScrollView>
        )}
      </View>
    );
  }

  const screen = `${workspaceView}-${debtPersonId}-${workspace.savings.selectedSavingsGoalId}`;
  return (
    <View style={styles.mobileWorkspaceShell}>
      <ScrollView
        key={screen}
        contentContainerStyle={[
          styles.page,
          isCompact && styles.pageCompact,
          hasBottomMenu && styles.pageNative,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={!isNative}
      >
        <WorkspaceHeader
          workspace={workspace}
          onOpenTrips={onOpenTrips}
          onSignOut={onSignOut}
          userEmail={userEmail}
        />
        {!hasBottomMenu && !isBudgetFormOpen ? navigation : null}
        {!isBudgetFormOpen && !isBankDetailOpen ? (
          <ViewTitle workspace={workspace} />
        ) : null}
        {notice && !budgetLoadFailed ? (
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole={isError ? "alert" : undefined}
            style={isError ? styles.error : styles.notice}
          >
            {notice}
          </Text>
        ) : null}

        {workspaceView === "dashboard" &&
        (!budgets.length || budgetLoadFailed) &&
        !isBudgetFormOpen ? (
          // Debts can be used without a budget.
          <OwedCards workspace={workspace} />
        ) : null}
        {isBudgetFormOpen ? (
          <BudgetFormView workspace={workspace} />
        ) : workspaceView === "more" ? (
          <MoreView workspace={workspace} />
        ) : workspaceView === "bank" ? (
          // The list can have transactions of every budget.
          <ToConfirm
            accessToken={accessToken}
            onOpenDetails={setIsBankDetailOpen}
            registerCloseForm={registerCloseForm}
          />
        ) : workspaceView === "debts" ? (
          // Debts do not belong to a budget, so they need none.
          <DebtsWorkspace
            accessToken={accessToken}
            personId={debtPersonId}
            onOpenPerson={setDebtPersonId}
            registerCloseForm={registerCloseForm}
          />
        ) : budgetLoadFailed ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{t("budget.apiErrorTitle")}</Text>
            <Text style={styles.emptyDescription}>{notice}</Text>
            <ActionButton
              disabled={isLoading}
              label={t("common.retry")}
              onPress={() => void retryBudgetLoad()}
            />
          </View>
        ) : workspaceView === "budgets" ? (
          <BudgetListView workspace={workspace} />
        ) : budgets.length > 0 ? (
          <SelectedBudgetView workspace={workspace} />
        ) : (
          <EmptyBudgets workspace={workspace} />
        )}
      </ScrollView>
      {hasBottomMenu && !isBudgetFormOpen ? navigation : null}
    </View>
  );
}

function SelectedBudgetView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { workspaceView } = workspace.navigation;

  // Neither belongs to a period: balances add up over every one of them.
  if (workspaceView === "settlement")
    return (
      <>
        <ViewDescription text="settlement.description" />
        <SettlementView workspace={workspace} />
      </>
    );
  if (workspaceView === "members") return <MembersView workspace={workspace} />;
  return (
    <>
      <PeriodSection workspace={workspace} />
      <PeriodView workspace={workspace} />
    </>
  );
}

function PeriodView({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { workspaceView, tab, setTab } = workspace.navigation;
  const { activeCategories, selectedBudget, selectedPeriodId } = workspace.data;
  const { selectedSavingsGoal } = workspace.savings;

  if (workspaceView === "invoices")
    return (
      <>
        <ViewDescription text="movement.invoiceListDescription" />
        <InvoicesView workspace={workspace} />
      </>
    );
  if (workspaceView === "savings")
    return selectedSavingsGoal ? (
      <SavingsGoalDetail workspace={workspace} goal={selectedSavingsGoal} />
    ) : (
      <SavingsGoalsView workspace={workspace} />
    );
  if (workspaceView === "recurring")
    return (
      <>
        <ViewDescription text="more.recurringHelp" />
        <ExpenseSchedules workspace={workspace} />
        <IncomeSchedules workspace={workspace} />
      </>
    );
  if (!activeCategories.length)
    return <Text style={styles.muted}>{t("budget.noAllocation")}</Text>;
  if (!selectedPeriodId) return null;

  if (workspaceView === "movement")
    return <MovementHistory workspace={workspace} />;
  if (workspaceView === "statistics")
    return <StatisticsView workspace={workspace} />;
  if (workspaceView === "adjustments")
    return (
      <>
        <ViewDescription text="more.adjustmentsHint" />
        {selectedBudget?.current_user_role !== "VIEWER" ? (
          <MovementEntryForm workspace={workspace} />
        ) : null}
        <AdjustmentHistory workspace={workspace} />
      </>
    );
  if (workspaceView === "add")
    return (
      <>
        {selectedBudget ? (
          <ExpenseDestination mode="budget" name={selectedBudget.name} />
        ) : null}
        <View style={styles.rowWrap}>
          <Choice
            label={t("movement.singleExpense")}
            selected={tab === "expense"}
            onPress={() => setTab("expense")}
          />
          <Choice
            label={t("movement.singleIncome")}
            selected={tab === "income"}
            onPress={() => setTab("income")}
          />
        </View>
        <MovementEntryForm workspace={workspace} />
      </>
    );
  return <DashboardView workspace={workspace} />;
}

function ViewDescription({
  text,
}: {
  text:
    | "settlement.description"
    | "movement.invoiceListDescription"
    | "more.recurringHelp"
    | "more.adjustmentsHint";
}) {
  const { t } = useTranslation();
  return <Text style={styles.muted}>{t(text)}</Text>;
}
