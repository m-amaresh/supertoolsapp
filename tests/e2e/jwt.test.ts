import type { Browser, BrowserContext, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The JWT Decoder's expiry verdict depends on the clock, not only on the
 * token, so it must change when exp passes with the token left as it is.
 * The page clock is fixed so the test controls when that happens.
 */

const NOW_MS = 1_800_000_000_000;

const segment = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const tokenExpiringAt = (exp: number) =>
  `${segment({ alg: "HS256", typ: "JWT" })}.${segment({ sub: "test", exp })}.sig`;

describe("jwt decoder", () => {
  let server: RunningServer;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  const pageErrors: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await context?.close();
    context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await page.clock.install({ time: NOW_MS });
    await page.clock.pauseAt(NOW_MS + 1_000);
    await page.goto(`${server.baseUrl}/tools/encode/jwt`, {
      waitUntil: "networkidle",
    });
  });

  it("turns the verdict to expired when exp passes, without an edit", async () => {
    await page.locator("#jwt-input").fill(tokenExpiringAt(NOW_MS / 1000 + 3));
    await expect
      .poll(() => page.getByText("Token is not expired").count())
      .toBe(1);
    await page.clock.runFor(3_500);
    await expect
      .poll(() => page.getByText("Token is expired").count(), {
        timeout: 5_000,
      })
      .toBe(1);
    expect(await page.getByText("Token is not expired").count()).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  it("turns expired when exp is further away than one timer can wait", async () => {
    // 30 days: past setTimeout's 2^31 - 1 ms (about 24.8 days) cap.
    const days30 = 30 * 24 * 60 * 60;
    await page
      .locator("#jwt-input")
      .fill(tokenExpiringAt(NOW_MS / 1000 + days30));
    await expect
      .poll(() => page.getByText("Token is not expired").count())
      .toBe(1);
    await page.clock.runFor(days30 * 1000 + 1_000);
    await expect
      .poll(() => page.getByText("Token is expired").count(), {
        timeout: 5_000,
      })
      .toBe(1);
    expect(pageErrors).toEqual([]);
  });

  it("reports a small but deeply nested token instead of crashing", async () => {
    const deep = `${"[".repeat(10_000)}1${"]".repeat(10_000)}`;
    const payload = Buffer.from(`{"a":${deep}}`).toString("base64url");
    await page
      .locator("#jwt-input")
      .fill(`${segment({ alg: "HS256" })}.${payload}.sig`);
    await expect
      .poll(() =>
        page
          .getByText(
            "Failed to decode JWT payload: nesting exceeds 256 levels.",
          )
          .count(),
      )
      .toBe(1);
    expect(await page.getByText("Something went wrong").count()).toBe(0);
    expect(pageErrors).toEqual([]);
  });
});
