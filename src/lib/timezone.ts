/**
 * Convert a wall-clock time in one time zone to the same moment elsewhere,
 * using the browser's own time-zone database (Intl), so daylight-saving rules
 * are as current as the browser.
 */

export interface WallTime {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  /** Only where a historical offset leaves the time between minutes. */
  second?: number;
}

/**
 * Zones the browser still lists under a city's old name (Unicode's data keeps
 * them for stability). Browsers accept the current names, so offer those.
 */
const RENAMED_ZONES: Readonly<Record<string, string>> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "America/Godthab": "America/Nuuk",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Africa/Asmera": "Africa/Asmara",
};

/** A zone under its current name. */
export function currentZoneName(zone: string): string {
  return RENAMED_ZONES[zone] ?? zone;
}

/** Zones enumerated by Intl, plus UTC and the local zone, under current names. */
export function listTimeZones(local?: string): string[] {
  const zones = new Set(
    Intl.supportedValuesOf("timeZone").map(currentZoneName),
  );
  // Fixed-offset zones may resolve locally but be absent from supportedValuesOf.
  if (local) zones.add(currentZoneName(local));
  zones.add("UTC");
  return [...zones].sort();
}

/** "America/New_York" -> { city: "New York", region: "America" }. */
export function zoneParts(zone: string): {
  city: string;
  region: string | null;
} {
  // IANA Etc/GMT names use the POSIX sign, opposite the displayed UTC offset.
  const fixed = /^Etc\/GMT([+-]\d{1,2})$/.exec(zone);
  if (fixed)
    return {
      city: `UTC${formatOffset(-Number(fixed[1]) * 3600)}`,
      region: null,
    };
  const parts = zone.split("/");
  if (parts.length === 1) return { city: zone, region: null };
  return {
    city: parts[parts.length - 1].replaceAll("_", " "),
    region: parts.slice(0, -1).join("/").replaceAll("_", " "),
  };
}

/**
 * Fixed offsets display a UTC label, so keep keyboard lookup by IANA name
 * ("Etc/GMT+8", "GMT+8"). The bare "Etc" and "GMT" find the visitor's own
 * zone only: Firefox and Safari list every Etc/GMT zone, and a shared alias
 * would jump to the first of them (Etc/GMT+1) instead.
 */
export function zoneAliases(
  zone: string,
  localZone?: string,
): string[] | undefined {
  if (!zone.startsWith("Etc/GMT")) return undefined;
  const exact = [zone, zone.slice(4)];
  return zone === localZone ? ["Etc", "GMT", ...exact] : exact;
}

/** "America/New_York" -> "New York (America)"; "UTC" stays "UTC". */
export function zoneLabel(zone: string): string {
  const { city, region } = zoneParts(zone);
  return region ? `${city} (${region})` : city;
}

/**
 * Milliseconds since the epoch for a UTC date and time. `Date.UTC` reads
 * years 0–99 as 1900–1999, so the year is set separately.
 */
function utcMs(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return date.getTime();
}

/** Parse the value of an `<input type="datetime-local">` (years 1 to 9999). */
export function parseWallTime(value: string): WallTime | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  if (year < 1) return null;
  const probe = new Date(utcMs(year, month, day, hour, minute));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }
  return { year, month, day, hour, minute };
}

/** Format a wall time as a `datetime-local` value. */
export function toInputValue(wall: WallTime): string {
  const pad = (n: number, width = 2) => String(n).padStart(width, "0");
  return `${pad(wall.year, 4)}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}`;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(zone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      era: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(zone, formatter);
  }
  return formatter;
}

