/**
 * Calendar arithmetic on plain dates (no time of day, no time zone): the
 * difference between two dates, and a date plus or minus a duration. Dates
 * are counted as days in the proleptic Gregorian calendar, so daylight
 * saving never shifts a result by an hour.
 */

export interface PlainDate {
  year: number;
  month: number; // 1–12
  day: number;
}

const DAY_MS = 86_400_000;

/** Parse the value of an `<input type="date">` (YYYY-MM-DD). */
export function parsePlainDate(value: string): PlainDate | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 1) return null;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

export function toDateValue(date: PlainDate): string {
  return `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
}

export function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is this month's last. Not Date.UTC, which reads
  // years 0–99 as 1900–1999.
  return new Date(new Date(0).setUTCFullYear(year, month, 0)).getUTCDate();
}

/** Days since 1970-01-01. */
function epochDay(date: PlainDate): number {
  const ms = new Date(0).setUTCFullYear(date.year, date.month - 1, date.day);
  return Math.round(ms / DAY_MS);
}

function fromEpochDay(day: number): PlainDate {
  const date = new Date(day * DAY_MS);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(date: PlainDate): number {
  return (((epochDay(date) + 4) % 7) + 7) % 7;
}

export interface DateDifference {
  /** True when the end date is before the start date. */
  negative: boolean;
  /** The parts below are sizes; `negative` gives their direction. */
  years: number;
  months: number;
  days: number;
  totalDays: number;
  weeks: number;
  /** Days left over after whole weeks. */
  weekDays: number;
  /** Monday to Friday; public holidays are not known. */
  businessDays: number;
}

/**
 * The difference from `start` to `end`, counted from the start date in the
 * direction of the end date: whole months first (clamping to shorter
 * months, as shiftDate does), then days. 31 Jan to 1 Mar is 1 month and
 * 1 day; 28 Feb back to 31 Jan is 28 days, because one month back from
 * 28 Feb is 28 Jan, already past the end.
 *
 * The days counted run from the start date up to, not including, the end
 * date. With `includeEnd` the end date is counted too, as when counting the
 * days of a booking or a leave: the range then ends a day further on, before
 * months are counted, so 1 to 31 January inclusive is 1 month.
 */
export function dateDifference(
  start: PlainDate,
  end: PlainDate,
  includeEnd = false,
): DateDifference {
  const startDay = epochDay(start);
  const negative = epochDay(end) < startDay;
  const step = negative ? -1 : 1;
  // The day just past the last one counted, in the difference's direction.
  const limitDay = epochDay(end) + (includeEnd ? step : 0);
  const limit = fromEpochDay(limitDay);

  let wholeMonths =
    (limit.year - start.year) * 12 + (limit.month - start.month);
  const overshoots = (months: number) => {
    const day = epochDay(shiftDate(start, months, "months").date);
    return negative ? day < limitDay : day > limitDay;
  };
  if (wholeMonths !== 0 && overshoots(wholeMonths)) wholeMonths -= step;
  const anchor = epochDay(shiftDate(start, wholeMonths, "months").date);
  const months = Math.abs(wholeMonths);

  const totalDays = Math.abs(limitDay - startDay);
  // Forwards the days counted are start … limit − 1; backwards they are
  // limit + 1 … start, the start date always among them.
  const firstCounted = negative ? limitDay + 1 : startDay;
  return {
    negative,
    years: Math.floor(months / 12),
    months: months % 12,
    days: Math.abs(limitDay - anchor),
    totalDays,
    weeks: Math.floor(totalDays / 7),
    weekDays: totalDays % 7,
    businessDays: businessDaysFrom(fromEpochDay(firstCounted), totalDays),
  };
}

/** Weekdays among `count` consecutive days starting at `from`. */
function businessDaysFrom(from: PlainDate, count: number): number {
  const fullWeeks = Math.floor(count / 7);
  let business = fullWeeks * 5;
  const first = weekday(from);
  for (let i = 0; i < count % 7; i++) {
    const day = (first + i) % 7;
    if (day !== 0 && day !== 6) business += 1;
  }
  return business;
}

export type DurationUnit = "days" | "weeks" | "months" | "years";

export interface ShiftResult {
  date: PlainDate;
  /** True when the day was moved back to the end of a shorter month. */
  clamped: boolean;
}

/**
 * `date` plus `amount` units (negative to subtract). Months and years keep
 * the day of the month where they can; 31 January plus one month is the last
 * day of February, as calendars and spreadsheets count it.
 */
export function shiftDate(
  date: PlainDate,
  amount: number,
  unit: DurationUnit,
): ShiftResult {
  if (unit === "days" || unit === "weeks") {
    const days = unit === "weeks" ? amount * 7 : amount;
    return { date: fromEpochDay(epochDay(date) + days), clamped: false };
  }
  const totalMonths =
    date.year * 12 +
    (date.month - 1) +
    (unit === "years" ? amount * 12 : amount);
  const year = Math.floor(totalMonths / 12);
  const month = totalMonths - year * 12 + 1;
  const last = daysInMonth(year, month);
  return {
    date: { year, month, day: Math.min(date.day, last) },
    clamped: date.day > last,
  };
}

/** "Sunday, 13 December 2026". */
export function formatLongDate(date: PlainDate): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(0).setUTCFullYear(date.year, date.month - 1, date.day));
}

/** "2 years, 3 months and 4 days"; zero parts are left out. */
export function describeDifference(diff: DateDifference): string {
  const parts = [
    [diff.years, "year"],
    [diff.months, "month"],
    [diff.days, "day"],
  ]
    .filter(([n]) => n !== 0)
    .map(([n, word]) => `${n} ${word}${n === 1 ? "" : "s"}`);
  if (parts.length === 0) return "0 days";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
