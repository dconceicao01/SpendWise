const utcDate = (value: string) => new Date(`${value}T00:00:00Z`);

/** A short day, such as "27 Dec", with the year only when it is not this one. */
export function formatDay(value: string, language: string, today: string) {
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    ...(value.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(utcDate(value));
}

export function isCalendarMonth(period: {
  starts_on: string;
  ends_on: string;
}) {
  const start = utcDate(period.starts_on);
  const lastDay = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0);
  return (
    start.getUTCDate() === 1 && utcDate(period.ends_on).getTime() === lastDay
  );
}

/** A month, such as "December", with the year only when it is not this one. */
export function monthName(
  value: string,
  language: string,
  today: string,
  length: "long" | "short" = "long",
) {
  return new Intl.DateTimeFormat(language, {
    month: length,
    ...(value.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
    timeZone: "UTC",
  })
    .format(utcDate(value))
    .replace(".", "");
}

/** The month when the period is exactly one, or its first and last day. */
export function formatPeriod(
  period: { starts_on: string; ends_on: string },
  language: string,
) {
  const start = utcDate(period.starts_on);
  const end = utcDate(period.ends_on);
  if (isCalendarMonth(period)) {
    const month = new Intl.DateTimeFormat(language, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(start);
    return month.charAt(0).toLocaleUpperCase(language) + month.slice(1);
  }
  const day = new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${day.format(start)} – ${day.format(end)}`;
}