/** The wall time in `zone` at an instant, with its seconds. */
function wallClockAt(
  instant: number,
  zone: string,
): WallTime & { second: number } {
  const parts = Object.fromEntries(
    partsFormatter(zone)
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  // Gregorian years before 1 are written "1 BC", "2 BC"...: year 0, -1.
  const year = Number(parts.year);
  return {
    year: parts.era === "BC" || parts.era === "B" ? 1 - year : year,
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** The wall time in `zone` at an instant, with seconds if it has any. */
export function wallTimeAt(instant: number, zone: string): WallTime {
  const { year, month, day, hour, minute, second } = wallClockAt(instant, zone);
  return second
    ? { year, month, day, hour, minute, second }
    : { year, month, day, hour, minute };
}

function wallAsUtc(wall: WallTime): number {
  return utcMs(
    wall.year,
    wall.month,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second ?? 0,
  );
}

/**
 * Seconds the zone is ahead of UTC at an instant. Whole seconds, because
 * local mean time before standard zones was not whole minutes (Paris was
 * +00:09:21 until 1911).
 */
export function offsetSeconds(instant: number, zone: string): number {
  const wall = wallClockAt(instant, zone);
  const local = wallAsUtc(wall);
  // The instant's own milliseconds are not part of any wall time.
  return Math.round(
    (local - (instant - (((instant % 1000) + 1000) % 1000))) / 1000,
  );
}

/** Minutes the zone is ahead of UTC at an instant, rounded. */
export function offsetMinutes(instant: number, zone: string): number {
  return Math.round(offsetSeconds(instant, zone) / 60);
}

export type ResolvedInstant = {
  instant: number;
  /**
   * "skipped": the time does not exist (clocks jumped forward), and the
   * instant is the same length of time after the jump.
   * "repeated": the time happens twice (clocks went back), and the instant is
   * the first of the two.
   */
  status: "exact" | "skipped" | "repeated";
};

const HOUR = 3_600_000;

/**
 * How far either side of a wall time the zone's offsets are sampled. The
 * instant is the wall time minus an offset of −12 to +14 hours, and a clock
 * change can move the date by a whole day (Samoa skipped 30 December 2011),
 * so 48 hours covers every offset the instant could have.
 */
const SAMPLE_SPAN = 48 * HOUR;
/** Sampling step: far shorter than the time between two clock changes. */
const SAMPLE_STEP = 3 * HOUR;

/** The instant a wall time in `zone` refers to. */
export function resolveWallTime(wall: WallTime, zone: string): ResolvedInstant {
  const local = wallAsUtc(wall);
  const samples: { at: number; offset: number }[] = [];
  for (
    let at = local - SAMPLE_SPAN;
    at <= local + SAMPLE_SPAN;
    at += SAMPLE_STEP
  ) {
    samples.push({ at, offset: offsetSeconds(at, zone) * 1000 });
  }
  // Every offset in use near this time gives a candidate instant; keep those
  // that really show this wall time.
  const candidates = [...new Set(samples.map((sample) => sample.offset))]
    .map((offset) => local - offset)
    .filter((instant) => {
      const shown = wallClockAt(instant, zone);
      return wallAsUtc(shown) === local;
    })
    .sort((a, b) => a - b);
  if (candidates.length > 0) {
    return {
      instant: candidates[0],
      status: candidates.length > 1 ? "repeated" : "exact",
    };
  }
  // In a gap: read the wall time with the offset from before the jump, so it
  // lands the same length of time after the jump. The jump is where the
  // offset rises between two samples while the wall time falls inside the
  // hours it skipped.
  for (let index = 1; index < samples.length; index++) {
    const before = samples[index - 1];
    const after = samples[index];
    if (after.offset <= before.offset) continue;
    // The skipped wall times start at the jump plus the old offset.
    if (local - before.offset > before.at && local - after.offset < after.at) {
      return { instant: local - before.offset, status: "skipped" };
    }
  }
  const nearest = samples[Math.floor(samples.length / 2)];
  return { instant: local - nearest.offset, status: "skipped" };
}

/** "+05:30", "-04:00", "+00:00"; seconds only when there are any, "+00:09:21". */
export function formatOffset(seconds: number): string {
  const sign = seconds < 0 ? "-" : "+";
  const abs = Math.abs(seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hm = `${sign}${pad(Math.floor(abs / 3600))}:${pad(Math.floor(abs / 60) % 60)}`;
  return abs % 60 === 0 ? hm : `${hm}:${pad(abs % 60)}`;
}

/** Whole days from one wall date to another (-1, 0, +1 ...). */
export function dayDifference(from: WallTime, to: WallTime): number {
  const a = utcMs(from.year, from.month, from.day);
  const b = utcMs(to.year, to.month, to.day);
  return Math.round((b - a) / 86_400_000);
}

export interface ZoneTime {
  zone: string;
  wall: WallTime;
  /** Seconds ahead of UTC. */
  offset: number;
  /** Days ahead of (positive) or behind the source date. */
  dayShift: number;
  /** The zone's own abbreviation where one exists, e.g. "EST". */
  abbreviation: string;
}

export function timeInZone(
  instant: number,
  zone: string,
  sourceWall: WallTime,
): ZoneTime {
  const wall = wallTimeAt(instant, zone);
  const abbreviation =
    new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
      .formatToParts(instant)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  return {
    zone,
    wall,
    offset: offsetSeconds(instant, zone),
    dayShift: dayDifference(sourceWall, wall),
    abbreviation,
  };
}

/**
 * "Sat 13 Dec 2026" for a wall date, independent of the viewer's zone. A
 * date before year 1 carries its era ("Sun 31 Dec 1 BC"), which would
 * otherwise read as the year 1 AD.
 */
export function formatWallDate(wall: WallTime): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    era: wall.year < 1 ? "short" : undefined,
  }).format(wallAsUtc(wall));
}

/**
 * "09:30" or "9:30 AM", with seconds when there are any: historical offsets
 * such as Paris's +00:09:21 in 1900 put a wall time between minutes.
 */
export function formatWallTime(wall: WallTime, hour12: boolean): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const minute = `${pad(wall.minute)}${wall.second ? `:${pad(wall.second)}` : ""}`;
  if (!hour12) return `${pad(wall.hour)}:${minute}`;
  const suffix = wall.hour < 12 ? "AM" : "PM";
  const hour = wall.hour % 12 === 0 ? 12 : wall.hour % 12;
  return `${hour}:${minute} ${suffix}`;
}
