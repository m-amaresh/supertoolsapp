import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll } from "vitest";
import { contextOptions, launchBrowser } from "./browser";
import { TOOL_FIXTURES } from "./fixtures";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Shared setup for the filled-state guards: the state a tool is in once it has
 * produced a result.
 *
 * The toolbar-overflow test only ever loaded pristine routes and only inspected
 * the toolbar. That is why it stayed green through a duplicated `CopyButton` on
 * three tools, a Color field squeezed to 26px at 375px, live regions that never
 * announced a second result, and focus that never moved. Every assertion in the
 * filled-state-*.test.ts files covers one of those blind spots. They are split
 * into three files only so they can run in parallel.
 */

/**
 * Fixtures these suites can drive. Anything excluded says why, in fixtures.ts.
 * `name` is the route, plus the mode for a tool driven in more than one, so
 * each test is named by its route (filter with `-t "<route>"`).
 */
export const DRIVABLE = TOOL_FIXTURES.filter((f) => !f.cannotDrive).map(
  (f) => ({ ...f, name: f.mode ? `${f.route} (${f.mode})` : f.route }),
);

const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 1000 } },
  mobile: {
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
} as const;

/** Choose the fixture's mode, if it has one. */
export async function chooseMode(
  page: Page,
  f: (typeof TOOL_FIXTURES)[number],
) {
  if (f.mode) await page.getByRole("radio", { name: f.mode }).click();
}

export async function fill(page: Page, f: (typeof TOOL_FIXTURES)[number]) {
  await chooseMode(page, f);
  for (const pre of f.prefill ?? []) {
    await page.locator(pre.selector).fill(pre.value);
  }
  if (f.fill) {
    await page
      .locator(f.selector ?? "textarea, input[type=text]")
      .first()
      .fill(f.fill);
  }
  if (f.action) {
    await page.getByRole("button", { name: f.action }).first().click();
  }
  await page.waitForTimeout(900);
}

/**
 * Start a production server and one page at the given viewport for the
 * calling file, and stop both when it ends.
 */
export function useFilledState(kind: keyof typeof VIEWPORTS) {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    page = await (
      await browser.newContext(contextOptions(VIEWPORTS[kind]))
    ).newPage();

    // CI builds with an analytics ID, so the consent banner shows and, at
    // 375px, covers action buttons that now sit in the first screen. Decline
    // once: the choice persists for the context. Builds without an ID have no
    // banner; the wait just lapses.
    await page.goto(server.baseUrl, { waitUntil: "networkidle" });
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

  return { page: () => page, baseUrl: () => server.baseUrl };
}
