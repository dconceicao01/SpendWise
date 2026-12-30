import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { formatDay } from "@/features/budget/format-date";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import { modeColors } from "@/features/modes/mode-colors";
import type { TripDetail, TripStatisticsData } from "./trip-api";
import { useTripCopy } from "./trip-copy";
import { today } from "./trip-dates";
import { useTripMoney } from "./trip-money-format";
import {
  amountIn,
  summarizeOtherTrip,
  summarizeTrip,
  type StatisticsColumn,
  type StatisticsView,
} from "./trip-statistics";
import { TripDatesForm } from "./TripDatesForm";
import { TripButton, tripStyles as s } from "./TripUi";
import type { Trips } from "./useTrips";
import { useTripStatistics } from "./useTripStatistics";

const colors = modeColors.trips;
const PLOT_HEIGHT = 120;
/** More labels than these would touch each other on a phone. */
const MAX_LABELS = 7;

function useFormats(currency: string) {
  const { i18n } = useTranslation();
  const format = useTripMoney();
  const language = i18n.resolvedLanguage ?? "en";
  return {
    money: (amount: number) => format(amount, currency),
    day: (value: string) => formatDay(value, language, today()),
    /** Short enough for the chart in any language, such as "10 dez". */
    axisDay: (value: string) => {
      const month = new Intl.DateTimeFormat(language, {
        month: "short",
        timeZone: "UTC",
      }).format(new Date(`${value}T00:00:00Z`));
      return `${Number(value.slice(8))} ${month.replace(".", "")}`;
    },
  };
}
type Formats = ReturnType<typeof useFormats>;

export function TripStatistics({
  token,
  trip,
  trips,
}: {
  token: string;
  trip: TripDetail;
  trips: Trips;
}) {
  const c = useTripCopy();
  const { data, hasFailed, retry } = useTripStatistics(token, trip);
  if (hasFailed)
    return (
      <View style={s.card}>
        <Text accessibilityRole="alert" style={s.error}>
          {c.unavailableError}
        </Text>
        <TripButton onPress={retry}>{c.retry}</TripButton>
      </View>
    );
  if (!data) return <ActivityIndicator color={colors.strong} />;
  return <Statistics data={data} trip={trip} trips={trips} />;
}

function Statistics({
  data,
  trip,
  trips,
}: {
  data: TripStatisticsData;
  trip: TripDetail;
  trips: Trips;
}) {
  const c = useTripCopy();
  const formats = useFormats(trip.currency);
  const { hasBottomMenu } = useWorkspaceLayout();
  const isAlone = trip.members.length === 1;
  const [chosenView, setView] = useState<StatisticsView>("mine");
  const view = isAlone ? "group" : chosenView;
  const summary = summarizeTrip(trip, data.expenses, view, today());

  if (!summary || !data.expenses.length)
    return (
      <View style={s.card}>
        <Text style={s.heading}>{c.stats}</Text>
        <Text style={s.muted}>{c.noData}</Text>
      </View>
    );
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
    <>
      {isAlone ? null : (
        <View style={s.row}>
          <TripButton
            selected={view === "mine"}
            onPress={() => setView("mine")}
          >
            {c.myShare}
          </TripButton>
          <TripButton
            selected={view === "group"}
            onPress={() => setView("group")}
          >
            {c.group}
          </TripButton>
        </View>
      )}
      <Totals
        formats={formats}
        summary={summary}
        trip={trip}
        trips={trips}
        view={view}
      />
      {summary.total ? (
        <>
          {pair(
            <DayChart
              key={view}
              formats={formats}
              summary={summary}
              view={view}
            />,
            <View style={[s.card, styles.fill]}>
              <Text style={s.heading}>{c.byCategory}</Text>
              {summary.categories.map(({ name, amount }) => (
                <AmountBar
                  key={name}
                  label={name}
                  ratio={amount / summary.total}
                  value={`${formats.money(amount)} · ${Math.round((amount / summary.total) * 100)}%`}
                />
              ))}
            </View>,
          )}
          {pair(
            <Biggest formats={formats} summary={summary} view={view} />,
            isAlone ? null : <People formats={formats} trip={trip} />,
          )}
        </>
      ) : null}
      <Comparison data={data} formats={formats} trip={trip} />
    </>
  );
}

type Summary = NonNullable<ReturnType<typeof summarizeTrip>>;

