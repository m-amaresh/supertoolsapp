import { describe, expect, it } from "vitest";
import {
  currentZoneName,
  dayDifference,
  formatOffset,
  formatWallDate,
  formatWallTime,
  listTimeZones,
  offsetMinutes,
  offsetSeconds,
  parseWallTime,
  resolveWallTime,
  timeInZone,
  toInputValue,
  wallTimeAt,
  zoneAliases,
  zoneLabel,
  zoneParts,
} from "./timezone";

const wall = (value: string) => {
  const parsed = parseWallTime(value);
  if (!parsed) throw new Error(value);
  return parsed;
};

describe("parsing", () => {
  it("reads datetime-local values and rejects impossible dates", () => {
    expect(parseWallTime("2026-03-08T02:30")).toEqual({
      year: 2026,
      month: 3,
      day: 8,
      hour: 2,
      minute: 30,
    });
    expect(parseWallTime("2026-02-30T10:00")).toBeNull();
    expect(parseWallTime("2026-01-01T24:00")).toBeNull();
    expect(parseWallTime("")).toBeNull();
    expect(toInputValue(wall("2026-03-08T02:30"))).toBe("2026-03-08T02:30");
  });
});

describe("offsets", () => {
  it("follows daylight saving", () => {
    const winter = Date.UTC(2026, 0, 15, 12);
    const summer = Date.UTC(2026, 6, 15, 12);
    expect(offsetMinutes(winter, "America/New_York")).toBe(-300);
    expect(offsetMinutes(summer, "America/New_York")).toBe(-240);
    expect(offsetMinutes(winter, "Asia/Kolkata")).toBe(330);
    expect(offsetMinutes(summer, "Australia/Sydney")).toBe(600);
    expect(offsetMinutes(winter, "Australia/Sydney")).toBe(660);
    expect(offsetMinutes(winter, "UTC")).toBe(0);
    expect(formatOffset(330 * 60)).toBe("+05:30");
    expect(formatOffset(-240 * 60)).toBe("-04:00");
    expect(formatOffset(0)).toBe("+00:00");
    expect(formatOffset(561)).toBe("+00:09:21");
  });

  it("keeps the seconds of local mean time", () => {
    // Paris kept Paris Mean Time, 9 min 21 s ahead of UTC, until 1911.
    const noon = Date.UTC(1900, 5, 1, 12);
    expect(offsetSeconds(noon, "Europe/Paris")).toBe(561);
    const result = resolveWallTime(wall("1900-06-01T12:00"), "Europe/Paris");
    expect(result).toEqual({
      instant: Date.UTC(1900, 5, 1, 11, 50, 39),
      status: "exact",
    });
  });
});

describe("early years", () => {
  it("reads years 1 to 99 as themselves, not 1901 to 1999", () => {
    expect(parseWallTime("0099-01-01T00:00")).toEqual({
      year: 99,
      month: 1,
      day: 1,
      hour: 0,
      minute: 0,
    });
    expect(parseWallTime("0000-01-01T00:00")).toBeNull();
  });

  it("converts across the start of a year in the first century", () => {
    const source = wall("0100-01-01T00:00");
    const { instant } = resolveWallTime(source, "UTC");
    const newYork = timeInZone(instant, "America/New_York", source);
    // New York's local mean time, 4 h 56 min 2 s behind UTC.
    expect(newYork.offset).toBe(-(4 * 3600 + 56 * 60 + 2));
    expect(newYork.wall).toMatchObject({ year: 99, month: 12, day: 31 });
    expect(newYork.dayShift).toBe(-1);
  });

  it("reads dates before year 1 as years 0, -1 ...", () => {
    const source = wall("0001-01-01T00:00");
    const { instant } = resolveWallTime(source, "UTC");
    const newYork = timeInZone(instant, "America/New_York", source);
    expect(newYork.wall).toMatchObject({ year: 0, month: 12, day: 31 });
    expect(newYork.dayShift).toBe(-1);
  });
});

