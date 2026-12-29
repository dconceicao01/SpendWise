import type { TripStatisticsExpense } from "./trip-api";
import { areTripDatesValid } from "./trip-dates";
import { summarizeOtherTrip, summarizeTrip } from "./trip-statistics";

const expense = (
  id: string,
  date: string,
  category: string,
  amount: number,
  mine = amount / 2,
): TripStatisticsExpense => ({
  id,
  date,
  category,
  description: id,
  amount,
  mine,
});
const flights = expense("flights", "2026-05-02", "Transport", 200);
const dinner = expense("dinner", "2026-06-10", "Food", 30.1);
const lunch = expense("lunch", "2026-06-12", "food", 60.2);
const gift = expense("gift", "2026-06-12", "Gifts", 8, 0);
const all = [flights, dinner, lunch, gift];
const dates = { startsOn: "2026-06-10", endsOn: "2026-06-13" };
const later = "2026-12-01";

it("keeps what was paid before the trip out of the average", () => {
  const group = summarizeTrip(dates, all, "group", later)!;
  expect(group).toMatchObject({
    total: 298.3,
    outside: 200,
    hasLater: false,
    dayCount: 4,
  });
  expect(group.perDay).toBeCloseTo(98.3 / 4);
  expect(group.columns.map(({ amount }) => amount)).toEqual([30.1, 0, 68.2, 0]);
});

it("counts only the share of the person in their view", () => {
  const mine = summarizeTrip(dates, all, "mine", later)!;
  expect(mine.total).toBe(145.15);
  expect(mine.categories).toEqual([
    { name: "Transport", amount: 100 },
    { name: "Food", amount: 45.15 },
  ]);
  expect(mine.biggest.map(({ id }) => id)).toEqual([
    "flights",
    "lunch",
    "dinner",
  ]);
});

it("goes from the first to the last expense without dates", () => {
  expect(summarizeTrip({}, [lunch, dinner], "group", later)).toMatchObject({
    startsOn: "2026-06-10",
    endsOn: "2026-06-12",
    dayCount: 3,
    outside: 0,
  });
  expect(summarizeTrip({}, [], "group", later)).toBeNull();
});

it("averages the days so far while the trip is going on", () => {
  const on = (today: string) =>
    summarizeTrip(dates, [dinner], "group", today)!.perDay;
  expect(on("2026-06-11")).toBeCloseTo(30.1 / 2);
  expect(on("2026-06-01")).toBeCloseTo(30.1);
  expect(on(later)).toBeCloseTo(30.1 / 4);
});

it("notices expenses after the trip", () => {
  const toll = expense("toll", "2026-06-20", "Transport", 5);
  expect(summarizeTrip(dates, [toll], "group", later)).toMatchObject({
    outside: 5,
    hasLater: true,
    perDay: 0,
  });
});

it("shows long trips by week without losing the last days", () => {
  const long = summarizeTrip(
    { startsOn: "2026-06-01", endsOn: "2026-07-05" },
    [expense("end", "2026-07-05", "Food", 9)],
    "group",
    later,
  )!;
  expect(long.isWeekly).toBe(true);
  expect(long.columns).toHaveLength(5);
  expect(long.columns.at(-1)).toMatchObject({
    firstDay: "2026-06-29",
    lastDay: "2026-07-05",
    amount: 9,
  });
});

it("summarizes another trip the same way", () => {
  const porto = {
    id: "p",
    name: "Porto",
    startsOn: "2026-01-01",
    endsOn: "2026-01-04",
    mine: 100,
    mineDuring: 40,
    lastSpentOn: "2026-01-02",
  };
  expect(summarizeOtherTrip(porto, later)).toMatchObject({
    total: 100,
    dayCount: 4,
    perDay: 10,
  });
});

it("accepts trips from one day to one year", () => {
  expect(areTripDatesValid("2026-06-10", "2026-06-10")).toBe(true);
  expect(areTripDatesValid("2026-06-10", "2026-06-09")).toBe(false);
  expect(areTripDatesValid("2026-06-10", "")).toBe(false);
  expect(areTripDatesValid("2026-01-01", "2027-01-01")).toBe(true);
  expect(areTripDatesValid("2026-01-01", "2027-01-02")).toBe(false);
});
