export interface CronResult {
  description: string;
  nextRuns: Date[];
  error: string | null;
}

export interface CronFields {
  minute: string;
  hour: string;
  dayOfMonth: string;
  month: string;
  dayOfWeek: string;
}

const MONTH_NAMES = [
  "",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** Three-letter names cron accepts (Vixie cron, cronie), case-insensitive. */
const MONTH_ABBREVIATIONS = MONTH_NAMES.map((name) =>
  name.slice(0, 3).toLowerCase(),
);
const DAY_ABBREVIATIONS = DAY_NAMES.map((name) =>
  name.slice(0, 3).toLowerCase(),
);

/**
 * Replaces names with their numbers ("MON-FRI" → "1-5", "jan,Jul" → "1,7").
 * Only a whole value or range end is a name: "JAN2", "1JAN" or a name after
 * "/" is left as written for parseField to refuse, never read as a month.
 */
function numberNames(field: string, names: string[]): string {
  return field
    .split(/([,/-])/)
    .map((token, i, tokens) => {
      if (!/^[a-z]+$/i.test(token) || tokens[i - 1] === "/") return token;
      const index = names.indexOf(token.toLowerCase());
      return index > 0 || (index === 0 && names[0] !== "")
        ? String(index)
        : token;
    })
    .join("");
}

/** The standard macros and the five fields each stands for. */
const MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

type Fields = { ok: true; fields: CronFields } | { ok: false; error: string };

/**
 * The five fields of an expression, with macros expanded and names turned
 * into numbers, each checked; or what is wrong with it.
 */
function readFields(expression: string): Fields {
  let text = expression.trim();
  if (text.startsWith("@")) {
    const macro = text.toLowerCase();
    if (macro === "@reboot") {
      return {
        ok: false,
        error:
          "@reboot runs once when cron starts, not on a schedule, so it has no next runs.",
      };
    }
    if (!MACROS[macro]) {
      return {
        ok: false,
        error: `Unknown macro ${text}. Use @yearly, @annually, @monthly, @weekly, @daily, @midnight or @hourly.`,
      };
    }
    text = MACROS[macro];
  }
  const parts = text.split(/\s+/);
  if (parts.length !== 5) {
    return {
      ok: false,
      error: `Expected 5 fields (minute hour day month weekday), got ${parts.length}`,
    };
  }
  const fields: CronFields = {
    minute: parts[0],
    hour: parts[1],
    dayOfMonth: parts[2],
    month: numberNames(parts[3], MONTH_ABBREVIATIONS),
    dayOfWeek: numberNames(parts[4], DAY_ABBREVIATIONS),
  };
  const checks: [string, number, number, string][] = [
    [fields.minute, 0, 59, "minute"],
    [fields.hour, 0, 23, "hour"],
    [fields.dayOfMonth, 1, 31, "day-of-month"],
    [fields.month, 1, 12, "month"],
    [fields.dayOfWeek, 0, 7, "day-of-week"],
  ];
  for (const [field, min, max, name] of checks) {
    if (!parseField(field, min, max)) {
      return { ok: false, error: `Invalid ${name} field` };
    }
  }
  return { ok: true, fields };
}

/** The builder's five fields as one expression, in cron order. */
export function cronExpression(fields: CronFields): string {
  return [
    fields.minute,
    fields.hour,
    fields.dayOfMonth,
    fields.month,
    fields.dayOfWeek,
  ].join(" ");
}

/**
 * The five fields of a valid expression, macros expanded and names as
 * numbers, for the builder to show; null when the expression is invalid.
 */
export function cronFields(expression: string): CronFields | null {
  const read = readFields(expression);
  return read.ok ? read.fields : null;
}

// Parse a single cron field (e.g. "1,3-5", "*/15", "*") into a sorted list
// of matching values. Returns null if the field is invalid.
function parseField(
  field: string,
  min: number,
  max: number,
  normalize?: (value: number) => number,
): number[] | null {
  const values = new Set<number>();

  for (const part of field.split(",")) {
    const stepMatch = part.match(/^(.+)\/(\d+)$/);
    let range: string;
    let step = 1;

    if (stepMatch) {
      range = stepMatch[1];
      step = Number.parseInt(stepMatch[2], 10);
      if (step < 1) return null;
    } else {
      range = part;
    }

    if (range === "*") {
      for (let i = min; i <= max; i += step) {
        values.add(normalize ? normalize(i) : i);
      }
    } else {
      const rangeMatch = range.match(/^(\d+)-(\d+)$/);
      if (rangeMatch) {
        const start = Number.parseInt(rangeMatch[1], 10);
        const end = Number.parseInt(rangeMatch[2], 10);
        if (start < min || end > max || start > end) return null;
        for (let i = start; i <= end; i += step) {
          values.add(normalize ? normalize(i) : i);
        }
      } else {
        if (!/^\d+$/.test(range)) return null;
        const val = Number.parseInt(range, 10);
        if (val < min || val > max) return null;
        // "N/step" means N through the field's maximum (cronie); without a
        // step it is just N.
        const last = stepMatch ? max : val;
        for (let i = val; i <= last; i += step) {
          values.add(normalize ? normalize(i) : i);
        }
      }
    }
  }

  return [...values].sort((a, b) => a - b);
}

function normalizeDayOfWeek(value: number): number {
  return value === 7 ? 0 : value;
}

function describeField(
  field: string,
  names: string[] | null,
  unit: string,
  normalize?: (value: number) => number,
): string {
  if (field === "*") return `every ${unit}`;

  const label = (raw: string) => {
    if (!names) return raw;
    const value = Number.parseInt(raw, 10);
    return names[normalize ? normalize(value) : value] || raw;
  };

  const parts = field.split(",").map((part) => {
    const [range, step] = part.split("/");
    const rangeMatch = range.match(/^(\d+)-(\d+)$/);
    const base = rangeMatch
      ? `${label(rangeMatch[1])} through ${label(rangeMatch[2])}`
      : label(range);
    if (step === undefined) return base;

    const every = step === "1" ? `every ${unit}` : `every ${step} ${unit}s`;
    if (range === "*") return every;
    // Numeric fields read better with the unit: "from minute 5 through 30".
    const from = names ? base : `${unit} ${base}`;
    return rangeMatch ? `${every} from ${from}` : `${every} from ${from} on`;
  });

  return parts.join(", ");
}

/**
 * Whether a stepped part of the field starts again at each new hour, day,
 * month, year or week, so its runs are not evenly spaced: a step of 45 in
 * minutes runs at :00 and :45. `span` is how many values the field cycles,
 * or 0 when that varies (days of the month).
 */
function stepRestarts(field: string, span: number, min: number): boolean {
  return field.split(",").some((part) => {
    const match = part.match(/^(\*|\d+)\/(\d+)$/);
    if (!match) return false;
    const step = Number.parseInt(match[2], 10);
    // "N/step" runs from N to the maximum, then from N again: even only when
    // N is the first value of a step from the field's minimum.
    const offset = match[1] === "*" ? 0 : Number.parseInt(match[1], 10) - min;
    return step > 1 && (span === 0 || span % step !== 0 || offset >= step);
  });
}

const restarting = (
  field: string,
  span: number,
  min: number,
  period: string,
) => (stepRestarts(field, span, min) ? `, restarting each ${period}` : "");

function buildDescription(fields: CronFields): string {
  const parts: string[] = [];

  if (fields.minute === "*" && fields.hour === "*") {
    parts.push("Every minute");
  } else if (fields.minute.match(/^\*\/\d+$/) && fields.hour === "*") {
    parts.push(
      `Every ${fields.minute.split("/")[1]} minutes${restarting(fields.minute, 60, 0, "hour")}`,
    );
  } else if (fields.hour.match(/^\*\/\d+$/) && fields.minute === "0") {
    parts.push(
      `Every ${fields.hour.split("/")[1]} hours${restarting(fields.hour, 24, 0, "day")}`,
    );
  } else if (fields.minute !== "*" && fields.hour !== "*") {
    const hourDesc = describeField(fields.hour, null, "hour");
    const minDesc = fields.minute.padStart(2, "0");
    if (
      !fields.hour.includes(",") &&
      !fields.hour.includes("-") &&
      !fields.hour.includes("/") &&
      !fields.minute.includes(",") &&
      !fields.minute.includes("-") &&
      !fields.minute.includes("/")
    ) {
      parts.push(
        `At ${fields.hour.padStart(2, "0")}:${fields.minute.padStart(2, "0")}`,
      );
    } else {
      // A stepped hour or minute starts again each day or hour, so say so
      // ("past every 5 hours" runs at 20:15 and then 00:15).
      parts.push(
        `At minute ${minDesc} past ${hourDesc}` +
          restarting(fields.hour, 24, 0, "day") +
          restarting(fields.minute, 60, 0, "hour"),
      );
    }
  } else if (fields.minute.includes("/")) {
    const minuteDesc = describeField(fields.minute, null, "minute");
    parts.push(
      minuteDesc[0].toUpperCase() +
        minuteDesc.slice(1) +
        (fields.hour === "*" ? restarting(fields.minute, 60, 0, "hour") : ""),
    );
  } else if (fields.minute !== "*") {
    parts.push(`At minute ${describeField(fields.minute, null, "minute")}`);
  } else {
    parts.push(
      `Every minute during ${describeField(fields.hour, null, "hour")}`,
    );
  }

  // Stepped fields describe themselves ("every 2 months from January
  // through November"); plain ones need a preposition.
  let dayOfMonthDesc: string | null = null;
  if (fields.dayOfMonth !== "*") {
    const desc = describeField(fields.dayOfMonth, null, "day");
    dayOfMonthDesc =
      (fields.dayOfMonth.includes("/")
        ? `${desc} of the month`
        : `on day ${desc} of the month`) +
      restarting(fields.dayOfMonth, 0, 1, "month");
  }

  let monthDesc: string | null = null;
  if (fields.month !== "*") {
    const desc = describeField(fields.month, MONTH_NAMES, "month");
    monthDesc =
      (fields.month.includes("/") ? desc : `in ${desc}`) +
      restarting(fields.month, 12, 1, "year");
  }

  let dayOfWeekDesc: string | null = null;
  if (fields.dayOfWeek !== "*") {
    const desc = describeField(
      fields.dayOfWeek,
      DAY_NAMES,
      "day",
      normalizeDayOfWeek,
    );
    dayOfWeekDesc =
      (fields.dayOfWeek.includes("/") ? desc : `on ${desc}`) +
      restarting(fields.dayOfWeek, 7, 0, "week");
  }

  // When both day fields are restricted, a day matching either one runs
  // (see getNextRuns), so say "or" rather than listing them as if both held.
  const eitherDay =
    dayOfMonthDesc !== null &&
    dayOfWeekDesc !== null &&
    !fields.dayOfMonth.startsWith("*") &&
    !fields.dayOfWeek.startsWith("*");
  if (eitherDay) {
    parts.push(`${dayOfMonthDesc} or ${dayOfWeekDesc}`);
    if (monthDesc) parts.push(monthDesc);
  } else {
    for (const desc of [dayOfMonthDesc, monthDesc, dayOfWeekDesc]) {
      if (desc) parts.push(desc);
    }
  }

  return parts.join(", ");
}

// Walk forward from now to find the next `count` matching times.
// Skips non-matching months/days/hours in bulk to avoid iterating minute-by-minute.
// Day matching follows Vixie cron and cronie: when both day fields are
// restricted, either may match (OR). A field whose text starts with "*"
// (including "*/2") counts as unrestricted, and then both must match (AND).
function getNextRuns(
  fields: CronFields,
  count: number,
  now: Date,
): Date[] | null {
  const minutes = parseField(fields.minute, 0, 59);
  const hours = parseField(fields.hour, 0, 23);
  const daysOfMonth = parseField(fields.dayOfMonth, 1, 31);
  const months = parseField(fields.month, 1, 12);
  const daysOfWeek = parseField(fields.dayOfWeek, 0, 7, normalizeDayOfWeek);

  if (!minutes || !hours || !daysOfMonth || !months || !daysOfWeek) {
    return null;
  }

  const monthSet = new Set(months);
  const domSet = new Set(daysOfMonth);
  const dowSet = new Set(daysOfWeek);
  const hourSet = new Set(hours);
  const minuteSet = new Set(minutes);
  const eitherDayFieldStarred =
    fields.dayOfMonth.startsWith("*") || fields.dayOfWeek.startsWith("*");

  const runs: Date[] = [];
  const candidate = new Date(now);
  candidate.setSeconds(0, 0);
  candidate.setMinutes(candidate.getMinutes() + 1);

  // Search up to 4 years ahead (covers leap-year schedules)
  const end = new Date(now);
  end.setFullYear(end.getFullYear() + 4);

  while (runs.length < count && candidate < end) {
    if (!monthSet.has(candidate.getMonth() + 1)) {
      candidate.setMonth(candidate.getMonth() + 1, 1);
      candidate.setHours(0, 0, 0, 0);
      continue;
    }

    const dayOfMonthMatch = domSet.has(candidate.getDate());
    const dayOfWeekMatch = dowSet.has(candidate.getDay());
    const dayMatches = eitherDayFieldStarred
      ? dayOfMonthMatch && dayOfWeekMatch
      : dayOfMonthMatch || dayOfWeekMatch;

    if (!dayMatches) {
      candidate.setDate(candidate.getDate() + 1);
      candidate.setHours(0, 0, 0, 0);
      continue;
    }

    if (!hourSet.has(candidate.getHours())) {
      candidate.setHours(candidate.getHours() + 1, 0, 0, 0);
      continue;
    }

    if (!minuteSet.has(candidate.getMinutes())) {
      candidate.setMinutes(candidate.getMinutes() + 1, 0, 0);
      continue;
    }

    runs.push(new Date(candidate));
    candidate.setMinutes(candidate.getMinutes() + 1);
  }

  return runs;
}

/** `now` is when the next runs are counted from; tests pass a fixed one. */
export function parseCron(expression: string, now = new Date()): CronResult {
  if (!expression.trim()) {
    return { description: "", nextRuns: [], error: null };
  }
  const read = readFields(expression);
  if (!read.ok) {
    return { description: "", nextRuns: [], error: read.error };
  }
  const description = buildDescription(read.fields);
  const nextRuns = getNextRuns(read.fields, 5, now) || [];
  return { description, nextRuns, error: null };
}

export interface CronPreset {
  name: string;
  expression: string;
}

export const cronPresets: CronPreset[] = [
  { name: "Every minute", expression: "* * * * *" },
  { name: "Every hour", expression: "0 * * * *" },
  { name: "Every day at midnight", expression: "0 0 * * *" },
  { name: "Every Monday at 9 AM", expression: "0 9 * * 1" },
  { name: "Every weekday at 8 AM", expression: "0 8 * * 1-5" },
  { name: "Every 15 minutes", expression: "*/15 * * * *" },
  { name: "1st of every month", expression: "0 0 1 * *" },
  { name: "Every Sunday at noon", expression: "0 12 * * 0" },
];