function Totals({
  formats: { day, money },
  summary,
  trip,
  trips,
  view,
}: {
  formats: Formats;
  summary: Summary;
  trip: TripDetail;
  trips: Trips;
  view: StatisticsView;
}) {
  const c = useTripCopy();
  const [editing, setEditing] = useState(false);
  const people = trip.members.filter((member) => member.active).length;
  const detail =
    view === "mine"
      ? c.ofGroupTotal.replace("{{total}}", money(trip.statistics.total))
      : people > 1
        ? `${people} ${c.people} · ${c.averagePerPerson.replace("{{amount}}", money(summary.total / people))}`
        : null;
  return (
    <View style={[s.card, s.highlight]}>
      <View>
        <Text style={s.text}>{view === "mine" ? c.yourShare : c.total}</Text>
        <Text style={s.total}>{money(summary.total)}</Text>
        {detail ? <Text style={s.muted}>{detail}</Text> : null}
      </View>
      <View style={styles.tiles}>
        <Tile
          label={c.perDay}
          note={c.duringTrip}
          value={money(summary.perDay)}
        />
        {summary.outside ? (
          <Tile
            label={summary.hasLater ? c.outsideTrip : c.beforeTrip}
            note={summary.hasLater ? c.outsideTripNote : c.beforeTripNote}
            value={money(summary.outside)}
          />
        ) : null}
      </View>
      {editing ? (
        <TripDatesForm
          endsOn={summary.endsOn}
          hasDates={Boolean(trip.startsOn)}
          onClose={() => setEditing(false)}
          startsOn={summary.startsOn}
          trips={trips}
        />
      ) : (
        <>
          <Text style={s.muted}>
            {day(summary.startsOn)} – {day(summary.endsOn)} · {summary.dayCount}{" "}
            {summary.dayCount === 1 ? c.day : c.days}
            {trip.startsOn || trip.archivedAt ? "" : `. ${c.noDatesHint}`}
          </Text>
          {!trip.archivedAt && (
            <TripButton disabled={trips.busy} onPress={() => setEditing(true)}>
              {trip.startsOn ? c.changeDates : c.setDates}
            </TripButton>
          )}
        </>
      )}
    </View>
  );
}

function Tile({
  label,
  note,
  value,
}: {
  label: string;
  note: string;
  value: string;
}) {
  return (
    <View style={styles.tile}>
      <Text style={s.muted}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={s.muted}>{note}</Text>
    </View>
  );
}

function DayChart({
  formats: { axisDay, day, money },
  summary,
  view,
}: {
  formats: Formats;
  summary: Summary;
  view: StatisticsView;
}) {
  const c = useTripCopy();
  const [selected, setSelected] = useState<StatisticsColumn | null>(null);
  const { columns, isWeekly, perDay } = summary;
  const highest = columns.reduce((top, column) =>
    column.amount > top.amount ? column : top,
  );
  if (!highest.amount) return null;
  const name = (column: StatisticsColumn) =>
    column.firstDay === column.lastDay
      ? day(column.firstDay)
      : `${day(column.firstDay)} – ${day(column.lastDay)}`;
  const labelEvery = Math.ceil(columns.length / MAX_LABELS);
  return (
    <View style={[s.card, styles.fill]}>
      <Text style={s.heading}>{isWeekly ? c.weekByWeek : c.dayByDay}</Text>
      <View>
        <View style={styles.plot}>
          {columns.map((column) => {
            const isSelected = column.firstDay === selected?.firstDay;
            return (
              <Pressable
                key={column.firstDay}
                accessibilityLabel={`${name(column)}: ${money(column.amount)}`}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => setSelected(isSelected ? null : column)}
                style={styles.column}
              >
                {column === highest && columns.length <= MAX_LABELS ? (
                  <Text numberOfLines={1} style={styles.columnValue}>
                    {money(column.amount)}
                  </Text>
                ) : null}
                <View
                  style={[
                    styles.columnBar,
                    {
                      height: column.amount
                        ? Math.max(
                            2,
                            (column.amount / highest.amount) * PLOT_HEIGHT,
                          )
                        : 0,
                    },
                    selected && !isSelected && styles.quiet,
                  ]}
                />
              </Pressable>
            );
          })}
          {isWeekly ? null : (
            <View
              style={[
                styles.average,
                { bottom: (perDay / highest.amount) * PLOT_HEIGHT },
              ]}
            />
          )}
        </View>
        <View style={styles.labels}>
          {columns.map((column, index) => {
            if (index % labelEvery) return null;
            const span = Math.min(labelEvery, columns.length - index);
            return (
              <Text
                key={column.firstDay}
                numberOfLines={1}
                style={[
                  s.muted,
                  { flex: span },
                  labelEvery === 1 && styles.centered,
                ]}
              >
                {span === labelEvery ? axisDay(column.firstDay) : ""}
              </Text>
            );
          })}
        </View>
      </View>
      {selected ? (
        <View style={styles.list}>
          <Text style={styles.strongText}>
            {name(selected)} · {money(selected.amount)}
          </Text>
          {selected.expenses.length ? (
            selected.expenses.map((expense) => (
              <View key={expense.id} style={styles.spread}>
                <Text style={[s.text, styles.grow]}>{expense.description}</Text>
                <Text style={s.text}>{money(amountIn(view, expense))}</Text>
              </View>
            ))
          ) : (
            <Text style={s.muted}>{c.noExpensesThen}</Text>
          )}
        </View>
      ) : (
        <Text style={s.muted}>
          {columns.length > MAX_LABELS
            ? `${c.highest}: ${name(highest)}, ${money(highest.amount)}. `
            : ""}
          {isWeekly
            ? c.tapWeek
            : `${c.averageLine.replace("{{amount}}", money(perDay))} ${c.tapDay}`}
        </Text>
      )}
    </View>
  );
}

