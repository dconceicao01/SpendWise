import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { currentExpenseAmount } from "@/features/budget/expense-amount";
import { SavingsGoalCard } from "@/features/budget/SavingsGoalCard";
import { estimateSavingsContribution } from "@/features/budget/savings-progress";
import {
  categoryUsage,
  daysLeftInPeriod,
} from "@/features/budget/spending-left";
import { DebtShortcut } from "@/features/debts/DebtShortcut";
import { TripShortcut } from "@/features/trips/TripShortcut";
import { DashboardCard, DashboardShortcut } from "./DashboardCards";
import { AnnualBarChart } from "./StatisticsCharts";
import { InlineLoadFailure, SecondaryActionButton } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { useWorkspaceLayout } from "./useWorkspaceLayout";
import { today } from "./workspace-rules";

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
      <LeftToSpend workspace={workspace} />
      <PeriodBalances workspace={workspace} />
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
            amount: -currentExpenseAmount(item),
          }))}
          empty={t("dashboard.recentExpenseEmpty")}
          format={formatAmount}
          compact={isCompact}
          onPress={() => openMovements("expense")}
        />
      </View>
      <StatisticsPreview workspace={workspace} />
      <View style={styles.dashboardShortcuts}>
        <View style={styles.dashboardShortcutSlot}>
          <TripShortcut />
        </View>
        {workspace.settlement.isAvailable ? (
          <DashboardShortcut
            title={t("settlement.title")}
            description={workspace.settlement.mySummary}
            action={t("settlement.open")}
            onPress={() => workspace.actions.openSection("settlement")}
          />
        ) : null}
        <DebtShortcut />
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

function LeftToSpend({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { selectedPeriod } = workspace.data;
  const {
    periodIncomeTotal,
    periodRemaining,
    periodStatisticsReady,
    savingsPeriodReservedTotal,
  } = workspace.movements;
  if (!selectedPeriod) return null;

  const left = periodRemaining - savingsPeriodReservedTotal;
  const daysLeft = daysLeftInPeriod(selectedPeriod, today());
  return (
    <View style={styles.leftToSpend}>
      <Text style={styles.leftToSpendLabel}>
        {left < 0 && periodStatisticsReady
          ? t("dashboard.overspentTitle")
          : t("dashboard.leftTitle")}
      </Text>
      <Text
        style={[
          styles.leftToSpendValue,
          left < 0 && periodStatisticsReady && styles.overspentText,
        ]}
      >
        {periodStatisticsReady ? formatAmount.format(Math.abs(left)) : "—"}
      </Text>
      {periodStatisticsReady && left > 0 && daysLeft ? (
        <Text style={styles.muted}>
          {t(
            daysLeft === 1 ? "dashboard.leftLastDay" : "dashboard.leftPerDay",
            {
              amount: formatAmount.format(
                Math.floor((left / daysLeft) * 100) / 100,
              ),
              days: daysLeft,
            },
          )}
        </Text>
      ) : null}
      {periodStatisticsReady && periodIncomeTotal === 0 ? (
        <Text style={styles.muted}>{t("dashboard.leftNoIncome")}</Text>
      ) : null}
      {savingsPeriodReservedTotal > 0 ? (
        <Text style={styles.muted}>
          {t("dashboard.leftAfterSavings", {
            amount: formatAmount.format(savingsPeriodReservedTotal),
          })}
        </Text>
      ) : null}
    </View>
  );
}

function PeriodBalances({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { formatAmount, percentageFormat } = workspace.format;
  const { setShowAllDashboardCategories, showAllDashboardCategories } =
    workspace.navigation;
  const { activeAllocationPercentages, periods, selectedPeriodId } =
    workspace.data;
  const { categoryBalances, periodStatisticsReady } = workspace.movements;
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
          .map((item) => {
            const usage = categoryUsage(item);
            const spent = t("dashboard.spentOf", {
              spent: formatAmount.format(item.spent),
              available: formatAmount.format(usage.available),
            });
            const left = usage.overspent
              ? t("dashboard.overspentBy", {
                  amount: formatAmount.format(-item.balance),
                })
              : t("dashboard.leftAmount", {
                  amount: formatAmount.format(item.balance),
                });
            return (
              <View key={item.category.id} style={styles.categoryUsage}>
                <View style={styles.categoryUsageHeading}>
                  <Text style={[styles.entryTitle, styles.categoryUsageName]}>
                    {item.category.name}
                    {activeAllocationPercentages.has(item.category.id)
                      ? ` · ${percentageFormat.format(activeAllocationPercentages.get(item.category.id) ?? 0)}%`
                      : ""}
                  </Text>
                  <Text
                    style={[
                      styles.entryAmount,
                      usage.overspent && styles.overspentText,
                    ]}
                  >
                    {periodStatisticsReady ? left : "—"}
                  </Text>
                </View>
                <View
                  accessibilityLabel={
                    periodStatisticsReady
                      ? `${item.category.name}: ${spent}. ${left}`
                      : item.category.name
                  }
                  accessibilityRole="progressbar"
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={Math.round(usage.percentage)}
                  style={styles.progressTrack}
                >
                  <View
                    style={[
                      styles.progressFill,
                      usage.overspent && styles.progressFillOver,
                      { width: `${usage.percentage}%` },
                    ]}
                  />
                </View>
                <Text style={styles.muted}>
                  {periodStatisticsReady ? spent : t("common.loading")}
                </Text>
              </View>
            );
          })}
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
  const { setWorkspaceView } = workspace.navigation;
  const {
    annualDataReady,
    annualHasActivity,
    annualLoadFailed,
    annualMonths,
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
