import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import {
  formatDay,
  isCalendarMonth,
  monthName,
} from "@/features/budget/format-date";
import {
  summarizeOverview,
  type ChartColumn,
  type OverviewSummary,
} from "@/features/budget/statistics-overview";
import { modeColors } from "@/features/modes/mode-colors";
import { InlineLoadFailure } from "./WorkspaceUi";
import { styles as shared } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { useStatisticsOverview } from "./useStatisticsOverview";
import { useWorkspaceLayout } from "./useWorkspaceLayout";

const colors = modeColors.budget;
const QUIET = "#9dbfa7";
const PLOT_HEIGHT = 120;
/** Longer amounts would touch each other on a phone. */
const MAX_LABELLED_AMOUNT = 100_000;

type Texts = ReturnType<typeof useTexts>;
type Section = { summary: OverviewSummary; texts: Texts };

/** The amounts and the names of the periods, in the words of the person. */
function useTexts(
  summary: OverviewSummary | null,
  today: string,
  format: Intl.NumberFormat,
) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { currency } = format.resolvedOptions();
  const decimals = new Intl.NumberFormat(language, {
    style: "currency",
    currency,
  });
  const whole = new Intl.NumberFormat(language, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  });
  const capitalized = (text: string) =>
    text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
  const day = (value: string) => formatDay(value, language, today);
  const month = (period: { starts_on: string }) =>
    monthName(period.starts_on, language, today);

  const period = summary?.period;
  const previous = summary?.previous;
  const areMonths = Boolean(
    period &&
    isCalendarMonth(period) &&
    (!previous || isCalendarMonth(previous)),
  );
  const days = summary?.elapsedDays ?? null;
  const kind =
    `${areMonths ? "month" : "period"}${days ? "ToDay" : ""}` as const;
  const names = {
    current: period && areMonths ? capitalized(month(period)) : "",
    previous: previous && areMonths ? month(previous) : "",
    day: days ?? 0,
  };
  return {
    t,
    day,
    money: (amount: number) => decimals.format(amount),
    wholeMoney: (amount: number) => whole.format(amount),
    title: !period
      ? ""
      : areMonths
        ? days
          ? t("statistics.monthToDate", { month: names.current })
          : names.current
        : days
          ? t("statistics.periodToDate")
          : `${day(period.starts_on)} – ${day(period.ends_on)}`,
    /** Such as "in November up to day 18", to end a sentence. */
    reference: t(`statistics.reference.${kind}`, names),
    /** Such as "December and November, up to day 18". */
    versus: t(`statistics.versus.${kind}`, names),
    axis: (column: ChartColumn) =>
      isCalendarMonth(column)
        ? monthName(column.starts_on, language, column.starts_on, "short")
        : `${Number(column.starts_on.slice(8))} ${monthName(column.starts_on, language, column.starts_on, "short")}`,
    columnName: (column: ChartColumn) =>
      isCalendarMonth(column)
        ? capitalized(month(column))
        : `${day(column.starts_on)} – ${day(column.ends_on)}`,
  };
}

