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

/** Every IANA zone the browser knows, under current names, plus UTC, sorted. */
export function listTimeZones(): string[] {
  const zones = new Set(
    Intl.supportedValuesOf("timeZone").map(currentZoneName),
  );
  zones.add("UTC");
  return [...zones].sort();
}

/** "America/New_York" -> { city: "New York", region: "America" }. */
export function zoneParts(zone: string): {
  city: string;
  region: string | null;
} {
  const parts = zone.split("/");
  if (parts.length === 1) return { city: zone, region: null };
  return {
    city: parts[parts.length - 1].replaceAll("_", " "),
    region: parts.slice(0, -1).join("/").replaceAll("_", " "),
  };
}

/** "America/New_York" -> "New York (America)"; "UTC" stays "UTC". */
export function zoneLabel(zone: string): string {
  const parts = zone.split("/");
  if (parts.length === 1) return zone;
  const city = parts[parts.length - 1].replaceAll("_", " ");
  return `${city} (${parts.slice(0, -1).join("/").replaceAll("_", " ")})`;
}

/** Parse the value of an `<input type="datetime-local">`. */
export function parseWallTime(value: string): WallTime | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day, hour, minute));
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

/** The wall time in `zone` at an instant. */
export function wallTimeAt(instant: number, zone: string): WallTime {
  const parts = Object.fromEntries(
    partsFormatter(zone)
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

function wallAsUtc(wall: WallTime): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
}

/** Minutes the zone is ahead of UTC at an instant. */
export function offsetMinutes(instant: number, zone: string): number {
  const wall = wallTimeAt(instant, zone);
  const seconds = new Date(instant).getUTCSeconds();
  return Math.round((wallAsUtc(wall) + seconds * 1000 - instant) / 60000);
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

/** The instant a wall time in `zone` refers to. */
export function resolveWallTime(wall: WallTime, zone: string): ResolvedInstant {
  const local = wallAsUtc(wall);
  // The offsets a few hours either side cover any transition in between.
  const before = offsetMinutes(local - 12 * 3_600_000, zone);
  const after = offsetMinutes(local + 12 * 3_600_000, zone);
  const candidates = [...new Set([before, after])]
    .map((offset) => local - offset * 60000)
    .filter((instant) => wallAsUtc(wallTimeAt(instant, zone)) === local)
    .sort((a, b) => a - b);
  if (candidates.length === 0) {
    // In a gap: read the wall time with the offset from before the jump.
    return { instant: local - before * 60000, status: "skipped" };
  }
  return {
    instant: candidates[0],
    status: candidates.length > 1 ? "repeated" : "exact",
  };
}

/** "+05:30", "-04:00", "+00:00". */
export function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

/** Whole days from one wall date to another (-1, 0, +1 ...). */
export function dayDifference(from: WallTime, to: WallTime): number {
  const a = Date.UTC(from.year, from.month - 1, from.day);
  const b = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((b - a) / 86_400_000);
}

export interface ZoneTime {
  zone: string;
  wall: WallTime;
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
    offset: offsetMinutes(instant, zone),
    dayShift: dayDifference(sourceWall, wall),
    abbreviation,
  };
}

/** "Sat 13 Dec 2026" for a wall date, independent of the viewer's zone. */
export function formatWallDate(wall: WallTime): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(wallAsUtc(wall));
}

/** "09:30" or "9:30 AM". */
export function formatWallTime(wall: WallTime, hour12: boolean): string {
  const minute = String(wall.minute).padStart(2, "0");
  if (!hour12) return `${String(wall.hour).padStart(2, "0")}:${minute}`;
  const suffix = wall.hour < 12 ? "AM" : "PM";
  const hour = wall.hour % 12 === 0 ? 12 : wall.hour % 12;
  return `${hour}:${minute} ${suffix}`;
}
