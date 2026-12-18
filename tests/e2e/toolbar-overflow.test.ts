import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { toolDefinitions } from "../../src/lib/tools";
import { contextOptions, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Guards the control-clipping defect described in docs/architecture.md.
 *
 * `ToolCard` is `overflow-hidden`, so any control laid out past the card's
 * inner width is hard-clipped: not scrollable, not focusable, not visible.
 * This once silently removed `Paste` and `Upload` from the AES tool at 375px,
 * which made file encryption unreachable on a phone, and later cut the third
 * option off PDF Compress's mode switch.
 *
 * The defect is invisible in code review and in desktop QA, and any tool that
 * grows one more control crosses the same threshold, so the assertion runs
 * over every available tool, with the folded "Options" panel opened, rather
 * than over the routes known to have failed.
 */

// Open the mobile disclosure at the original regression width before resizing.
const VIEWPORT = { width: 375, height: 812 };

const routes = toolDefinitions
  .filter((tool) => tool.available)
  .map((tool) => tool.href)
  .sort();

async function openOptions(page: Page, baseUrl: string, route: string) {
  await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle" });

  // Secondary settings fold away on phones; open them so they are measured.
  const toggles = page.locator(
    '[data-slot="card"] button[aria-expanded="false"]',
    { hasText: "Options" },
  );
  for (let i = 0; i < (await toggles.count()); i += 1) {
    await toggles.nth(i).click();
  }
  // So do disclosures such as PDF Encrypt's owner password; open them too,
  // or the controls inside are skipped as not visible.
  await page.evaluate(() => {
    for (const details of document.querySelectorAll<HTMLDetailsElement>(
      '[data-slot="card"] details',
    )) {
      details.open = true;
    }
  });
}

function findClippedControls(page: Page) {
  return page.evaluate((): string[] => {
    const clipped: string[] = [];
    for (const card of document.querySelectorAll<HTMLElement>(
      '[data-slot="card"]',
    )) {
      // The card is the clipping ancestor, so its right edge is where
      // controls actually disappear.
      const cardRight = card.getBoundingClientRect().right;
      for (const el of card.querySelectorAll<HTMLElement>(
        "button, select, input:not([type=hidden]):not([type=file]), textarea, label, a[href], [role=radio]",
      )) {
        // Content the user cannot see, such as a closed <details>, is not
        // clipped for them. Firefox keeps its stale layout box from an
        // earlier width, where Chromium reports a zero-width box.
        if (!el.checkVisibility()) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.right <= cardRight + 0.5) continue;
        const name = (
          el.textContent?.trim() ||
          el.getAttribute("aria-label") ||
          el.tagName
        ).slice(0, 32);
        const hidden = rect.left >= cardRight;
        clipped.push(
          `${name} (${hidden ? "fully hidden" : `cut ${Math.round(rect.right - cardRight)}px`})`,
        );
      }
    }
    return clipped;
  });
}

describe("tool cards across breakpoints", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext(
      contextOptions({
        viewport: VIEWPORT,
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      }),
    );
    page = await context.newPage();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  it("covers every available tool", () => {
    expect(routes.length).toBeGreaterThan(0);
  });

  it.each(routes)(
    "%s keeps every control inside its card",
    async (route) => {
      await page.setViewportSize(VIEWPORT);
      await openOptions(page, server.baseUrl, route);
      for (const width of [375, 320, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: VIEWPORT.height });
        const clipped = await findClippedControls(page);
        expect(
          clipped,
          `${route} at ${width}px: controls past the card's right edge`,
        ).toEqual([]);
      }
    },
    30_000,
  );
});