/** What the selected period cost, against the ones before it. */
export function PeriodOverview({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { hasBottomMenu } = useWorkspaceLayout();
  const { selectedPeriodId } = workspace.data;
  const { overview, hasFailed, retry, today } =
    useStatisticsOverview(workspace);
  const summary =
    overview && summarizeOverview(overview, selectedPeriodId, today);
  const texts = useTexts(summary, today, workspace.format.formatAmount);
  const { t } = texts;

  if (hasFailed)
    return (
      <InlineLoadFailure
        message={t("statistics.loadError")}
        retryLabel={t("common.retry")}
        onRetry={retry}
      />
    );
  if (!summary)
    return (
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={t("common.loading")}
        style={styles.card}
      >
        <ActivityIndicator color={colors.strong} />
      </View>
    );

  const section = { summary, texts };
  const pair = (first: ReactNode, second: ReactNode) =>
    hasBottomMenu || !first || !second ? (
      <>
        {first}
        {second}
      </>
    ) : (
      <View style={styles.pair}>
        <View style={styles.half}>{first}</View>
        <View style={styles.half}>{second}</View>
      </View>
    );
  return (
    <View style={styles.sections}>
      <Totals {...section} />
      {pair(
        summary.columns().filter((column) => column.amount > 0).length > 1 ? (
          <History
            {...section}
            onSelect={workspace.movements.selectPeriod}
            selectedId={selectedPeriodId}
          />
        ) : null,
        summary.changes.length ? <Changes {...section} /> : null,
      )}
      {summary.categories.length ? (
        pair(
          <Categories {...section} selectedId={selectedPeriodId} />,
          summary.biggest.length ? <Biggest {...section} /> : null,
        )
      ) : (
        <View style={styles.card}>
          <Text style={styles.muted}>{t("dashboard.noCategoryExpenses")}</Text>
        </View>
      )}
    </View>
  );
}

function Totals({ summary, texts }: Section) {
  const { money, reference, t, title } = texts;
  const { delta, fixed, isCurrent, left, period, perDay, total } = summary;
  const hasIncome = period.income !== 0 || period.adjustment !== 0;
  return (
    <View style={[styles.card, styles.highlight]}>
      <View>
        <Text style={styles.text}>{title}</Text>
        <Text style={styles.total}>{money(total)}</Text>
        {delta === null ? null : (
          <Text style={styles.strongText}>
            {delta === 0
              ? t("statistics.same")
              : t(delta < 0 ? "statistics.less" : "statistics.more", {
                  amount: money(Math.abs(delta)),
                  reference,
                })}
          </Text>
        )}
      </View>
      <View style={styles.tiles}>
        <Tile
          label={t("statistics.perDay")}
          note={fixed ? t("statistics.withoutFixed") : null}
          value={money(perDay)}
        />
        {fixed ? (
          <Tile
            label={t("statistics.fixed")}
            note={t("statistics.fixedNote")}
            value={money(fixed)}
          />
        ) : null}
      </View>
      {hasIncome ? (
        <Text style={styles.muted}>
          {t("statistics.income", { amount: money(period.income) })} ·{" "}
          {t(
            left < 0
              ? "statistics.over"
              : isCurrent
                ? "statistics.left"
                : "statistics.wasLeft",
            { amount: money(Math.abs(left)) },
          )}
          {period.adjustment
            ? ` · ${t("movement.adjustment")}: ${money(period.adjustment)}`
            : ""}
        </Text>
      ) : null}
    </View>
  );
}

function Tile({
  label,
  note,
  value,
}: {
  label: string;
  note: string | null;
  value: string;
}) {
  return (
    <View style={styles.tile}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
      {note ? <Text style={styles.muted}>{note}</Text> : null}
    </View>
  );
}

function Columns({
  columns,
  onSelect,
  selectedId,
  texts: { axis, columnName, money, wholeMoney },
}: {
  columns: ChartColumn[];
  onSelect?: (periodId: string) => void;
  selectedId: string;
  texts: Texts;
}) {
  const highest = Math.max(...columns.map(({ amount }) => amount), 0);
  return (
    <View>
      <View style={styles.plot}>
        {columns.map((column) => {
          const isSelected = column.id === selectedId;
          const label = `${columnName(column)}: ${money(column.amount)}`;
          const content = (
            <>
              {isSelected || highest < MAX_LABELLED_AMOUNT ? (
                <Text
                  numberOfLines={1}
                  style={[styles.columnValue, isSelected && styles.selected]}
                >
                  {wholeMoney(column.amount)}
                </Text>
              ) : null}
              <View
                style={[
                  styles.columnBar,
                  !isSelected && styles.quiet,
                  {
                    height:
                      column.amount > 0
                        ? Math.max(2, (column.amount / highest) * PLOT_HEIGHT)
                        : 0,
                  },
                ]}
              />
            </>
          );
          return onSelect ? (
            <Pressable
              key={column.id}
              accessibilityLabel={label}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => onSelect(column.id)}
              style={styles.column}
            >
              {content}
            </Pressable>
          ) : (
            <View
              key={column.id}
              accessible
              accessibilityLabel={label}
              accessibilityRole="image"
              style={styles.column}
            >
              {content}
            </View>
          );
        })}
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.axis}
      >
        {columns.map((column) => (
          <Text
            key={column.id}
            style={[
              styles.axisLabel,
              column.id === selectedId && styles.selected,
            ]}
          >
            {axis(column)}
          </Text>
        ))}
      </View>
    </View>
  );
}

