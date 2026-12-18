import type { Browser, CDPSession, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contextOptions, ENGINE, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The mobile navigation drawer, driven with real touch scroll gestures.
 *
 * A swipe that started on the backdrop scrolled the page underneath the open
 * drawer, after which the drawer itself would no longer scroll. Playwright's
 * touchscreen only taps, and CDP's synthesized *touch* scroll gestures scroll
 * nothing at all in headless Chromium (not even a plain page), which makes a
 * test built on them pass or fail for the wrong reason. Raw touch events do
 * go through Chromium's real gesture and fling handling, so swipes use those.
 */
// Real touch scrolling is driven through the Chrome DevTools Protocol
// (Input.dispatchTouchEvent), which only Chromium has, so the swipe tests
// run there alone. Every engine runs the rest.
const touchIt = it.skipIf(ENGINE !== "chromium");

describe("mobile sidebar scrolling", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  let cdp: CDPSession | undefined;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext(
      contextOptions({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      }),
    );
    page = await context.newPage();
    if (ENGINE === "chromium") cdp = await context.newCDPSession(page);

    // Answer the cookie banner first, as a returning visitor would have. It
    // sits at z-index 99999 over the bottom of the screen, so while it is up
    // it catches the touches these tests aim at the drawer and backdrop.
    // Builds without an analytics ID have no banner; the wait just lapses.
    await page.goto(`${server.baseUrl}/tools/data/json`, {
      waitUntil: "networkidle",
    });
    const reject = page.locator("#stcm-banner .stcm-reject-all");
    await reject
      .waitFor({ state: "visible", timeout: 5_000 })
      .then(() => reject.click())
      .catch(() => {});
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  /** Drag a finger upwards from (x, y), as a real swipe with a fling. */
  async function swipeUp(x: number, y: number, distance = 300) {
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", at: number) =>
      cdp?.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y: at }],
      });
    await touch("touchStart", y);
    for (let at = y - 10; at >= y - distance; at -= 10) {
      await touch("touchMove", at);
      await page.waitForTimeout(8);
    }
    await touch("touchEnd", y - distance);
    await page.waitForTimeout(500);
  }

  touchIt("can scroll the page by touch at all", async () => {
    // Guards the harness: if swipes stop scrolling anything, every other
    // assertion here would pass vacuously.
    await page.goto(`${server.baseUrl}/tools/data/json`, {
      waitUntil: "networkidle",
    });
    await swipeUp(200, 700);
    expect((await state()).pageY).toBeGreaterThan(100);
  });

  const state = () =>
    page.evaluate(() => {
      const nav = document.querySelector<HTMLElement>("#sidebar-nav nav");
      return {
        pageY: Math.round(window.scrollY),
        navTop: Math.round(nav?.scrollTop ?? -1),
        navMax: Math.round((nav?.scrollHeight ?? 0) - (nav?.clientHeight ?? 0)),
      };
    });

  async function openDrawer() {
    await page.goto(`${server.baseUrl}/tools/data/json`, {
      waitUntil: "networkidle",
    });
    await page.getByRole("button", { name: "Toggle menu" }).click();
    await page.waitForTimeout(300);
  }

  touchIt("keeps the page still when swiping on the backdrop", async () => {
    await openDrawer();
    const before = await state();
    await swipeUp(360, 600);
    expect((await state()).pageY, "page scrolled behind the drawer").toBe(
      before.pageY,
    );
  });

  touchIt(
    "still scrolls the drawer after a swipe on the backdrop",
    async () => {
      await openDrawer();
      await swipeUp(360, 600);
      const before = await state();
      expect(
        before.navMax,
        "drawer must have something to scroll",
      ).toBeGreaterThan(0);
      await swipeUp(120, 600);
      expect((await state()).navTop).toBeGreaterThan(before.navTop);
    },
  );

  touchIt("does not hand the drawer's scroll on to the page", async () => {
    await openDrawer();
    for (let i = 0; i < 8; i++) await swipeUp(120, 600, 600);
    const after = await state();
    expect(after.navTop, "drawer reached its end").toBe(after.navMax);
    expect(after.pageY, "page scrolled past the drawer's end").toBe(0);
  });

  it("fits the drawer inside the visible viewport", async () => {
    await openDrawer();
    const bottom = await page.evaluate(
      () =>
        document.querySelector("#sidebar-nav")?.getBoundingClientRect().bottom,
    );
    expect(bottom).toBeLessThanOrEqual(844);
  });

  // The site scrolls smoothly, so the tests jump instantly: Firefox and
  // WebKit animate even a script scroll, and a drawer opened mid-animation
  // would lock at wherever it had got to.
  it("restores the page's scroll position when the drawer closes", async () => {
    await page.goto(`${server.baseUrl}/tools/data/json`, {
      waitUntil: "networkidle",
    });
    await page.evaluate(() =>
      window.scrollTo({ top: 400, behavior: "instant" }),
    );
    await page.getByRole("button", { name: "Toggle menu" }).click();
    await page.waitForTimeout(300);
    // The drawer covers the backdrop's centre; tap its visible right edge.
    await page
      .getByRole("button", { name: "Close sidebar" })
      .click({ position: { x: 360, y: 500 } });
    await page.waitForTimeout(300);
    expect((await state()).pageY).toBe(400);
  });

  const unlocked = () =>
    page.evaluate(() => ({
      open: document
        .querySelector('[aria-label="Toggle menu"]')
        ?.getAttribute("aria-expanded"),
      position: document.body.style.position,
      top: document.body.style.top,
      overflow: document.documentElement.style.overflow,
    }));

  it.each(["?from=drawer", "#main-content"])(
    "does not restore the old scroll offset after a query or hash change: %s",
    async (suffix) => {
      await page.goto(`${server.baseUrl}/tools/data/json`, {
        waitUntil: "networkidle",
      });
      await page.evaluate(() =>
        window.scrollTo({ top: 400, behavior: "instant" }),
      );
      await page.getByRole("button", { name: "Toggle menu" }).click();
      await expect
        .poll(() => page.evaluate(() => document.body.style.top))
        .toBe("-400px");
      // Preserve Next's history state and change only the URL. This isolates
      // the unlock guard from the router's own scroll-restoration behavior.
      await page.evaluate((value) => {
        history.replaceState(history.state, "", `${location.pathname}${value}`);
      }, suffix);
      await page.keyboard.press("Escape");
      await expect
        .poll(unlocked)
        .toEqual({ open: "false", position: "", top: "", overflow: "" });
      expect((await state()).pageY).toBe(0);
    },
  );

  it("closes the drawer on header navigation without restoring the previous route's offset", async () => {
    await page.goto(`${server.baseUrl}/tools/data/json`, {
      waitUntil: "networkidle",
    });
    await page.evaluate(() =>
      window.scrollTo({ top: 400, behavior: "instant" }),
    );
    await page.getByRole("button", { name: "Toggle menu" }).click();
    await expect
      .poll(() => page.evaluate(() => document.body.style.top))
      .toBe("-400px");
    await page.locator('header a[href="/"]').click();
    await page.waitForURL(`${server.baseUrl}/`);
    await expect
      .poll(unlocked)
      .toEqual({ open: "false", position: "", top: "", overflow: "" });
    await expect.poll(async () => (await state()).pageY).toBe(0);
    await page.keyboard.press("Escape");
    expect((await state()).pageY).toBe(0);
    // Returning to the route where it was opened must not reopen the drawer.
    await page.goBack();
    await page.waitForURL(`${server.baseUrl}/tools/data/json`);
    await expect
      .poll(unlocked)
      .toEqual({ open: "false", position: "", top: "", overflow: "" });
  });

  it("releases the drawer on browser Back and preserves the destination's scroll", async () => {
    await page.goto(`${server.baseUrl}/`, { waitUntil: "networkidle" });
    await page.evaluate(() =>
      window.scrollTo({ top: 240, behavior: "instant" }),
    );
    await page.getByRole("button", { name: "Toggle menu" }).click();
    await page.locator('#sidebar-nav a[href="/tools/data/json"]').click();
    await page.waitForURL(`${server.baseUrl}/tools/data/json`);
    await expect
      .poll(unlocked)
      .toEqual({ open: "false", position: "", top: "", overflow: "" });
    await page.evaluate(() =>
      window.scrollTo({ top: 600, behavior: "instant" }),
    );
    await page.getByRole("button", { name: "Toggle menu" }).click();
    await expect
      .poll(() => page.evaluate(() => document.body.style.top))
      .toBe("-600px");
    await page.goBack();
    await page.waitForURL(`${server.baseUrl}/`);
    await expect
      .poll(unlocked)
      .toEqual({ open: "false", position: "", top: "", overflow: "" });
    await expect.poll(async () => (await state()).pageY).toBe(240);
  });

  it("releases the lock when the window widens to the desktop layout", async () => {
    await openDrawer();
    expect(
      await page.evaluate(() => getComputedStyle(document.body).position),
    ).toBe("fixed");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(300);
    expect(
      await page.evaluate(() => getComputedStyle(document.body).position),
    ).toBe("static");
    // Mobile WebKit has no mouse wheel; a script scroll still shows the
    // page is free to move.
    if (ENGINE === "webkit") {
      await page.evaluate(() =>
        window.scrollBy({ top: 400, behavior: "instant" }),
      );
    } else {
      await page.mouse.wheel(0, 400);
    }
    await page.waitForTimeout(300);
    expect((await state()).pageY).toBeGreaterThan(0);
    await page.setViewportSize({ width: 390, height: 844 });
  });
});