describe("resolveWallTime", () => {
  it("converts an ordinary time", () => {
    const result = resolveWallTime(wall("2026-12-13T09:30"), "Asia/Kolkata");
    expect(result).toEqual({
      instant: Date.UTC(2026, 11, 13, 4, 0),
      status: "exact",
    });
  });

  it("moves a time skipped by the spring-forward jump past the jump", () => {
    // New York: 02:00 became 03:00 on 8 March 2026.
    const result = resolveWallTime(
      wall("2026-03-08T02:30"),
      "America/New_York",
    );
    expect(result.status).toBe("skipped");
    expect(wallTimeAt(result.instant, "America/New_York")).toMatchObject({
      hour: 3,
      minute: 30,
    });
  });

  it("finds clock changes in zones far ahead of UTC", () => {
    // Auckland: 03:00 NZDT became 02:00 NZST on 5 April 2026.
    expect(
      resolveWallTime(wall("2026-04-05T02:30"), "Pacific/Auckland"),
    ).toEqual({
      instant: Date.UTC(2026, 3, 4, 13, 30), // 02:30 NZDT, UTC+13
      status: "repeated",
    });
    // 02:00 NZST became 03:00 NZDT on 27 September 2026.
    const spring = resolveWallTime(
      wall("2026-09-27T02:30"),
      "Pacific/Auckland",
    );
    expect(spring.status).toBe("skipped");
    expect(wallTimeAt(spring.instant, "Pacific/Auckland")).toMatchObject({
      day: 27,
      hour: 3,
      minute: 30,
    });
  });

  it("moves forward through a skipped day", () => {
    // Samoa went from UTC−10 to UTC+14 at the end of 29 December 2011:
    // 30 December never happened there.
    const result = resolveWallTime(wall("2011-12-30T23:00"), "Pacific/Apia");
    expect(result.status).toBe("skipped");
    expect(wallTimeAt(result.instant, "Pacific/Apia")).toMatchObject({
      month: 12,
      day: 31,
      hour: 23,
    });
  });

  it("handles a half-hour clock change", () => {
    // Lord Howe Island goes back 30 minutes, from 02:00 to 01:30, on
    // 5 April 2026.
    expect(
      resolveWallTime(wall("2026-04-05T01:45"), "Australia/Lord_Howe"),
    ).toEqual({
      instant: Date.UTC(2026, 3, 4, 14, 45), // 01:45 at UTC+11
      status: "repeated",
    });
    const forward = resolveWallTime(
      wall("2026-10-04T02:15"),
      "Australia/Lord_Howe",
    );
    expect(forward.status).toBe("skipped");
    expect(wallTimeAt(forward.instant, "Australia/Lord_Howe")).toMatchObject({
      hour: 2,
      minute: 45,
    });
  });

  it("takes the first of a repeated time when clocks go back", () => {
    // New York: 01:00–02:00 happened twice on 1 November 2026.
    const result = resolveWallTime(
      wall("2026-11-01T01:30"),
      "America/New_York",
    );
    expect(result).toEqual({
      instant: Date.UTC(2026, 10, 1, 5, 30), // 01:30 EDT, UTC−4
      status: "repeated",
    });
  });
});

describe("timeInZone", () => {
  it("reports the wall time, offset and day shift elsewhere", () => {
    const source = wall("2026-12-13T09:30");
    const { instant } = resolveWallTime(source, "America/Los_Angeles");
    const tokyo = timeInZone(instant, "Asia/Tokyo", source);
    expect(tokyo.wall).toMatchObject({ day: 14, hour: 2, minute: 30 });
    expect(tokyo.dayShift).toBe(1);
    expect(tokyo.offset).toBe(540 * 60);
    const london = timeInZone(instant, "Europe/London", source);
    expect(london.wall).toMatchObject({ day: 13, hour: 17 });
    expect(london.dayShift).toBe(0);
  });
});

