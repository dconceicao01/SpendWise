import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SavingsGoalCard } from "@/features/budget/SavingsGoalCard";
import { estimateSavingsContribution } from "@/features/budget/savings-progress";
import { TripShortcut } from "@/features/trips/TripShortcut";
import { DashboardCard, DashboardShortcut } from "./DashboardCards";
import { AnnualBarChart, StatisticsMetric } from "./StatisticsCharts";
import { InlineLoadFailure, SecondaryActionButton } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { useWorkspaceLayout } from "./useWorkspaceLayout";

export function DashboardView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { isCompact } = useWorkspaceLayout();
  const { formatAmount } = workspace.format;
  const { categories } = workspace.data;
  const { currentMonthExpenses, currentMonthIncomes } = workspace.movements;
  const { dashboardMonthSummary, dashboardStatsReady } = workspace.annual;
  const { openInvoices } = workspace.invoices;
  const { openMovements } = workspace.actions;

  return (
    <>
      <View
        style={[styles.summaryCards, isCompact && styles.summaryCardsCompact]}
      >
        <DashboardCard
          label={t("dashboard.incomeCardTitle")}
          value={
            dashboardStatsReady
              ? formatAmount.format(dashboardMonthSummary?.income ?? 0)
              : "—"
          }
          recent={currentMonthIncomes.slice(0, 2).map((item) => ({
            label: t("movement.income"),
            date: item.occurred_on,
            amount: item.amount,
          }))}
          empty={t("dashboard.recentIncomeEmpty")}
          format={formatAmount}
          compact={isCompact}
          onPress={() => openMovements("income")}
        />
        <DashboardCard
          label={t("dashboard.expenseCardTitle")}
          value={
            dashboardStatsReady
              ? formatAmount.format(dashboardMonthSummary?.expense ?? 0)
              : "—"
          }
          recent={currentMonthExpenses.slice(0, 2).map((item) => ({
            label: `${categories.find((category) => category.id === item.category_id)?.name ?? t("movement.expense")} · ${item.description ?? ""}`,
            date: item.spent_on,
            amount: -item.amount,
          }))}
          empty={t("dashboard.recentExpenseEmpty")}
          format={formatAmount}
          compact={isCompact}
          onPress={() => openMovements("expense")}
        />
      </View>
      <PeriodBalances workspace={workspace} />
      <StatisticsPreview workspace={workspace} />
      <View style={styles.dashboardShortcuts}>
        <TripShortcut />
        {workspace.settlement.isAvailable ? (
          <DashboardShortcut
            title={t("settlement.title")}
            description={workspace.settlement.mySummary}
            action={t("settlement.open")}
            onPress={() => workspace.actions.openSection("settlement")}
          />
        ) : null}
        <DashboardShortcut
          title={t("dashboard.invoiceCardTitle")}
          description={t("dashboard.invoiceCardDescription")}
          action={t("dashboard.openInvoices")}
          onPress={() => openInvoices(String(new Date().getFullYear()))}
        />
      </View>
      <SavingsOverview workspace={workspace} />
    </>
  );
}

function PeriodBalances({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { formatAmount, percentageFormat } = workspace.format;
  const { setShowAllDashboardCategories, showAllDashboardCategories } =
    workspace.navigation;
  const { activeAllocationPercentages, periods, selectedPeriodId } =
    workspace.data;
  const { categoryBalances } = workspace.movements;
  const { openMovements } = workspace.actions;

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t("dashboard.periodBalances")}</Text>
      <Text style={styles.muted}>
        {t("dashboard.periodLabel", {
          start:
            periods.find((period) => period.id === selectedPeriodId)
              ?.starts_on ?? "",
          end:
            periods.find((period) => period.id === selectedPeriodId)?.ends_on ??
            "",
        })}
      </Text>
      <View style={styles.list}>
        {categoryBalances
          .slice(0, showAllDashboardCategories ? categoryBalances.length : 5)
          .map((item) => (
            <View key={item.category.id} style={styles.entry}>
              <View style={styles.entryText}>
                <Text style={styles.entryTitle}>
                  {item.category.name}
                  {activeAllocationPercentages.has(item.category.id)
                    ? ` · ${percentageFormat.format(activeAllocationPercentages.get(item.category.id) ?? 0)}%`
                    : ""}
                </Text>
                <Text style={styles.muted}>
                  {t("dashboard.allocated")}:{" "}
                  {formatAmount.format(item.allocated)} · {t("dashboard.spent")}
                  : {formatAmount.format(item.spent)} ·{" "}
                  {t("dashboard.adjusted")}:{" "}
                  {formatAmount.format(item.adjusted)}
                </Text>
              </View>
              <View style={styles.balanceValue}>
                <Text style={styles.muted}>{t("dashboard.balance")}</Text>
                <Text style={styles.entryAmount}>
                  {formatAmount.format(item.balance)}
                </Text>
              </View>
            </View>
          ))}
      </View>
      {categoryBalances.length > 5 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{
            expanded: showAllDashboardCategories,
          }}
          onPress={() => setShowAllDashboardCategories((current) => !current)}
          style={styles.inlineAction}
        >
          <Text style={styles.link}>
            {showAllDashboardCategories
              ? t("schedule.collapse")
              : t("common.loadMore")}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => openMovements("adjustment")}
        style={styles.inlineAction}
      >
        <Text style={styles.link}>{t("movement.saveAdjustment")}</Text>
      </Pressable>
    </View>
  );
}

