import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Circle, default as Svg } from "react-native-svg";
import type {
  CategoryBalance,
  ExpenseCategoryShare,
  ExpenseLabelShare,
  MonthlySummary,
} from "@/features/budget/budget-summary";
import { styles } from "./styles";

export function Summary({
  label,
  value,
  format,
}: {
  label: string;
  value: number;
  format: Intl.NumberFormat;
}) {
  return (
    <View style={styles.summaryItem}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.summaryValue}>{format.format(value)}</Text>
    </View>
  );
}

export function StatisticsMetric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <View style={styles.statisticsMetric}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

export function ExpenseCategoryDonut({
  items,
  total,
  format,
  accessibilityLabel,
}: {
  items: ExpenseCategoryShare[];
  total: number;
  format: Intl.NumberFormat;
  accessibilityLabel: string;
}) {
  const { t, i18n } = useTranslation();
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const colors = [
    "#285c3c",
    "#d27b4b",
    "#3d7891",
    "#9873a5",
    "#c55353",
    "#9d8a37",
  ];
  return (
    <View style={styles.donutLayout}>
      <View style={styles.donutGraphic}>
        <Svg
          accessible
          accessibilityLabel={accessibilityLabel}
          height={168}
          viewBox="0 0 168 168"
          width={168}
        >
          <Circle
            cx={84}
            cy={84}
            fill="none"
            r={radius}
            stroke="#e7eee8"
            strokeWidth={22}
          />
          {items.map((item, index) => {
            const length = (item.percentage / 100) * circumference;
            const currentOffset = items
              .slice(0, index)
              .reduce(
                (total, previous) =>
                  total + (previous.percentage / 100) * circumference,
                0,
              );
            return (
              <Circle
                key={item.category.id}
                cx={84}
                cy={84}
                fill="none"
                r={radius}
                rotation={-90}
                origin={[84, 84]}
                stroke={colors[index % colors.length]}
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-currentOffset}
                strokeWidth={22}
              />
            );
          })}
        </Svg>
        <View style={styles.donutCenter}>
          <Text style={styles.donutCenterLabel}>{t("movement.expense")}</Text>
          <Text numberOfLines={1} style={styles.donutCenterValue}>
            {format.format(total)}
          </Text>
        </View>
      </View>
      <View style={styles.donutLegend}>
        {items.map((item, index) => (
          <View key={item.category.id} style={styles.donutLegendRow}>
            <View
              style={[
                styles.donutSwatch,
                { backgroundColor: colors[index % colors.length] },
              ]}
            />
            <View style={styles.donutLegendText}>
              <Text numberOfLines={1} style={styles.entryTitle}>
                {item.category.name}
              </Text>
              <Text style={styles.muted}>
                {format.format(item.amount)} ·{" "}
                {t("dashboard.categoryShare", {
                  percentage: new Intl.NumberFormat(i18n.language, {
                    maximumFractionDigits: 0,
                  }).format(item.percentage),
                })}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function CategoryProgressList({
  balances,
  format,
}: {
  balances: CategoryBalance[];
  format: Intl.NumberFormat;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.categoryProgressList}>
      {balances.map((item) => {
        const overAllocated = item.spent > item.allocated;
        const progress =
          item.allocated > 0
            ? Math.min(100, (item.spent / item.allocated) * 100)
            : item.spent > 0
              ? 100
              : 0;
        const accessibilityLabel = t("dashboard.categoryProgressAccessible", {
          category: item.category.name,
          spent: format.format(item.spent),
          allocated: format.format(item.allocated),
          remaining: format.format(item.balance),
        });
        return (
          <View
            key={item.category.id}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={accessibilityLabel}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress) }}
            style={styles.categoryProgressItem}
          >
            <View style={styles.categoryProgressHeading}>
              <Text style={styles.entryTitle}>{item.category.name}</Text>
              <Text style={styles.entryAmount}>
                {t("dashboard.balance")}: {format.format(item.balance)}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  overAllocated && styles.progressFillOver,
                  { width: `${progress}%` },
                ]}
              />
            </View>
            <Text style={styles.muted}>
              {t("dashboard.spent")}: {format.format(item.spent)} ·{" "}
              {t("dashboard.allocated")}: {format.format(item.allocated)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function ExpenseLabelBreakdown({
  items,
  format,
}: {
  items: ExpenseLabelShare[];
  format: Intl.NumberFormat;
}) {
  const { i18n } = useTranslation();
  const percentageFormat = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  const categories = [
    ...new Map(items.map((item) => [item.category.id, item.category])).values(),
  ];
  return (
    <View style={styles.categoryProgressList}>
      {categories.map((category) => {
        const categoryItems = items.filter(
          (item) => item.category.id === category.id,
        );
        return (
          <View key={category.id} style={styles.categoryProgressItem}>
            <Text style={styles.entryTitle}>{category.name}</Text>
            {categoryItems.map((item) => (
              <View
                key={`${category.id}:${item.label}`}
                style={styles.labelBreakdownRow}
              >
                <View style={styles.categoryProgressHeading}>
                  <Text style={styles.muted}>
                    {item.label} · {percentageFormat.format(item.percentage)}%
                  </Text>
                  <Text style={styles.entryAmount}>
                    {format.format(item.amount)}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.min(100, item.percentage)}%` },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

export function AnnualBarChart({ months }: { months: MonthlySummary[] }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const largestValue = Math.max(
    1,
    ...months.flatMap((month) => [
      month.income,
      month.expense,
      Math.max(0, month.remaining),
    ]),
  );
  const numberFormat = new Intl.NumberFormat(language, {
    maximumFractionDigits: 2,
  });
  const monthFormat = new Intl.DateTimeFormat(language, { month: "short" });

  return (
    <View>
      <View style={styles.chartLegend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.incomeSwatch]} />
          <Text style={styles.muted}>{t("dashboard.incomeLegend")}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.expenseSwatch]} />
          <Text style={styles.muted}>{t("dashboard.expenseLegend")}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.remainingSwatch]} />
          <Text style={styles.muted}>{t("dashboard.remainingTitle")}</Text>
        </View>
      </View>
      <View style={styles.chart}>
        {months.map((item) => {
          const date = new Date(`${item.month}-01T12:00:00`);
          const label = monthFormat.format(date).replace(".", "");
          const incomeHeight =
            item.income > 0
              ? Math.max(2, Math.round((item.income / largestValue) * 88))
              : 0;
          const expenseHeight =
            item.expense > 0
              ? Math.max(2, Math.round((item.expense / largestValue) * 88))
              : 0;
          const remainingHeight =
            item.remaining > 0
              ? Math.max(2, Math.round((item.remaining / largestValue) * 88))
              : 0;
          return (
            <View
              key={item.month}
              accessible
              accessibilityLabel={`${label}: ${t("dashboard.incomeLegend")} ${numberFormat.format(item.income)}, ${t("dashboard.expenseLegend")} ${numberFormat.format(item.expense)}, ${t("dashboard.remainingTitle")} ${numberFormat.format(item.remaining)}`}
              style={styles.chartColumn}
            >
              <View style={styles.chartBars}>
                <View
                  style={[
                    styles.chartBar,
                    styles.incomeBar,
                    { height: incomeHeight },
                  ]}
                />
                <View
                  style={[
                    styles.chartBar,
                    styles.expenseBar,
                    { height: expenseHeight },
                  ]}
                />
                <View
                  style={[
                    styles.chartBar,
                    styles.remainingBar,
                    { height: remainingHeight },
                  ]}
                />
              </View>
              <Text style={styles.chartMonth}>{label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
