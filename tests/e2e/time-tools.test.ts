import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The time tools, driven in a real browser with a fixed clock and zone:
 * the parts that depend on "now" and on reading results back, which the
 * library tests cannot reach.
 */
describe("time tools", () => {
  let server: RunningServer;
  let browser: Browser;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  async function openAt(
    route: string,
    time: number,
    timezoneId = "America/New_York",
  ): Promise<Page> {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
      timezoneId,
    });
    const page = await context.newPage();
    await page.clock.install({ time });
    await page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
    return page;
  }

  const row = (page: Page, zone: string) =>
    page.locator(`[data-zone="${zone}"]`);

  it("uses a local fixed offset absent from the city list", async () => {
    const page = await openAt(
      "/tools/time/timezone",
      Date.parse("2026-11-01T14:30:00Z"),
      "Etc/GMT+8",
    );
    expect(
      await page.getByText("UTC-08:00", { exact: true }).count(),
    ).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Now" }).click();
    await expect
      .poll(() => page.locator("#tz-datetime").inputValue())
      .toBe("2026-11-01T06:30");
    await expect.poll(() => row(page, "UTC").textContent()).toMatch(/14:30/);
    // Read only a focused option: while the list opens, focus can sit on
    // its viewport, whose text includes every option.
    const focused = () =>
      page.evaluate(() => {
        const el = document.activeElement;
        return el?.getAttribute("role") === "option" ? el.textContent : "";
      });
    for (const alias of ["GMT", "Etc"]) {
      await page.locator("#tz-source").click();
      await page.getByRole("listbox").waitFor();
      // Park the pointer away from the list. Resting where the list opened,
      // it moves the highlight to the option under it whenever the list
      // scrolls beneath it (Firefox sends a mouse move then), which can pull
      // focus off the option the typed alias matched.
      await page.mouse.move(0, 0);
      await page.keyboard.press("Home");
      // The list opens on the selected option; wait for Home to move off it.
      await expect
        .poll(async () => {
          const option = await focused();
          return Boolean(option) && !option?.includes("UTC-08:00");
        })
        .toBe(true);
      await page.keyboard.type(alias);
      await expect.poll(focused).toContain("UTC-08:00");
      await page.keyboard.press("Escape");
    }
    await page.context().close();
  });
  it("keeps the instant Now read during the hour that repeats", async () => {
    // 06:30 UTC on 1 November 2026 is 01:30 in New York for the second time:
    // the clocks went back at 06:00 UTC.
    const page = await openAt(
      "/tools/time/timezone",
      Date.parse("2026-11-01T06:30:00Z"),
    );
    await page.getByRole("button", { name: "Now" }).click();
    await expect
      .poll(() => page.locator("#tz-datetime").inputValue())
      .toBe("2026-11-01T01:30");
    await expect.poll(() => row(page, "UTC").textContent()).toMatch(/06:30/);
    expect(
      await page.getByText(/second occurrence, which is now/).count(),
    ).toBe(1);

    // Typing the time in yourself means the wall time, read the documented
    // way: its first occurrence.
    await page.locator("#tz-datetime").fill("2026-11-01T01:31");
    await expect.poll(() => row(page, "UTC").textContent()).toMatch(/05:31/);
    expect(await page.getByText(/first occurrence is shown/).count()).toBe(1);
    await page.locator("#tz-datetime").fill("2026-11-01T01:30");
    await expect.poll(() => row(page, "UTC").textContent()).toMatch(/05:30/);
    await page.getByRole("button", { name: "Now" }).click();
    await page.getByRole("button", { name: "Clear" }).click();
    await page.locator("#tz-datetime").fill("2026-11-01T01:30");
    await expect.poll(() => row(page, "UTC").textContent()).toMatch(/05:30/);
    await page.context().close();
  });

  it("signs a backward difference once, without a zero lead unit", async () => {
    const page = await openAt(
      "/tools/time/date-diff",
      Date.parse("2026-12-14T12:00:00Z"),
    );
    // Monday 14 December back to Sunday 13 December.
    await page.locator("#date-start").fill("2026-12-14");
    await page.locator("#date-end").fill("2026-12-13");
    const value = (label: string) =>
      page
        .locator("dl > div", { has: page.getByText(label, { exact: true }) })
        .locator("dd")
        .textContent();
    await expect.poll(() => value("Weeks")).toBe("−1 day");
    expect(await value("Total days")).toBe("−1 day");
    expect(await value("Difference")).toBe("−1 day");
    // Counted as the forward range would be (the Monday), and signed like
    // every other row.
    expect(await value("Business days")).toBe("−1 day");
    expect(await page.locator("dl").textContent()).not.toContain("−0");
    await page.context().close();
  });

  it("puts Add / Subtract in the options bar", async () => {
    const page = await openAt(
      "/tools/time/date-diff",
      Date.parse("2026-12-14T12:00:00Z"),
    );
    await page.getByRole("radio", { name: "Add / subtract" }).click();
    const direction = page.locator('[aria-label="Add or subtract"]');
    expect(
      await direction.evaluate(
        (el) => el.closest('[data-slot="tool-options-bar"]') !== null,
      ),
    ).toBe(true);
    await page.getByRole("radio", { name: "Subtract", exact: true }).click();
    expect(await page.getByText("Amount to Subtract").count()).toBe(1);
    await page.context().close();
  });
});
