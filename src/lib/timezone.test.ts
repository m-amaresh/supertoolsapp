import { describe, expect, it } from "vitest";
import {
  currentZoneName,
  dayDifference,
  formatOffset,
  formatWallDate,
  formatWallTime,
  listTimeZones,
  offsetMinutes,
  parseWallTime,
  resolveWallTime,
  timeInZone,
  toInputValue,
  wallTimeAt,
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
    expect(formatOffset(330)).toBe("+05:30");
    expect(formatOffset(-240)).toBe("-04:00");
    expect(formatOffset(0)).toBe("+00:00");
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
    expect(tokyo.offset).toBe(540);
    const london = timeInZone(instant, "Europe/London", source);
    expect(london.wall).toMatchObject({ day: 13, hour: 17 });
    expect(london.dayShift).toBe(0);
  });
});

describe("formatting and lists", () => {
  it("formats dates and times", () => {
    expect(formatWallDate(wall("2026-12-13T09:30"))).toBe("Sun, 13 Dec 2026");
    expect(formatWallTime(wall("2026-12-13T00:05"), false)).toBe("00:05");
    expect(formatWallTime(wall("2026-12-13T00:05"), true)).toBe("12:05 AM");
    expect(formatWallTime(wall("2026-12-13T13:45"), true)).toBe("1:45 PM");
    expect(
      dayDifference(wall("2026-12-31T23:00"), wall("2027-01-01T01:00")),
    ).toBe(1);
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
