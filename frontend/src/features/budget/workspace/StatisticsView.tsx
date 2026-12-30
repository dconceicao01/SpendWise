import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { PeriodOverview } from "./PeriodOverview";
import {
  AnnualBarChart,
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
  return (
    <>
      <PeriodOverview workspace={workspace} />
      <AnnualStatisticsCard workspace={workspace} />
    </>
  );
}

function AnnualStatisticsCard({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const { annualYear } = workspace.annual;

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={isOpen}
        onPress={() => setIsOpen((current) => !current)}
        style={styles.disclaimerToggle}
      >
        <Text style={styles.sectionTitle}>
          {/^\d{4}$/.test(annualYear)
            ? t("dashboard.annualTitleForYear", {
                year: annualYear,
              })
            : t("dashboard.annualTitle")}
        </Text>
        <Text style={styles.link}>
          {t(isOpen ? "schedule.collapse" : "schedule.expand")}
        </Text>
      </Pressable>
      {isOpen ? <AnnualStatistics workspace={workspace} /> : null}
    </View>
  );
}

function AnnualStatistics({ workspace }: { workspace: BudgetWorkspaceState }) {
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
    <>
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
    </>
  );
}
