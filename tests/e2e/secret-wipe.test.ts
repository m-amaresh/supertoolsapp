import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The Hash and JWT tools drop their secrets when the page is hidden for the
 * back/forward cache, where unmount never runs. TOTP and the post-quantum
 * tools check the same in their own files. The secrets are made up.
 */

const SECRET = "wipe-test-secret-with-at-least-32-bytes";

describe("secrets when the page is left", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    page = await browser.newPage();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  const open = (route: string) =>
    page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
  const hide = () =>
    page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      );
    });

  it("Hash drops the HMAC key and the HMACs, and keeps the text", async () => {
    await open("/tools/encode/hash");
    await page.fill("#hash-input-text", "abc");
    await page.getByRole("checkbox", { name: "Enable HMAC" }).click();
    await page.fill("#hash-hmac-key", SECRET);
    const prompt = page.getByText(
      "Enter an HMAC key to generate keyed hashes.",
    );
    await expect.poll(() => prompt.count()).toBe(0);
    await hide();
    expect(await page.inputValue("#hash-hmac-key")).toBe("");
    expect(await prompt.count()).toBe(1);
    expect(await page.inputValue("#hash-input-text")).toBe("abc");
    // A run started with the key may not bring its HMACs back.
    await page.fill("#hash-hmac-key", SECRET);
    await hide();
    await page.waitForTimeout(800);
    expect(await prompt.count()).toBe(1);
  });

  it("JWT Verify drops the token, the key and the verdict", async () => {
    await open("/tools/encode/jwt-verify");
    await page.getByRole("button", { name: "Load sample" }).click();
    await expect.poll(() => page.inputValue("#jwt-verify-token")).not.toBe("");
    await page.getByRole("button", { name: /^Verify/ }).click();
    const verdict = page
      .locator('[data-slot="card"]')
      .getByText(/Signature verified/);
    await expect.poll(() => verdict.count()).toBeGreaterThan(0);
    await hide();
    expect(await page.inputValue("#jwt-verify-token")).toBe("");
    expect(await page.inputValue("#jwt-verify-key")).toBe("");
    expect(await verdict.count()).toBe(0);
  });

  it("JWT Sign drops the key and the signed token", async () => {
    await open("/tools/encode/jwt-verify");
    await page.getByRole("radio", { name: "Sign" }).click();
    await page.fill("#jwt-verify-payload", '{"sub":"1"}');
    await page.fill("#jwt-verify-key", SECRET);
    await page.getByRole("button", { name: /^Sign/ }).click();
    await expect.poll(() => page.inputValue("#jwt-verify-output")).not.toBe("");
    await hide();
    expect(await page.inputValue("#jwt-verify-key")).toBe("");
    expect(await page.inputValue("#jwt-verify-output")).toBe("");
    expect((await page.content()).includes(SECRET)).toBe(false);
  });
});
