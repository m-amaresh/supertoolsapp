import { chromium } from "playwright-core";
import { expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { startProductionServer } from "./server";

/**
 * The mobile drawer is an overlay, so it must behave like one from the
 * keyboard: focus moves in when it opens, Tab cannot reach the page hidden
 * behind it, and dismissing it returns focus to the menu button.
 */
it("keeps keyboard focus inside the open mobile drawer", async () => {
  const server = await startProductionServer();
  try {
    const browser = await chromium.launch({
      executablePath: resolveChromiumPath(),
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 375, height: 812 },
      });
      await page.goto(`${server.baseUrl}/tools/data/json`, {
        waitUntil: "networkidle",
      });
      const banner = page.locator("#stcm-banner .stcm-reject-all");
      await banner
        .waitFor({ state: "visible", timeout: 3000 })
        .then(() => banner.click())
        .catch(() => {});

      const where = () =>
        page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return "body";
          if (el.closest("#sidebar-nav")) return "drawer";
          if (el.id === "sidebar-toggle") return "toggle";
          if (el.closest("main, footer")) return "page";
          return "other";
        });

      await page.locator("#sidebar-toggle").focus();
      await page.keyboard.press("Enter");
      await expect.poll(where).toBe("drawer");
      expect(
        await page.evaluate(() =>
          document.activeElement?.getAttribute("aria-current"),
        ),
      ).toBe("page");

      // Walk well past the last drawer link; the page behind must never
      // receive focus.
      const visited = new Set<string>();
      for (let i = 0; i < 60; i += 1) {
        await page.keyboard.press("Tab");
        visited.add(await where());
      }
      expect(visited.has("page"), "Tab reached the page behind").toBe(false);

      // The run shortcut listens on the document; it must not fire on the
      // page the drawer covers. JSON is live, so check a manual tool too.
      await page.goto(`${server.baseUrl}/tools/ids/uuid`, {
        waitUntil: "networkidle",
      });
      await page.locator("#sidebar-toggle").focus();
      await page.keyboard.press("Enter");
      await expect.poll(where).toBe("drawer");
      // Sent to the document listener directly: pressed on a focused drawer
      // link, Ctrl+Enter is the browser's own "open in new tab" instead.
      await page.evaluate(() =>
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            ctrlKey: true,
            bubbles: true,
          }),
        ),
      );
      await page.waitForTimeout(300);
      expect(
        await page.locator("#uuid-output").count(),
        "Ctrl+Enter ran the tool behind the drawer",
      ).toBe(0);

      await page.keyboard.press("Escape");
      await expect.poll(where).toBe("toggle");
      expect(
        await page.locator("#sidebar-toggle").getAttribute("aria-expanded"),
      ).toBe("false");
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);
