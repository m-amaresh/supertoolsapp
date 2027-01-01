import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { toolDefinitions } from "../../src/lib/tools";
import { launchBrowser } from "./browser";
import { instrument, type ProbeWindow } from "./page-probe";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Every Paste button drops a clipboard read that answers after the field was
 * edited, and still lands one nobody interrupted. Buttons are found from the
 * page itself, so a tool added later is covered without a fixture. Each test
 * is named by its route (filter with `-t "<route>"`).
 */

const routes = toolDefinitions
  .filter((tool) => tool.available)
  .map((tool) => tool.href);

describe("paste sweep", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  let fields = 0;
  let swept = 0;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await context.addInitScript(instrument);
    page = await context.newPage();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  /** The next Paste reads `text`, but hears nothing until `answer`. */
  const copied = (text: string) =>
    page.evaluate((value) => {
      const { __probe: probe } = window as ProbeWindow;
      probe.clipboard = value;
      probe.hold("clipboard");
    }, text);
  const answer = async () => {
    await page.waitForFunction(
      () => (window as ProbeWindow).__probe.waiting("clipboard") > 0,
    );
    await page.evaluate(() =>
      (window as ProbeWindow).__probe.release("clipboard"),
    );
  };

  it.each(routes)(
    "%s drops a paste that answers after an edit",
    async (route) => {
      await page.goto(`${server.baseUrl}${route}`, {
        waitUntil: "networkidle",
      });
      const targets = await page
        .locator('[data-slot="field-header"]')
        .filter({ has: page.getByRole("button", { name: "Paste" }) })
        .evaluateAll((headers) =>
          headers.map((h) => h.querySelector("label")?.htmlFor ?? ""),
        );
      swept += 1;

      for (const id of targets) {
        expect(id, "a Paste button's field has no label").not.toBe("");
        fields += 1;
        const field = page.locator(`[id="${id}"]`);
        const paste = page
          .locator('[data-slot="field-header"]', {
            has: page.locator(`label[for="${id}"]`),
          })
          .getByRole("button", { name: "Paste" });

        // The user edits the field while the clipboard is still answering.
        await copied("late");
        await paste.click();
        await field.fill("edited");
        await answer();
        await page.waitForTimeout(100);
        expect(
          await field.inputValue(),
          `#${id}: a late paste overwrote an edit`,
        ).toBe("edited");

        // A paste nobody interrupts still lands.
        await copied("pasted");
        await paste.click();
        await answer();
        await expect
          .poll(() => field.inputValue(), {
            message: `#${id}: an uninterrupted paste was dropped`,
          })
          .toBe("pasted");
      }
    },
  );

  it("found the Paste buttons", ({ skip }) => {
    // Only a run of every route can count them.
    if (swept < routes.length) skip();
    // 32 tools have a Paste button today; a collapse to none means the
    // locator broke, not that the tools are safe.
    expect(fields).toBeGreaterThanOrEqual(32);
  });
});
