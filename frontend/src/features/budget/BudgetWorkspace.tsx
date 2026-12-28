import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAndroidBack } from "@/lib/use-android-back";
import { AccountSettings } from "@/features/profile/AccountSettings";
import { DebtShortcut } from "@/features/debts/DebtShortcut";
import { ExpenseDestination } from "@/features/modes/ExpenseDestination";
import { BudgetFormView } from "./workspace/BudgetFormView";
import { BudgetListView, EmptyBudgets } from "./workspace/BudgetListView";
import { BudgetSelector } from "./workspace/BudgetSelector";
import { DashboardView } from "./workspace/DashboardView";
import { InvoicesView } from "./workspace/InvoicesView";
import { MovementEntryForm } from "./workspace/MovementEntryForm";
import { MovementView } from "./workspace/MovementView";
import { PeriodSection } from "./workspace/PeriodSection";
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
import { WorkspaceHeader } from "./workspace/WorkspaceHeader";
import {
  DesktopNavigation,
  MobileNavigation,
  SectionNavigation,
} from "./workspace/WorkspaceNavigation";
import { ActionButton } from "./workspace/WorkspaceUi";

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
  const { workspaceView, tab, showAccountSettings, setShowAccountSettings } =
    workspace.navigation;
  const {
    budgets,
    selectedBudget,
    isLoading,
    budgetLoadFailed,
    retryBudgetLoad,
  } = workspace.data;
  const { isCreatingBudget, editingBudgetId } = workspace.budgetForm;
  const { goBack, openDestination, openSection } = workspace.actions;
  const isBudgetFormOpen = isCreatingBudget || Boolean(editingBudgetId);
  const canAddExpense =
    !budgetLoadFailed &&
    Boolean(selectedBudget) &&
    selectedBudget?.current_user_role !== "VIEWER";
  useAndroidBack(goBack);

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#285c3c" />
        <Text style={styles.muted}>{t("common.loading")}</Text>
      </View>
    );
  }

  if (showAccountSettings) {
    if (hasBottomMenu) {
      return (
        <View style={styles.mobileWorkspaceShell}>
          <AccountSettings
            accessToken={accessToken}
            onBack={() => setShowAccountSettings(false)}
            onSignOut={onSignOut}
            showBack={false}
          />
          {!isCreatingBudget ? (
            <MobileNavigation
              canAddExpense={canAddExpense}
              current="profile"
              onSelect={openDestination}
              t={t}
            />
          ) : null}
        </View>
      );
    }
    return (
      <View style={styles.mobileWorkspaceShell}>
        {/* Scrolls the whole window, like the other pages on wide screens. */}
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
        >
          <DesktopNavigation
            current="profile"
            onSelect={openDestination}
            t={t}
          />
          <AccountSettings
            accessToken={accessToken}
            onBack={() => setShowAccountSettings(false)}
            onSignOut={onSignOut}
          />
        </ScrollView>
      </View>
    );
  }

  const currentDestination =
    workspaceView === "savings"
      ? "budgets"
      : workspaceView === "invoices" || workspaceView === "settlement"
        ? "movement"
        : workspaceView;

  return (
    <View style={styles.mobileWorkspaceShell}>
      <ScrollView
        key={workspaceView}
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
        {!hasBottomMenu && !isBudgetFormOpen ? (
          <DesktopNavigation
            current={currentDestination}
            onSelect={openDestination}
            t={t}
          />
        ) : null}
        {workspaceView === "dashboard" &&
          (!budgets.length || budgetLoadFailed) &&
          !isCreatingBudget && (
            <View style={styles.dashboardShortcuts}>
              <DebtShortcut />
            </View>
          )}
        {notice && !budgetLoadFailed ? (
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole={isError ? "alert" : undefined}
            style={isError ? styles.error : styles.notice}
          >
            {notice}
          </Text>
        ) : null}

        {!isBudgetFormOpen &&
        !budgetLoadFailed &&
        (workspaceView === "budgets" || workspaceView === "savings") ? (
          <SectionNavigation
            view={workspaceView}
            selectedMovement={tab}
            onSelect={openSection}
            t={t}
          />
        ) : null}

        {budgetLoadFailed ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{t("budget.apiErrorTitle")}</Text>
            <Text style={styles.emptyDescription}>{notice}</Text>
            <ActionButton
              disabled={isLoading}
              label={t("common.retry")}
              onPress={() => void retryBudgetLoad()}
            />
          </View>
        ) : isBudgetFormOpen ? (
          <BudgetFormView workspace={workspace} />
        ) : workspaceView === "budgets" ? (
          <BudgetListView workspace={workspace} />
        ) : budgets.length > 0 ? (
          <SelectedBudgetView workspace={workspace} />
        ) : (
          <EmptyBudgets workspace={workspace} />
        )}
      </ScrollView>
      {hasBottomMenu && !isBudgetFormOpen ? (
        <MobileNavigation
          canAddExpense={canAddExpense}
          current={currentDestination}
          onSelect={openDestination}
          t={t}
        />
      ) : null}
    </View>
  );
}