function StatisticsPreview({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t, i18n } = useTranslation();
  const { formatAmount } = workspace.format;
  const { setWorkspaceView } = workspace.navigation;
  const {
    annualDataReady,
    annualHasActivity,
    annualLoadFailed,
    annualMonths,
    dashboardMonthSummary,
    dashboardStatsReady,
    isLoadingAnnual,
    loadAnnualSummary,
  } = workspace.annual;

  const currentMonthLabel = new Intl.DateTimeFormat(i18n.language, {
    month: "long",
    year: "numeric",
  }).format(new Date());
  return (
    <View style={styles.statisticsPreview}>
      <View style={styles.statisticsHeading}>
        <View style={styles.entryText}>
          <Text style={styles.sectionTitle}>{t("dashboard.previewTitle")}</Text>
          <Text style={styles.muted}>
            {t("dashboard.monthSummary", {
              month: currentMonthLabel,
            })}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setWorkspaceView("statistics")}
          hitSlop={8}
        >
          <Text style={styles.link}>{t("dashboard.viewStatistics")}</Text>
        </Pressable>
      </View>
      {dashboardStatsReady ? (
        <View style={styles.monthSummaryRow}>
          <StatisticsMetric
            label={t("dashboard.remainingTitle")}
            value={formatAmount.format(dashboardMonthSummary?.remaining ?? 0)}
          />
        </View>
      ) : annualLoadFailed ? (
        <Text style={styles.muted}>—</Text>
      ) : (
        <Text style={styles.muted}>{t("common.loading")}</Text>
      )}
      {annualLoadFailed ? (
        <InlineLoadFailure
          message={t("dashboard.loadError")}
          retryLabel={t("common.retry")}
          onRetry={() => void loadAnnualSummary()}
        />
      ) : isLoadingAnnual ? (
        <Text style={styles.muted}>{t("common.loading")}</Text>
      ) : annualDataReady && annualHasActivity ? (
        <AnnualBarChart months={annualMonths} />
      ) : (
        <Text style={styles.muted}>{t("dashboard.noChartData")}</Text>
      )}
    </View>
  );
}

function SavingsOverview({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { setWorkspaceView } = workspace.navigation;
  const { savingsGoals } = workspace.data;
  const {
    currentGoalData,
    currentGoalPeriod,
    currentGoalPeriodId,
    hasSavingsGoals,
    savingsProgressByGoal,
    setDashboardGoalRetry,
    setSelectedSavingsGoalId,
  } = workspace.savings;

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t("savings.title")}</Text>
      {currentGoalPeriodId && currentGoalData?.failed ? (
        <InlineLoadFailure
          message={t("savings.estimateError")}
          retryLabel={t("common.retry")}
          onRetry={() => setDashboardGoalRetry((value) => value + 1)}
        />
      ) : null}
      {hasSavingsGoals && currentGoalPeriodId && !currentGoalData ? (
        <Text style={styles.muted}>{t("common.loading")}</Text>
      ) : null}
      {!currentGoalPeriodId && savingsGoals.length > 0 ? (
        <Text style={styles.muted}>{t("savings.noCurrentPeriod")}</Text>
      ) : null}
      <View style={styles.dashboardShortcuts}>
        {savingsGoals.slice(0, 3).map((goal) => {
          const confirmed = savingsProgressByGoal[goal.id] ?? 0;
          const estimate =
            currentGoalData &&
            !currentGoalData.failed &&
            (!goal.configuration_effective_on ||
              goal.configuration_effective_on <=
                new Date().toISOString().slice(0, 10))
              ? estimateSavingsContribution(
                  currentGoalData.remaining,
                  currentGoalData.reserved,
                  goal.automatic_percentage,
                  goal.target_amount,
                  confirmed,
                )
              : null;
          return (
            <SavingsGoalCard
              key={goal.id}
              goal={goal}
              confirmed={confirmed}
              estimate={estimate}
              periodEnd={
                currentGoalData && !currentGoalData.failed
                  ? currentGoalPeriod?.ends_on
                  : undefined
              }
              formatAmount={formatAmount}
              onPress={() => {
                setSelectedSavingsGoalId(goal.id);
                setWorkspaceView("savings");
              }}
            />
          );
        })}
      </View>
      {!savingsGoals.length ? (
        <Text style={styles.muted}>{t("savings.noGoals")}</Text>
      ) : null}
      <SecondaryActionButton
        label={t("savings.openGoals", {
          count: savingsGoals.length,
        })}
        onPress={() => {
          setSelectedSavingsGoalId("");
          setWorkspaceView("savings");
        }}
      />
    </View>
  );
}
