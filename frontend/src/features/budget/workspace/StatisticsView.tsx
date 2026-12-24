import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { PeriodComparison } from "@/features/budget/PeriodComparison";
import { PeriodTrends } from "@/features/budget/PeriodTrends";
import {
  AnnualBarChart,
  CategoryProgressList,
  ExpenseCategoryDonut,
  ExpenseLabelBreakdown,
  StatisticsMetric,
  Summary,
} from "./StatisticsCharts";
import { ActionButton, FieldError, InlineLoadFailure } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function StatisticsView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { accessToken } = workspace;
  const { formatAmount } = workspace.format;
  const { categories, periods, selectedBudgetId, selectedPeriodId } =
    workspace.data;

  return (
    <>
      {selectedBudgetId && selectedPeriodId ? (
        <PeriodComparison
          key={selectedBudgetId + ":" + selectedPeriodId}
          token={accessToken}
          budgetId={selectedBudgetId}
          currentPeriodId={selectedPeriodId}
          periods={periods}
          categories={categories}
          format={formatAmount}
        />
      ) : null}
      {selectedBudgetId && selectedPeriodId ? (
        <PeriodTrends
          key={"trends:" + selectedBudgetId + ":" + selectedPeriodId}
          token={accessToken}
          budgetId={selectedBudgetId}
          currentPeriodId={selectedPeriodId}
          periods={periods}
          categories={categories}
          format={formatAmount}
        />
      ) : null}
      <PeriodStatistics workspace={workspace} />
      <AnnualStatisticsCard workspace={workspace} />
    </>
  );
}

function PeriodStatistics({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { setShowPeriodBreakdown, showPeriodBreakdown } = workspace.navigation;
  const { periods, selectedPeriodId } = workspace.data;
  const {
    categoryBalances,
    expenseCategoryShares,
    expenseLabelShares,
    periodAdjustmentTotal,
    periodExpenseTotal,
    periodIncomeTotal,
    periodRemaining,
  } = workspace.movements;

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t("dashboard.periodStatistics")}</Text>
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
      <View style={styles.statisticsMetrics}>
        <StatisticsMetric
          label={t("movement.income")}
          value={formatAmount.format(periodIncomeTotal)}
        />
        <StatisticsMetric
          label={t("movement.expense")}
          value={formatAmount.format(periodExpenseTotal)}
        />
        <StatisticsMetric
          label={t("dashboard.remainingTitle")}
          value={formatAmount.format(periodRemaining)}
        />
        <StatisticsMetric
          label={t("movement.adjustment")}
          value={formatAmount.format(periodAdjustmentTotal)}
        />
      </View>
      <Text style={styles.sectionTitle}>
        {t("dashboard.expenseByCategory")}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("dashboard.expenseByCategory")}
        accessibilityState={{ expanded: showPeriodBreakdown }}
        onPress={() => setShowPeriodBreakdown((current) => !current)}
        style={styles.disclosureButton}
      >
        <Text style={styles.link}>
          {showPeriodBreakdown ? t("schedule.collapse") : t("schedule.expand")}
        </Text>
      </Pressable>
      {showPeriodBreakdown ? (
        <>
          {expenseCategoryShares.length ? (
            <ExpenseCategoryDonut
              items={expenseCategoryShares}
              accessibilityLabel={t("dashboard.categoryChartAccessible")}
              total={periodExpenseTotal}
              format={formatAmount}
            />
          ) : (
            <Text style={styles.muted}>
              {t("dashboard.noCategoryExpenses")}
            </Text>
          )}
          <Text style={styles.sectionTitle}>
            {t("dashboard.expenseByLabel")}
          </Text>
          {expenseLabelShares.length ? (
            <ExpenseLabelBreakdown
              items={expenseLabelShares}
              format={formatAmount}
            />
          ) : (
            <Text style={styles.muted}>{t("dashboard.noLabelExpenses")}</Text>
          )}
          <Text style={styles.sectionTitle}>
            {t("dashboard.categoryProgress")}
          </Text>
          <CategoryProgressList
            balances={categoryBalances}
            format={formatAmount}
          />
        </>
      ) : null}
    </View>
  );
}