function SelectedBudgetView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { workspaceView, tab } = workspace.navigation;
  const { activeCategories, budgets, selectedBudget, selectedPeriodId } =
    workspace.data;
  const { selectedSavingsGoal } = workspace.savings;
  const { isAvailable: showSettlement } = workspace.settlement;
  const { openSection } = workspace.actions;
  const canRecordMovements = Boolean(
    selectedPeriodId && activeCategories.length,
  );

  return (
    <>
      {workspaceView === "newExpense" && selectedBudget ? (
        <ExpenseDestination mode="budget" name={selectedBudget.name} />
      ) : null}
      {workspaceView !== "newExpense" || budgets.length > 1 ? (
        <BudgetSelector workspace={workspace} />
      ) : null}
      {workspaceView === "movement" ||
      workspaceView === "invoices" ||
      workspaceView === "settlement" ? (
        <SectionNavigation
          view={workspaceView}
          selectedMovement={tab}
          showSettlement={showSettlement}
          onSelect={openSection}
          t={t}
        />
      ) : null}
      {workspaceView !== "dashboard" && workspaceView !== "newExpense" ? (
        <View style={styles.detailHeader}>
          <Text style={styles.sectionTitle}>
            {workspaceView === "statistics"
              ? t("dashboard.statisticsTitle")
              : workspaceView === "invoices"
                ? t("movement.invoiceListTitle")
                : workspaceView === "savings"
                  ? t("savings.title")
                  : workspaceView === "settlement"
                    ? t("settlement.title")
                    : t(`movement.${tab}`)}
          </Text>
          <Text style={styles.muted}>
            {workspaceView === "invoices"
              ? t("movement.invoiceListDescription")
              : workspaceView === "savings"
                ? t("savings.description")
                : workspaceView === "settlement"
                  ? t("settlement.description")
                  : t("dashboard.detailDescription")}
          </Text>
        </View>
      ) : null}
      {workspaceView === "settlement" ? (
        // Balances add up over every period, so there is no period to choose.
        <SettlementView workspace={workspace} />
      ) : (
        <PeriodSection workspace={workspace} />
      )}
      {!activeCategories.length &&
      workspaceView !== "invoices" &&
      workspaceView !== "savings" &&
      workspaceView !== "settlement" ? (
        <Text style={styles.muted}>{t("budget.noAllocation")}</Text>
      ) : null}
      {canRecordMovements ||
      workspaceView === "invoices" ||
      workspaceView === "savings" ? (
        <>
          {workspaceView === "dashboard" ? (
            <DashboardView workspace={workspace} />
          ) : null}
          {workspaceView === "savings" && selectedSavingsGoal ? (
            <SavingsGoalDetail
              workspace={workspace}
              goal={selectedSavingsGoal}
            />
          ) : null}
          {workspaceView === "savings" && !selectedSavingsGoal ? (
            <SavingsGoalsView workspace={workspace} />
          ) : null}
          {workspaceView === "movement" ? (
            <MovementView workspace={workspace} />
          ) : null}
          {workspaceView === "newExpense" ? (
            <MovementEntryForm workspace={workspace} />
          ) : null}
          {workspaceView === "invoices" ? (
            <InvoicesView workspace={workspace} />
          ) : null}
          {workspaceView === "statistics" ? (
            <StatisticsView workspace={workspace} />
          ) : null}
        </>
      ) : null}
    </>
  );
}
