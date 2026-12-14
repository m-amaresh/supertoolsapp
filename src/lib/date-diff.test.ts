import { describe, expect, it } from "vitest";
import {
  dateDifference,
  describeDifference,
  formatLongDate,
  parsePlainDate,
  shiftDate,
  toDateValue,
  weekday,
} from "./date-diff";

const d = (value: string) => {
  const parsed = parsePlainDate(value);
  if (!parsed) throw new Error(value);
  return parsed;
};

describe("parsePlainDate", () => {
  it("accepts real dates only", () => {
    expect(parsePlainDate("2024-02-29")).toEqual({
      year: 2024,
      month: 2,
      day: 29,
    });
    expect(parsePlainDate("2023-02-29")).toBeNull();
    expect(parsePlainDate("2026-13-01")).toBeNull();
    expect(parsePlainDate("0000-01-01")).toBeNull();
    expect(parsePlainDate("")).toBeNull();
    expect(toDateValue(d("0099-03-04"))).toBe("0099-03-04");
  });

  it("knows the weekday, including before 1970", () => {
    expect(weekday(d("2026-12-13"))).toBe(0); // Sunday
    expect(weekday(d("1969-07-20"))).toBe(0); // Sunday
    expect(weekday(d("2000-01-01"))).toBe(6); // Saturday
  });
});

describe("dateDifference", () => {
  it("counts years, months and days the calendar way", () => {
    const diff = dateDifference(d("2024-01-15"), d("2026-03-10"));
    expect(diff).toMatchObject({
      years: 2,
      months: 1,
      days: 23,
      negative: false,
    });
    expect(describeDifference(diff)).toBe("2 years, 1 month and 23 days");
  });

  it("steps whole months from the start, clamping to shorter months", () => {
    expect(dateDifference(d("2026-01-31"), d("2026-03-01"))).toMatchObject({
      months: 1,
      days: 1,
      totalDays: 29,
    });
  });

  it("counts total days, weeks and business days", () => {
    // Monday 7 Dec to Monday 21 Dec 2026: two weeks, ten weekdays.
    expect(dateDifference(d("2026-12-07"), d("2026-12-21"))).toMatchObject({
      totalDays: 14,
      weeks: 2,
      weekDays: 0,
      businessDays: 10,
    });
    // Friday to Monday: Friday is the only weekday counted.
    expect(dateDifference(d("2026-12-11"), d("2026-12-14")).businessDays).toBe(
      1,
    );
  });

  it("agrees with shiftDate in both directions", () => {
    for (const [a, b] of [
      ["2026-01-31", "2026-03-01"],
      ["2024-02-29", "2025-02-28"],
      ["2020-05-31", "2026-11-30"],
      ["2026-02-28", "2026-01-31"],
      ["2025-03-01", "2024-02-29"],
      ["2026-12-14", "2026-12-13"],
      ["0001-01-01", "9999-12-31"],
      ["9999-12-31", "0001-01-01"],
    ]) {
      for (const includeEnd of [false, true]) {
        const diff = dateDifference(d(a), d(b), includeEnd);
        const sign = diff.negative ? -1 : 1;
        const months = sign * (diff.years * 12 + diff.months);
        const anchor = shiftDate(d(a), months, "months").date;
        // The parts lead to the day past the last one counted.
        const limit = shiftDate(d(b), includeEnd ? sign : 0, "days").date;
        expect(
          shiftDate(anchor, sign * diff.days, "days").date,
          `${a} to ${b}${includeEnd ? " inclusive" : ""}`,
        ).toEqual(limit);
      }
    }
  });

  it("counts backwards from the start date", () => {
    // One month back from 28 February is 28 January, past the end.
    expect(dateDifference(d("2026-02-28"), d("2026-01-31"))).toMatchObject({
      negative: true,
      months: 0,
      days: 28,
      totalDays: 28,
    });
    // The start date is counted, so Monday back to Sunday is one weekday.
    expect(dateDifference(d("2026-12-14"), d("2026-12-13"))).toMatchObject({
      negative: true,
      totalDays: 1,
      businessDays: 1,
    });
    // Sunday back to Saturday counts the Sunday: no weekday.
    expect(dateDifference(d("2026-12-13"), d("2026-12-12")).businessDays).toBe(
      0,
    );
    // Inclusive, the end date is counted too: Monday back to Friday.
    expect(
      dateDifference(d("2026-12-14"), d("2026-12-11"), true),
    ).toMatchObject({ totalDays: 4, businessDays: 2 });
  });

  it("can include the end date", () => {
    const diff = dateDifference(d("2026-12-14"), d("2026-12-18"), true);
    expect(diff).toMatchObject({ totalDays: 5, days: 5, businessDays: 5 });
  });

  it("counts an inclusive whole month as a month", () => {
    expect(
      dateDifference(d("2026-01-01"), d("2026-01-31"), true),
    ).toMatchObject({ months: 1, days: 0, totalDays: 31 });
    expect(
      dateDifference(d("2024-02-01"), d("2024-02-29"), true),
    ).toMatchObject({ months: 1, days: 0, totalDays: 29 });
    expect(
      dateDifference(d("2026-01-31"), d("2026-01-01"), true),
    ).toMatchObject({ negative: true, months: 1, days: 0, totalDays: 31 });
    expect(
      dateDifference(d("0001-01-01"), d("9999-12-31"), true),
    ).toMatchObject({ years: 9999, months: 0, days: 0 });
    expect(
      dateDifference(d("2026-01-01"), d("2026-01-01"), true),
    ).toMatchObject({ days: 1, totalDays: 1 });
  });

  it("handles an end before the start and the same day", () => {
    const back = dateDifference(d("2026-03-10"), d("2024-01-15"));
    expect(back).toMatchObject({ negative: true, years: 2, totalDays: 785 });
    expect(
      describeDifference(dateDifference(d("2026-01-01"), d("2026-01-01"))),
    ).toBe("0 days");
  });

  it("crosses leap days correctly", () => {
    expect(dateDifference(d("2024-02-28"), d("2024-03-01")).totalDays).toBe(2);
    expect(dateDifference(d("2023-02-28"), d("2023-03-01")).totalDays).toBe(1);
  });
});

describe("shiftDate", () => {
  it("adds and subtracts days and weeks", () => {
    expect(shiftDate(d("2026-12-30"), 5, "days").date).toEqual(d("2027-01-04"));
    expect(shiftDate(d("2026-03-01"), -1, "days").date).toEqual(
      d("2026-02-28"),
    );
    expect(shiftDate(d("2026-12-13"), 2, "weeks").date).toEqual(
      d("2026-12-27"),
    );
  });

  it("clamps to the end of a shorter month", () => {
    expect(shiftDate(d("2026-01-31"), 1, "months")).toEqual({
      date: d("2026-02-28"),
      clamped: true,
    });
    expect(shiftDate(d("2024-02-29"), 1, "years")).toEqual({
      date: d("2025-02-28"),
      clamped: true,
    });
    expect(shiftDate(d("2026-03-15"), -14, "months")).toEqual({
      date: d("2025-01-15"),
      clamped: false,
    });
  });

  it("formats a long date", () => {
    expect(formatLongDate(d("2026-12-13"))).toBe("Sunday, 13 December 2026");
  });
});
