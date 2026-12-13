import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The second modes of existing tools: passphrases in the password generator,
 * Nano IDs in the UUID generator, and the WCAG contrast checker in the colour
 * converter. The generic fixtures only drive each page's default mode.
 */
describe("generator modes and contrast", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  async function open(route: string) {
    await page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
  }

  function header(label: string) {
    return page.locator('[data-slot="field-header"]', { hasText: label });
  }

  function lines(value: string) {
    return value.split("\n").filter(Boolean);
  }

  it("generates passphrases from the lazily loaded wordlist", async () => {
    await open("/tools/ids/password");
    await page.getByRole("radio", { name: "Passphrase" }).click();
    // Generate stays disabled until the wordlist chunk has loaded.
    const generate = page.getByRole("button", { name: /^Generate/ });
    await expect.poll(() => generate.isEnabled()).toBe(true);

    await page.getByRole("checkbox", { name: "Capitalize words" }).click();
    await generate.click();

    await expect.poll(() => header("Generated Passphrases").count()).toBe(1);
    const output = lines(await page.locator("#password-output").inputValue());
    expect(output).toHaveLength(5);
    for (const phrase of output) {
      // Six words, each capitalised. A handful of list words contain a
      // hyphen themselves (t-shirt), so count capitals, not hyphens.
      expect(phrase).toMatch(/^[A-Z][a-z-]*(-[A-Z][a-z-]*)+$/);
      expect(phrase.match(/[A-Z]/g)).toHaveLength(6);
    }
    expect(await header("Generated Passphrases").textContent()).toMatch(
      /77\.5 bits each/,
    );

    // The batch keeps its own label when the type is switched back.
    await page.getByRole("radio", { name: "Password" }).click();
    await expect.poll(() => page.getByText(/Settings changed/).count()).toBe(1);
    expect(await header("Generated Passphrases").count()).toBe(1);
    expect(pageErrors).toEqual([]);
  });

  it("generates Nano IDs with the chosen size and alphabet", async () => {
    await open("/tools/ids/uuid");
    await page.getByRole("radio", { name: "Nano ID" }).click();
    await page.getByRole("button", { name: /^Generate/ }).click();

    await expect.poll(() => header("Generated Nano IDs").count()).toBe(1);
    const [id] = lines(await page.locator("#uuid-output").inputValue());
    expect(id).toMatch(/^[A-Za-z0-9_-]{21}$/);

    await page.getByRole("combobox", { name: "Alphabet" }).click();
    await page.getByRole("option", { name: /^Hex/ }).click();
    await page.getByRole("combobox", { name: "Size" }).click();
    await page.getByRole("option", { name: "32", exact: true }).click();
    await expect.poll(() => page.getByText(/Settings changed/).count()).toBe(1);
    expect(await page.getByText("128 random bits per ID").count()).toBe(1);

    await page.getByRole("button", { name: /^Generate/ }).click();
    await expect
      .poll(
        async () => lines(await page.locator("#uuid-output").inputValue())[0],
      )
      .toMatch(/^[0-9a-f]{32}$/);
    expect(pageErrors).toEqual([]);
  });

  it("checks WCAG contrast against white, black and a chosen background", async () => {
    await open("/tools/data/color");
    await page.locator("#color-input").fill("#767676");

    await expect.poll(() => page.getByText("4.54:1").count()).toBe(1);
    expect(await page.getByText("on white (#ffffff)").count()).toBe(1);
    expect(await page.getByText("on black (#000000)").count()).toBe(1);
    expect(await page.getByText("your background").count()).toBe(0);

    // #777777 is 4.478:1 — truncated to 4.47, never rounded up to a pass.
    await page.locator("#color-background").fill("#ffffff");
    await page.locator("#color-input").fill("#777777");
    const row = page.locator('[data-slot="contrast-row"]', {
      hasText: "on your background (#ffffff)",
    });
    await expect.poll(() => row.getByText("4.47:1").count()).toBe(1);
    // Pass and fail are words for assistive tech, not just colour.
    expect(await row.locator("li").first().textContent()).toBe("AA fails");
    expect(await row.locator("li").nth(1).textContent()).toBe(
      "AA Large passes",
    );

    // Clear on the background empties only that field and keeps focus there.
    await header("Background to Check Contrast")
      .getByRole("button", { name: "Clear" })
      .click();
    expect(await page.locator("#color-background").inputValue()).toBe("");
    expect(await page.locator("#color-input").inputValue()).toBe("#777777");
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("color-background");
    expect(await page.getByText("your background").count()).toBe(0);

    await page.locator("#color-background").fill("not a colour");
    await expect
      .poll(() => page.getByText(/^Background: Unrecognized/).count())
      .toBe(1);
    expect(pageErrors).toEqual([]);
  });
});