describe("formatting and lists", () => {
  it("includes the local fixed-offset zone even when Intl omits it", () => {
    expect(listTimeZones("Etc/GMT+8")).toContain("Etc/GMT+8");
    expect(zoneLabel("Etc/GMT+8")).toBe("UTC-08:00");
    expect(zoneLabel("Etc/GMT-5")).toBe("UTC+05:00");
  });
  it("formats dates and times", () => {
    expect(formatWallDate(wall("2026-12-13T09:30"))).toBe("Sun, 13 Dec 2026");
    expect(formatWallTime(wall("2026-12-13T00:05"), false)).toBe("00:05");
    expect(formatWallTime(wall("2026-12-13T00:05"), true)).toBe("12:05 AM");
    expect(formatWallTime(wall("2026-12-13T13:45"), true)).toBe("1:45 PM");
    expect(
      dayDifference(wall("2026-12-31T23:00"), wall("2027-01-01T01:00")),
    ).toBe(1);
  });

  it("names the era before year 1 and keeps historical seconds", () => {
    // Midnight UTC on 1 January of year 1 is the evening before in New York.
    // (Date.UTC reads years 0–99 as 1900–1999, so set the year itself.)
    const start = new Date(0);
    start.setUTCFullYear(1, 0, 1);
    const ny = timeInZone(
      start.getTime(),
      "America/New_York",
      wall("0001-01-01T00:00"),
    );
    expect(formatWallDate(ny.wall)).toBe("Sun, 31 Dec 1 BC");
    // Paris kept local mean time, +00:09:21, until 1911.
    const paris = timeInZone(
      Date.UTC(1900, 5, 1, 11, 50, 39),
      "Europe/Paris",
      wall("1900-06-01T11:50"),
    );
    expect(formatWallTime(paris.wall, false)).toBe("12:00");
    const utc = timeInZone(
      Date.UTC(1900, 5, 1, 11, 50, 39),
      "UTC",
      wall("1900-06-01T11:50"),
    );
    expect(formatWallTime(utc.wall, false)).toBe("11:50:39");
    expect(formatWallTime(utc.wall, true)).toBe("11:50:39 AM");
  });

  it("lists zones with UTC and labels them by city", () => {
    const zones = listTimeZones();
    expect(zones).toContain("UTC");
    expect(zones).toContain("Asia/Kolkata");
    expect(zones).toContain("Europe/Kyiv");
    expect(zones).not.toContain("Asia/Calcutta");
    expect(zones).not.toContain("Europe/Kiev");
    expect(zoneLabel("America/New_York")).toBe("New York (America)");
    expect(zoneLabel("America/Argentina/Buenos_Aires")).toBe(
      "Buenos Aires (America/Argentina)",
    );
    expect(zoneLabel("UTC")).toBe("UTC");
    expect(zoneParts("America/Indiana/Knox")).toEqual({
      city: "Knox",
      region: "America/Indiana",
    });
    expect(zoneParts("UTC")).toEqual({ city: "UTC", region: null });
    expect(currentZoneName("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(currentZoneName("Asia/Tokyo")).toBe("Asia/Tokyo");
  });
});

it("preserves non-zero seconds when resolving a historical wall time", () => {
  const noon = Date.parse("1900-01-01T12:00:00Z");
  const paris = wallTimeAt(noon, "Europe/Paris");
  expect(paris.second).toBe(21);
  expect(resolveWallTime(paris, "Europe/Paris")).toEqual({
    instant: noon,
    status: "exact",
  });
});

describe("zoneAliases", () => {
  it("finds a fixed-offset zone by its IANA name", () => {
    expect(zoneAliases("Etc/GMT+8")).toEqual(["Etc/GMT+8", "GMT+8"]);
  });

  it("keeps the bare Etc and GMT for the visitor's own zone only", () => {
    // Firefox and Safari list every Etc/GMT zone; a shared alias would
    // jump to the first of them instead of the visitor's.
    expect(zoneAliases("Etc/GMT+8", "Etc/GMT+8")).toEqual([
      "Etc",
      "GMT",
      "Etc/GMT+8",
      "GMT+8",
    ]);
    expect(zoneAliases("Etc/GMT+1", "Etc/GMT+8")).not.toContain("GMT");
  });

  it("gives named zones no aliases", () => {
    expect(zoneAliases("Europe/London", "Europe/London")).toBeUndefined();
  });
});
