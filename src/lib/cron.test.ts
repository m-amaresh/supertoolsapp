import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cronExpression, cronFields, parseCron } from "./cron";

describe("cron", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T10:30:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns error for invalid field count", () => {
    const result = parseCron("* * * *");
    expect(result.error).toMatch(/Expected 5 fields/);
    expect(result.nextRuns).toHaveLength(0);
  });

  it("parses valid expressions and returns next runs", () => {
    const result = parseCron("*/15 * * * *");
    expect(result.error).toBeNull();
    expect(result.description).toMatch(/Every 15 minutes/);
    expect(result.nextRuns).toHaveLength(5);
    for (const run of result.nextRuns) {
      expect(run.getMinutes() % 15).toBe(0);
    }
  });

  it("can compute rare leap-day schedules", () => {
    const result = parseCron("0 0 29 2 *");
    expect(result.error).toBeNull();
    expect(result.nextRuns.length).toBeGreaterThan(0);
    const first = result.nextRuns[0];
    expect(first.getMonth()).toBe(1);
    expect(first.getDate()).toBe(29);
  });

  it("uses OR semantics when both day-of-month and day-of-week are restricted", () => {
    const result = parseCron("0 9 1 * 2");
    expect(result.error).toBeNull();
    expect(result.nextRuns).toHaveLength(5);

    // From 2026-01-15, first Tuesday is 2026-01-20; AND semantics would skip this.
    const first = result.nextRuns[0];
    expect(first.getMonth()).toBe(0);
    expect(first.getDate()).toBe(20);
  });

  it("accepts 7 as Sunday in day-of-week field", () => {
    const result = parseCron("0 12 * * 7");
    expect(result.error).toBeNull();
    expect(result.description).toMatch(/Sunday/);
    expect(result.nextRuns).toHaveLength(5);
    for (const run of result.nextRuns) {
      expect(run.getDay()).toBe(0);
    }
  });

  it("expands N/step from N to the field maximum", () => {
    const result = parseCron("5/15 * * * *");
    expect(result.error).toBeNull();
    expect(result.description).toBe("Every 15 minutes from minute 5 on");
    const minutes = result.nextRuns.slice(0, 4).map((run) => run.getMinutes());
    expect(minutes.sort((x, y) => x - y)).toEqual([5, 20, 35, 50]);
  });

  it("uses AND semantics when a day field starts with *", () => {
    // Only the 1st of a month that falls on Sun/Tue/Thu/Sat qualifies.
    const result = parseCron("0 0 1 * */2", new Date(2026, 0, 15, 10, 30));
    expect(result.error).toBeNull();
    expect(result.nextRuns).toHaveLength(5);
    expect(result.nextRuns.map((run) => run.toDateString())).toEqual([
      "Sun Feb 01 2026",
      "Sun Mar 01 2026",
      "Sat Aug 01 2026",
      "Tue Sep 01 2026",
      "Thu Oct 01 2026",
    ]);
    for (const run of result.nextRuns) {
      expect(run.getDate()).toBe(1);
      expect(run.getDay() % 2).toBe(0);
    }
  });

  it("lists the first OR match exactly, in order", () => {
    const result = parseCron("0 9 1 * 2", new Date(2026, 0, 15, 10, 30));
    expect(result.nextRuns.map((run) => run.toDateString())).toEqual([
      "Tue Jan 20 2026",
      "Tue Jan 27 2026",
      "Sun Feb 01 2026",
      "Tue Feb 03 2026",
      "Tue Feb 10 2026",
    ]);
  });

  it("describes stepped ranges in named fields", () => {
    expect(parseCron("0 9 * * 1-5/2").description).toBe(
      "At 09:00, every 2 days from Monday through Friday",
    );
    expect(parseCron("0 0 1 1-11/2 *").description).toBe(
      "At 00:00, on day 1 of the month, every 2 months from January through November",
    );
  });

  it("rejects non-numeric single values", () => {
    expect(parseCron("5x * * * *").error).toBe("Invalid minute field");
  });

  describe("describes steps that restart as they run", () => {
    it.each([
      ["*/15 * * * *", "Every 15 minutes"],
      ["*/45 * * * *", "Every 45 minutes, restarting each hour"],
      ["*/7 * * * *", "Every 7 minutes, restarting each hour"],
      ["0 */6 * * *", "Every 6 hours"],
      ["0 */5 * * *", "Every 5 hours, restarting each day"],
      [
        "0 0 */2 * *",
        "At 00:00, every 2 days of the month, restarting each month",
      ],
      [
        "0 0 1 */5 *",
        "At 00:00, on day 1 of the month, every 5 months, restarting each year",
      ],
      ["0 0 1 */3 *", "At 00:00, on day 1 of the month, every 3 months"],
      [
        "25/20 * * * *",
        "Every 20 minutes from minute 25 on, restarting each hour",
      ],
      ["15 */5 * * *", "At minute 15 past every 5 hours, restarting each day"],
      ["15 */6 * * *", "At minute 15 past every 6 hours"],
    ])("%s → %s", (expression, description) => {
      expect(parseCron(expression).description).toBe(description);
    });

    it("lists runs that match the description's restart", () => {
      const result = parseCron("*/45 * * * *", new Date(2026, 0, 15, 8, 30));
      expect(result.nextRuns.map((r) => r.getMinutes())).toEqual([
        45, 0, 45, 0, 45,
      ]);
    });
  });

  it("says either day may match when both day fields are restricted", () => {
    expect(parseCron("0 0 1 * 1").description).toBe(
      "At 00:00, on day 1 of the month or on Monday",
    );
    expect(parseCron("0 9 1,15 * 1-5").description).toBe(
      "At 09:00, on day 1, 15 of the month or on Monday through Friday",
    );
    // A starred day field keeps AND, and the description keeps "and".
    expect(parseCron("0 0 1 * */2").description).not.toMatch(/ or /);
  });

  describe("month and weekday names", () => {
    it.each([
      ["0 9 * * MON-FRI", "0 9 * * 1-5"],
      ["0 0 1 JAN *", "0 0 1 1 *"],
      ["0 0 * jan,Jul sun", "0 0 * 1,7 0"],
      ["0 0 * * SUN,SAT", "0 0 * * 0,6"],
      ["0 0 1 FEB-DEC/2 *", "0 0 1 2-12/2 *"],
    ])("%s runs as %s", (named, numeric) => {
      const now = new Date(2026, 0, 15, 10, 30);
      const a = parseCron(named, now);
      const b = parseCron(numeric, now);
      expect(a.error).toBeNull();
      expect(a.description).toBe(b.description);
      expect(a.nextRuns).toEqual(b.nextRuns);
    });

    it.each([
      ["0 0 * * FUNDAY", "Invalid day-of-week field"],
      ["0 0 * MON *", "Invalid month field"],
      ["0 0 * JAN2 *", "Invalid month field"],
      ["0 0 * 1JAN *", "Invalid month field"],
      ["0 0 * */JAN *", "Invalid month field"],
      ["0 0 * * MON1", "Invalid day-of-week field"],
      ["0 0 JAN * *", "Invalid day-of-month field"],
    ])("refuses %s", (expression, error) => {
      expect(parseCron(expression).error).toBe(error);
    });
  });

  describe("@ macros", () => {
    it.each([
      ["@yearly", "0 0 1 1 *"],
      ["@annually", "0 0 1 1 *"],
      ["@monthly", "0 0 1 * *"],
      ["@weekly", "0 0 * * 0"],
      ["@daily", "0 0 * * *"],
      ["@midnight", "0 0 * * *"],
      ["@hourly", "0 * * * *"],
      ["  @DAILY ", "0 0 * * *"],
    ])("%s runs as %s", (macro, expression) => {
      const now = new Date(2026, 0, 15, 10, 30);
      expect(parseCron(macro, now)).toEqual(parseCron(expression, now));
    });

    it("explains that @reboot has no schedule", () => {
      expect(parseCron("@reboot").error).toBe(
        "@reboot runs once when cron starts, not on a schedule, so it has no next runs.",
      );
    });

    it("names an unknown macro", () => {
      expect(parseCron("@often").error).toBe(
        "Unknown macro @often. Use @yearly, @annually, @monthly, @weekly, @daily, @midnight or @hourly.",
      );
    });
  });

  describe("builder fields", () => {
    const fields = {
      minute: "0",
      hour: "9",
      dayOfMonth: "*",
      month: "*",
      dayOfWeek: "1-5",
    };

    it("joins the five fields in cron order", () => {
      expect(cronExpression(fields)).toBe("0 9 * * 1-5");
    });

    it("reads back only a valid expression", () => {
      expect(cronFields("0 9 * * 1-5")).toEqual(fields);
      expect(cronFields("0 9 * * MON-FRI")).toEqual(fields);
      expect(cronFields("@daily")).toEqual({
        minute: "0",
        hour: "0",
        dayOfMonth: "*",
        month: "*",
        dayOfWeek: "*",
      });
      expect(cronFields("a b c d e")).toBeNull();
      expect(cronFields("99 * * * *")).toBeNull();
      expect(cronFields("* * * *")).toBeNull();
    });
  });
});
