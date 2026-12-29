const DAY = 86_400_000;
const parse = (day: string) => Date.parse(`${day}T00:00:00Z`);

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function addDays(day: string, count: number) {
  return new Date(parse(day) + count * DAY).toISOString().slice(0, 10);
}
/** How many days there are from one day to another, counting both. */
export function countDays(first: string, last: string) {
  return Math.round((parse(last) - parse(first)) / DAY) + 1;
}
/** The same limits as the database. Both days are needed. */
export function areTripDatesValid(startsOn: string, endsOn: string) {
  if (Number.isNaN(parse(startsOn)) || Number.isNaN(parse(endsOn)))
    return false;
  const days = countDays(startsOn, endsOn);
  return days >= 1 && days <= 366;
}
