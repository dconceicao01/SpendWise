import type { OtherTrip, TripDetail, TripStatisticsExpense } from "./trip-api";
import { addDays, countDays } from "./trip-dates";

export type StatisticsView = "mine" | "group";
export type StatisticsColumn = {
  firstDay: string;
  lastDay: string;
  amount: number;
  expenses: TripStatisticsExpense[];
};
type DatedTrip = Pick<TripDetail, "startsOn" | "endsOn">;

/** Up to this many days, each one has its own column. After it, each week. */
const MAX_DAY_COLUMNS = 31;

export function amountIn(view: StatisticsView, expense: TripStatisticsExpense) {
  return view === "mine" ? expense.mine : expense.amount;
}
// Adds ten-thousandths, the scale of the database, to stay exact.
function sum(amounts: number[]) {
  return (
    amounts.reduce((total, amount) => total + Math.round(amount * 10000), 0) /
    10000
  );
}
/** Days that count for the average: a trip that is going on has some to come. */
function daysSoFar(
  startsOn: string,
  endsOn: string,
  lastSpentOn: string | null,
  today: string,
) {
  const latest = [today, startsOn, lastSpentOn ?? startsOn].sort().at(-1)!;
  return countDays(startsOn, latest < endsOn ? latest : endsOn);
}

/** Null when the trip has neither expenses nor dates. */
export function summarizeTrip(
  trip: DatedTrip,
  expenses: TripStatisticsExpense[],
  view: StatisticsView,
  today: string,
) {
  const allDays = expenses.map((expense) => expense.date).sort();
  const startsOn = trip.startsOn ?? allDays[0];
  const endsOn = trip.endsOn ?? allDays.at(-1);
  if (!startsOn || !endsOn) return null;

  const included = expenses.filter((expense) => amountIn(view, expense) > 0);
  const total = (list: TripStatisticsExpense[]) =>
    sum(list.map((expense) => amountIn(view, expense)));
  const during = included.filter(
    ({ date }) => date >= startsOn && date <= endsOn,
  );
  const lastSpentOn =
    allDays.filter((day) => day >= startsOn && day <= endsOn).at(-1) ?? null;
  const dayCount = countDays(startsOn, endsOn);
  const daysPerColumn = dayCount > MAX_DAY_COLUMNS ? 7 : 1;
  const columns: StatisticsColumn[] = [];
  for (let offset = 0; offset < dayCount; offset += daysPerColumn) {
    const firstDay = addDays(startsOn, offset);
    const weekEnd = addDays(firstDay, daysPerColumn - 1);
    const lastDay = weekEnd < endsOn ? weekEnd : endsOn;
    const own = during.filter(
      ({ date }) => date >= firstDay && date <= lastDay,
    );
    columns.push({ firstDay, lastDay, amount: total(own), expenses: own });
  }

  return {
    startsOn,
    endsOn,
    dayCount,
    total: total(included),
    perDay: total(during) / daysSoFar(startsOn, endsOn, lastSpentOn, today),
    outside: total(
      included.filter(({ date }) => date < startsOn || date > endsOn),
    ),
    hasLater: included.some(({ date }) => date > endsOn),
    columns,
    isWeekly: daysPerColumn > 1,
    categories: groupByCategory(included, view),
    biggest: [...included]
      .sort((a, b) => amountIn(view, b) - amountIn(view, a))
      .slice(0, 3),
  };
}

/** "Food" and "food" are the same category, shown as first written. */
function groupByCategory(
  expenses: TripStatisticsExpense[],
  view: StatisticsView,
) {
  const groups = new Map<string, { name: string; amounts: number[] }>();
  for (const expense of expenses) {
    const key = expense.category.toLocaleLowerCase();
    const group = groups.get(key) ?? { name: expense.category, amounts: [] };
    group.amounts.push(amountIn(view, expense));
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ name, amounts }) => ({ name, amount: sum(amounts) }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/** What another trip cost the person, to compare with the open one. */
export function summarizeOtherTrip(trip: OtherTrip, today: string) {
  return {
    id: trip.id,
    name: trip.name,
    total: trip.mine,
    dayCount: countDays(trip.startsOn, trip.endsOn),
    perDay:
      trip.mineDuring /
      daysSoFar(trip.startsOn, trip.endsOn, trip.lastSpentOn, today),
  };
}
