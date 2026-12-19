import { describe, expect, it } from "vitest";
import { formatTimestamp, parseTimestamp } from "./timestamp";

describe("parseTimestamp", () => {
  it.each(["1.5", "-1.5", "+1.5", ".5", "1.", "1700000000.5"])(
    "rejects %s before calendar parsing",
    (value) => {
      expect(parseTimestamp(value)).toBeNull();
    },
  );

  it("reads bare numbers as seconds, or milliseconds past year 3000", () => {
    expect(parseTimestamp("1700000000")?.toISOString()).toBe(
      "2023-11-14T22:13:20.000Z",
    );
    expect(parseTimestamp("1700000000000")?.toISOString()).toBe(
      "2023-11-14T22:13:20.000Z",
    );
  });

  it("returns null for numbers outside the Date range", () => {
    expect(parseTimestamp("99999999999999999")).toBeNull();
    expect(parseTimestamp("9".repeat(400))).toBeNull();
  });
});

it("uses the same unit threshold on both sides of the epoch", () => {
  expect(parseTimestamp("-1")?.toISOString()).toBe("1969-12-31T23:59:59.000Z");
  expect(parseTimestamp("-1700000000000")?.getTime()).toBe(-1700000000000);
  expect(parseTimestamp("+1")?.getTime()).toBe(1000);
});

it("rejects impossible calendar dates even when Date would normalize them", () => {
  expect(parseTimestamp("2023-02-29")).toBeNull();
  expect(parseTimestamp("2024-04-31T03:15:00Z")).toBeNull();
  expect(parseTimestamp("2024-02-29T23:30:00-02:00")?.toISOString()).toBe(
    "2024-03-01T01:30:00.000Z",
  );
});

it("updates relative time symmetrically at whole seconds", () => {
  const now = new Date(0);
  expect(formatTimestamp(new Date(999), "UTC", now).relative).toBe("now");
  expect(formatTimestamp(new Date(-999), "UTC", now).relative).toBe("now");
  expect(formatTimestamp(new Date(1000), "UTC", now).relative).toBe(
    "1 second from now",
  );
});

describe("parseTimestamp: the seconds/milliseconds boundary", () => {
  it("reads 32503680000 (year 3000 in seconds) as seconds", () => {
    expect(parseTimestamp("32503680000")?.toISOString()).toBe(
      "3000-01-01T00:00:00.000Z",
    );
  });

  it("reads one more than that as milliseconds", () => {
    expect(parseTimestamp("32503680001")?.toISOString()).toBe(
      "1971-01-12T04:48:00.001Z",
    );
  });
});