function AnnualStatisticsCard({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t, i18n } = useTranslation();
  const { formatAmount, percentageFormat } = workspace.format;
  const { fieldErrors } = workspace.feedback;
  const { setShowAnnualBreakdown, showAnnualBreakdown } = workspace.navigation;
  const {
    annualCategoryStats,
    annualDataReady,
    annualHasActivity,
    annualLoadFailed,
    annualMonths,
    annualRemainingPercentage,
    annualSummary,
    annualTrendStats,
    annualYear,
    changeAnnualYear,
    handleLoadAnnualSummary,
    isLoadingAnnual,
    loadAnnualSummary,
  } = workspace.annual;

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {/^\d{4}$/.test(annualYear)
          ? t("dashboard.annualTitleForYear", {
              year: annualYear,
            })
          : t("dashboard.annualTitle")}
      </Text>
      <Text style={styles.muted}>{t("dashboard.annualDescription")}</Text>
      <View style={styles.annualRow}>
        <View style={styles.annualInput}>
          <Text style={styles.label}>{t("dashboard.year")}</Text>
          <TextInput
            accessibilityLabel={t("dashboard.year")}
            keyboardType="number-pad"
            maxLength={4}
            onChangeText={changeAnnualYear}
            style={[
              styles.input,
              styles.yearInput,
              fieldErrors.annualYear && styles.inputInvalid,
            ]}
            value={annualYear}
          />
          <FieldError message={fieldErrors.annualYear} />
        </View>
        <ActionButton
          disabled={isLoadingAnnual}
          label={
            isLoadingAnnual ? t("common.loading") : t("dashboard.loadAnnual")
          }
          onPress={handleLoadAnnualSummary}
        />
      </View>
      {annualSummary && annualDataReady ? (
        <View style={styles.monthSummaryRow}>
          <Summary
            label={t("movement.income")}
            value={annualSummary.income}
            format={formatAmount}
          />
          <Summary
            label={t("movement.expense")}
            value={annualSummary.expense}
            format={formatAmount}
          />
          <Summary
            label={t("dashboard.annualRemaining")}
            value={
              annualSummary.income -
              annualSummary.expense +
              annualSummary.adjustment
            }
            format={formatAmount}
          />
        </View>
      ) : null}
      <Text style={styles.sectionTitle}>{t("dashboard.annualChartTitle")}</Text>
      {annualDataReady ? (
        <View style={styles.statisticsMetrics}>
          <StatisticsMetric
            label={t("dashboard.averageMonthlyExpense")}
            value={formatAmount.format(annualTrendStats.averageExpense)}
          />
          <StatisticsMetric
            label={t("dashboard.highestExpenseMonth")}
            value={
              annualTrendStats.highestExpenseMonth
                ? `${new Intl.DateTimeFormat(i18n.language, { month: "short" }).format(new Date(`${annualTrendStats.highestExpenseMonth.month}-01T12:00:00`))} · ${formatAmount.format(annualTrendStats.highestExpenseMonth.expense)}`
                : formatAmount.format(0)
            }
          />
          <StatisticsMetric
            label={t("dashboard.remainingRate")}
            value={
              annualRemainingPercentage === null
                ? "—"
                : `${percentageFormat.format(annualRemainingPercentage)}%`
            }
          />
          <StatisticsMetric
            label={t("dashboard.topExpenseCategory")}
            value={
              annualCategoryStats.topCategory
                ? `${annualCategoryStats.topCategory.category.name} · ${formatAmount.format(annualCategoryStats.topCategory.amount)}`
                : formatAmount.format(0)
            }
          />
          <StatisticsMetric
            label={t("dashboard.topExpenseLabel")}
            value={
              annualCategoryStats.topExpenseLabel
                ? `${annualCategoryStats.topExpenseLabel.category.name} · ${annualCategoryStats.topExpenseLabel.label} · ${formatAmount.format(annualCategoryStats.topExpenseLabel.amount)}`
                : formatAmount.format(0)
            }
          />
        </View>
      ) : null}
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
      <Text style={styles.sectionTitle}>
        {t("dashboard.annualExpenseByCategory")}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("dashboard.annualExpenseByCategory")}
        accessibilityState={{ expanded: showAnnualBreakdown }}
        onPress={() => setShowAnnualBreakdown((current) => !current)}
        style={styles.disclosureButton}
      >
        <Text style={styles.link}>
          {showAnnualBreakdown ? t("schedule.collapse") : t("schedule.expand")}
        </Text>
      </Pressable>
      {showAnnualBreakdown ? (
        <>
          {annualDataReady && annualCategoryStats.categoryShares.length ? (
            <ExpenseCategoryDonut
              items={annualCategoryStats.categoryShares}
              accessibilityLabel={t("dashboard.annualCategoryChartAccessible")}
              total={annualCategoryStats.categoryShares.reduce(
                (total, item) => total + item.amount,
                0,
              )}
              format={formatAmount}
            />
          ) : (
            <Text style={styles.muted}>
              {isLoadingAnnual
                ? t("common.loading")
                : annualLoadFailed
                  ? t("dashboard.loadError")
                  : t("dashboard.noAnnualCategoryExpenses")}
            </Text>
          )}
          <Text style={styles.sectionTitle}>
            {t("dashboard.annualExpenseByLabel")}
          </Text>
          {annualDataReady && annualCategoryStats.labelShares.length ? (
            <ExpenseLabelBreakdown
              items={annualCategoryStats.labelShares}
              format={formatAmount}
            />
          ) : (
            <Text style={styles.muted}>
              {isLoadingAnnual
                ? t("common.loading")
                : annualLoadFailed
                  ? t("dashboard.loadError")
                  : t("dashboard.noAnnualLabelExpenses")}
            </Text>
          )}
        </>
      ) : null}
      {annualSummary && annualDataReady ? (
        <Text style={styles.muted}>
          {t("movement.adjustment")}:{" "}
          {formatAmount.format(annualSummary.adjustment)}
        </Text>
      ) : null}
    </View>
  );
}