function AmountBar({
  isQuiet = false,
  label,
  note,
  ratio,
  value,
}: {
  isQuiet?: boolean;
  label: string;
  note?: string;
  ratio: number;
  value: string;
}) {
  return (
    <View style={styles.amountBar}>
      <View style={styles.spread}>
        <Text style={[s.text, styles.grow]}>{label}</Text>
        <Text style={styles.strongText}>{value}</Text>
      </View>
      <View style={s.track}>
        <View
          style={[
            s.bar,
            { width: `${Math.min(100, ratio * 100)}%` },
            isQuiet && styles.quiet,
          ]}
        />
      </View>
      {note ? <Text style={s.muted}>{note}</Text> : null}
    </View>
  );
}

function Biggest({
  formats: { day, money },
  summary,
  view,
}: {
  formats: Formats;
  summary: Summary;
  view: StatisticsView;
}) {
  const c = useTripCopy();
  return (
    <View style={[s.card, styles.fill]}>
      <Text style={s.heading}>{c.biggest}</Text>
      {summary.biggest.map((expense, index) => (
        <View key={expense.id} style={styles.spread}>
          <Text style={styles.rank}>{index + 1}</Text>
          <View style={styles.grow}>
            <Text style={s.text}>{expense.description}</Text>
            <Text style={s.muted}>
              {day(expense.date)} · {expense.category}
            </Text>
          </View>
          <Text style={styles.strongText}>
            {money(amountIn(view, expense))}
          </Text>
        </View>
      ))}
    </View>
  );
}

function People({
  formats: { money },
  trip,
}: {
  formats: Formats;
  trip: TripDetail;
}) {
  const c = useTripCopy();
  const people = trip.members
    .map((member) => ({
      ...member,
      share:
        trip.statistics.participants.find((p) => p.memberId === member.id)
          ?.share ?? 0,
    }))
    .filter((member) => member.active || member.share)
    .sort((a, b) => b.share - a.share);
  return (
    <View style={[s.card, styles.fill]}>
      <Text style={s.heading}>{c.eachShare}</Text>
      {people.map(({ id, name, share }) => (
        <AmountBar
          key={id}
          label={id === trip.myMemberId ? `${name} (${c.you})` : name}
          ratio={share / (people[0].share || 1)}
          value={money(share)}
        />
      ))}
    </View>
  );
}

function Comparison({
  data,
  formats: { money },
  trip,
}: {
  data: TripStatisticsData;
  formats: Formats;
  trip: TripDetail;
}) {
  const c = useTripCopy();
  const own = summarizeTrip(trip, data.expenses, "mine", today());
  if (!own || !data.otherTrips.length) return null;
  const compared = [
    { ...own, id: trip.id, name: `${trip.name} (${c.thisTrip})` },
    ...data.otherTrips.map((other) => summarizeOtherTrip(other, today())),
  ];
  const highest = Math.max(...compared.map(({ total }) => total)) || 1;
  return (
    <View style={s.card}>
      <View>
        <Text style={s.heading}>{c.compareTrips}</Text>
        <Text style={s.muted}>
          {c.compareTripsHint.replace("{{currency}}", trip.currency)}
        </Text>
      </View>
      {compared.map(({ dayCount, id, name, perDay, total }) => (
        <AmountBar
          key={id}
          isQuiet={id !== trip.id}
          label={name}
          note={`${dayCount} ${dayCount === 1 ? c.day : c.days} · ${c.amountPerDay.replace("{{amount}}", money(perDay))}`}
          ratio={total / highest}
          value={money(total)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", gap: 14 },
  half: { flex: 1 },
  // Cards that share a row have the same height.
  fill: { flexGrow: 1 },
  grow: { flex: 1 },
  spread: { flexDirection: "row", alignItems: "center", gap: 12 },
  strongText: { fontSize: 16, fontWeight: "600", color: "#253b30" },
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
  plot: {
    flexDirection: "row",
    height: PLOT_HEIGHT + 26,
    borderBottomWidth: 1,
    borderBottomColor: "#c3cfda",
  },
  column: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: 1,
    gap: 4,
  },
  // Wider than its column, so that the amount stays in one line.
  columnValue: {
    width: 96,
    textAlign: "center",
    fontSize: 14,
    fontWeight: "600",
    color: "#182e23",
  },
  columnBar: {
    width: "100%",
    maxWidth: 24,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    backgroundColor: colors.strong,
  },
  quiet: { backgroundColor: "#8fb2d0" },
  average: {
    position: "absolute",
    left: 0,
    right: 0,
    borderTopWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#52675a",
    pointerEvents: "none",
  },
  labels: { flexDirection: "row", paddingTop: 6 },
  centered: { textAlign: "center" },
  list: { gap: 8 },
  amountBar: { gap: 6 },
  rank: {
    width: 18,
    fontSize: 18,
    fontWeight: "700",
    color: colors.strong,
  },
});