function History({
  onSelect,
  selectedId,
  summary,
  texts,
}: Section & { onSelect: (periodId: string) => void; selectedId: string }) {
  const { money, t } = texts;
  const columns = summary.columns();
  const areMonths = columns.every(isCalendarMonth);
  return (
    <View style={[styles.card, styles.fill]}>
      <Text accessibilityRole="header" style={styles.heading}>
        {t(areMonths ? "statistics.lastMonths" : "statistics.lastPeriods", {
          count: columns.length,
        })}
      </Text>
      <Columns
        columns={columns}
        onSelect={(id) => {
          if (id !== selectedId) onSelect(id);
        }}
        selectedId={selectedId}
        texts={texts}
      />
      <Text style={styles.muted}>
        {summary.average === null
          ? ""
          : `${t(
              areMonths
                ? "statistics.averageMonth"
                : "statistics.averagePeriod",
              { amount: money(summary.average) },
            )} `}
        {t(areMonths ? "statistics.tapMonth" : "statistics.tapPeriod")}
      </Text>
    </View>
  );
}

function Changes({ summary, texts: { money, t, versus } }: Section) {
  const highest = Math.max(
    ...summary.changes.flatMap(({ amount, previous }) => [amount, previous]),
  );
  const width = (amount: number) =>
    `${highest > 0 ? (Math.max(0, amount) / highest) * 100 : 0}%` as const;
  return (
    <View style={[styles.card, styles.fill]}>
      <View>
        <Text accessibilityRole="header" style={styles.heading}>
          {t("statistics.changes")}
        </Text>
        <Text style={styles.muted}>{versus}</Text>
      </View>
      {summary.changes.map(({ amount, delta, id, name, previous }) => (
        <View key={id} style={styles.change}>
          <View style={styles.spread}>
            <Text style={[styles.text, styles.grow]}>{name}</Text>
            <Text style={styles.strongText}>
              {delta > 0 ? "▲" : "▼"}{" "}
              {t(delta > 0 ? "statistics.up" : "statistics.down", {
                amount: money(Math.abs(delta)),
              })}
            </Text>
          </View>
          <View style={[styles.thinBar, { width: width(amount) }]} />
          <View
            style={[styles.thinBar, styles.quiet, { width: width(previous) }]}
          />
          <Text style={styles.muted}>
            {t("statistics.nowAndBefore", {
              now: money(amount),
              before: money(previous),
            })}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Categories({
  selectedId,
  summary,
  texts,
}: Section & { selectedId: string }) {
  const { money, t } = texts;
  const [openId, setOpenId] = useState("");
  return (
    <View style={[styles.card, styles.fill]}>
      <Text accessibilityRole="header" style={styles.heading}>
        {t("statistics.byCategory")}
      </Text>
      {summary.categories.map(({ amount, id, name }) => {
        const isOpen = id === openId;
        const share = Math.round((amount / summary.total) * 100);
        const value = `${money(amount)} · ${share}%`;
        return (
          <View key={id} style={styles.category}>
            <Pressable
              accessibilityLabel={`${name}: ${value}`}
              accessibilityRole="button"
              aria-expanded={isOpen}
              onPress={() => setOpenId(isOpen ? "" : id)}
              style={styles.category}
            >
              <View style={styles.spread}>
                <Text
                  style={[
                    styles.text,
                    styles.grow,
                    isOpen && styles.strongText,
                  ]}
                >
                  {name}
                </Text>
                <Text style={styles.strongText}>
                  {value} {isOpen ? "⌃" : "⌄"}
                </Text>
              </View>
              <View style={styles.track}>
                <View
                  style={[
                    styles.trackBar,
                    { width: `${Math.min(100, share)}%` },
                  ]}
                />
              </View>
            </Pressable>
            {isOpen ? (
              <View style={styles.details}>
                <Columns
                  columns={summary.columns(id)}
                  selectedId={selectedId}
                  texts={texts}
                />
                {summary.labels(id).map((label) => (
                  <View key={label.id} style={styles.spread}>
                    <Text style={[styles.text, styles.grow]}>{label.name}</Text>
                    <Text style={styles.text}>{money(label.amount)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function Biggest({ summary, texts: { day, money, t } }: Section) {
  return (
    <View style={[styles.card, styles.fill]}>
      <View>
        <Text accessibilityRole="header" style={styles.heading}>
          {t("statistics.biggest")}
        </Text>
        {summary.fixed ? (
          <Text style={styles.muted}>{t("statistics.biggestNote")}</Text>
        ) : null}
      </View>
      {summary.biggest.map((expense, index) => (
        <View key={expense.id} style={[styles.spread, styles.centered]}>
          <Text style={styles.rank}>{index + 1}</Text>
          <View style={styles.grow}>
            <Text numberOfLines={2} style={styles.text}>
              {expense.description || expense.label_name}
            </Text>
            <Text style={styles.muted}>
              {day(expense.spent_on)} · {expense.category_name}
            </Text>
          </View>
          <Text style={styles.strongText}>{money(expense.amount)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: 14 },
  pair: { flexDirection: "row", gap: 14 },
  half: { flex: 1 },
  card: { ...shared.card, borderRadius: 16, gap: 12 },
  highlight: { backgroundColor: colors.soft, borderColor: colors.border },
  // Cards that share a row have the same height.
  fill: { flexGrow: 1 },
  grow: { flex: 1 },
  heading: { fontSize: 20, fontWeight: "700", color: "#182e23" },
  text: { fontSize: 16, color: "#253b30" },
  strongText: { fontSize: 16, fontWeight: "600", color: "#253b30" },
  muted: { fontSize: 14, color: "#52675a" },
  total: { fontSize: 34, fontWeight: "700", color: "#182e23" },
  tiles: { flexDirection: "row", gap: 10 },
  tile: {
    flex: 1,
    gap: 2,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#fff",
  },
  tileValue: { fontSize: 20, fontWeight: "700", color: "#182e23" },
  spread: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  centered: { alignItems: "center" },
  plot: {
    flexDirection: "row",
    height: PLOT_HEIGHT + 26,
    borderBottomWidth: 1,
    borderBottomColor: "#c5d3c8",
  },
  column: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  columnValue: { fontSize: 13, color: "#52675a" },
  selected: { fontWeight: "700", color: "#182e23" },
  columnBar: {
    width: "100%",
    maxWidth: 24,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    backgroundColor: colors.strong,
  },
  quiet: { backgroundColor: QUIET },
  axis: { flexDirection: "row", paddingTop: 6 },
  axisLabel: {
    flex: 1,
    textAlign: "center",
    fontSize: 14,
    color: "#52675a",
  },
  change: { gap: 5 },
  thinBar: {
    height: 8,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: colors.strong,
  },
  category: { gap: 6 },
  track: {
    height: 10,
    borderRadius: 8,
    backgroundColor: "#e3ebe4",
    overflow: "hidden",
  },
  trackBar: { height: 10, borderRadius: 8, backgroundColor: colors.strong },
  details: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#f5f9f5",
  },
  rank: {
    width: 18,
    fontSize: 18,
    fontWeight: "700",
    color: colors.strong,
  },
});
