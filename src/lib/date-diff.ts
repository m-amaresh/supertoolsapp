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
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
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
 * The difference from `start` to `end`. With `includeEnd`, the end date
 * itself is counted, as when counting the days of a booking or a leave.
 */
export function dateDifference(
  start: PlainDate,
  end: PlainDate,
  includeEnd = false,
): DateDifference {
  const negative = epochDay(end) < epochDay(start);
  const [from, to] = negative ? [end, start] : [start, end];

  // Whole months first: step the start forward month by month (clamping to
  // shorter months, as shiftDate does) while it stays on or before the end,
  // then count the days that remain. 31 Jan to 1 Mar is 1 month and 1 day.
  let wholeMonths = (to.year - from.year) * 12 + (to.month - from.month);
  if (epochDay(shiftDate(from, wholeMonths, "months").date) > epochDay(to)) {
    wholeMonths -= 1;
  }
  const anchor = shiftDate(from, wholeMonths, "months").date;
  const years = Math.floor(wholeMonths / 12);
  const months = wholeMonths % 12;
  const days = epochDay(to) - epochDay(anchor);

  const extra = includeEnd ? 1 : 0;
  const totalDays = epochDay(to) - epochDay(from) + extra;
  return {
    negative,
    years,
    months,
    days: days + extra,
    totalDays,
    weeks: Math.floor(totalDays / 7),
    weekDays: totalDays % 7,
    businessDays: businessDaysFrom(from, totalDays),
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
