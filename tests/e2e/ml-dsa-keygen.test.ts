import { readFile } from "node:fs/promises";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import {
  slh_dsa_sha2_128f,
  slh_dsa_shake_256s,
} from "@noble/post-quantum/slh-dsa.js";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CLIPBOARD_PERMISSIONS, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/ml-dsa-keygen";
const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));

/**
 * The ML-DSA & SLH-DSA key generator: keys made in a worker sign and verify
 * with the same library in Node, the private key stays out of the page until
 * Reveal and leaves only by Download, and nothing survives leaving the page.
 * Every test starts from a freshly loaded page.
 */
describe("ML-DSA & SLH-DSA key generator", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];
  const requests: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
      acceptDownloads: true,
    });
    await context.grantPermissions(CLIPBOARD_PERMISSIONS);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("request", (request) => {
      const url = request.url();
      let decoded = url;
      try {
        decoded = decodeURIComponent(url);
      } catch {
        // Not valid percent-encoding; the raw URL is searched.
      }
      requests.push(`${url}\n${decoded}\n${request.postData() ?? ""}`);
    });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await page.goto(`${server.baseUrl}${ROUTE}`, { waitUntil: "networkidle" });
  });

  const publicKey = () => page.locator("#sig-public-key");
  const privateKey = () => page.locator("#sig-private-key");
  // "Generate", or "Generating…" while a pair is being made.
  const generate = () => page.getByRole("button", { name: /^Generat(e|ing)/ });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });

  async function chooseSlh(label: RegExp) {
    await page.getByRole("radio", { name: "SLH-DSA" }).click();
    await page.locator("#sig-keygen-slh-set").click();
    await page.getByRole("option", { name: label }).click();
    // Until the list has closed, a click elsewhere is swallowed.
    await page.getByRole("listbox").waitFor({ state: "detached" });
  }

  it("generates a working ML-DSA-65 pair and keeps the private key hidden", async () => {
    await generate().click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("sig-public-key");
    const publicHex = await publicKey().inputValue();
    expect(publicHex).toMatch(/^[0-9a-f]{3904}$/);
    expect(
      await page
        .getByText(/Sizes checked: 1,952 bytes public, 4,032 bytes private/)
        .count(),
    ).toBe(1);
    const before = await page.content();
    expect(await privateKey().count()).toBe(0);

    await button("Reveal private key").click();
    const secretHex = await privateKey().inputValue();
    expect(secretHex).toMatch(/^[0-9a-f]{8064}$/);
    expect(before.includes(secretHex.slice(200, 264))).toBe(false);

    // The browser's keys sign and verify in another runtime.
    const message = new TextEncoder().encode("signed elsewhere");
    const signature = ml_dsa65.sign(message, fromHex(secretHex));
    expect(ml_dsa65.verify(signature, message, fromHex(publicHex))).toBe(true);

    // Copy takes the public key; the private key has none.
    expect(
      await page.getByRole("button", { name: "Copy to clipboard" }).count(),
    ).toBe(1);
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button("Download").click(),
    ]);
    expect(file.suggestedFilename()).toBe("ml-dsa-65-private-key-hex.txt");
    expect((await readFile(await file.path())).toString()).toBe(
      `${secretHex}\n`,
    );
    expect(pageErrors).toEqual([]);
  });

  it("generates SLH-DSA keys for the chosen set", async () => {
    await chooseSlh(/^SHA2-128f/);
    expect(
      await page
        .getByText("Click Generate to create an SLH-DSA-SHA2-128f key pair")
        .count(),
    ).toBe(1);
    await generate().click();
    await expect.poll(() => publicKey().count()).toBe(1);
    const publicHex = await publicKey().inputValue();
    expect(publicHex).toMatch(/^[0-9a-f]{64}$/);
    await button("Reveal private key").click();
    const secretHex = await privateKey().inputValue();
    expect(secretHex).toMatch(/^[0-9a-f]{128}$/);
    const message = new TextEncoder().encode("hash-based");
    const signature = slh_dsa_sha2_128f.sign(message, fromHex(secretHex));
    expect(
      slh_dsa_sha2_128f.verify(signature, message, fromHex(publicHex)),
    ).toBe(true);
  });

  it("generates an SLH-DSA-SHAKE-256s pair, a slow set, in a worker", async () => {
    await chooseSlh(/^SHAKE-256s/);
    await generate().click();
    await expect.poll(() => publicKey().count(), { timeout: 20_000 }).toBe(1);
    await button("Reveal private key").click();
    const publicHex = await publicKey().inputValue();
    const secretHex = await privateKey().inputValue();
    expect(publicHex).toHaveLength(128);
    expect(secretHex).toHaveLength(256);
    expect(fromHex(secretHex).subarray(64)).toEqual(fromHex(publicHex));
    expect(slh_dsa_shake_256s.lengths.publicKey).toBe(64);
  }, 60_000);

  it("drops a pair still being made when the algorithm changes", async () => {
    await chooseSlh(/^SHA2-128f/);
    // Hold back the worker's own script for two seconds, so the change below
    // always lands while the request is in flight. The page's scripts have
    // all loaded by now; the worker's is the next one fetched.
    const delayWorker = async (route: import("playwright-core").Route) => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.fallback().catch(() => {});
    };
    await page.context().route("**/_next/static/**", delayWorker);
    try {
      await generate().click();
      expect(await generate().textContent()).toMatch(/^Generating/);
      await page.getByRole("radio", { name: "ML-DSA" }).click();
      expect(await generate().textContent()).toMatch(/^Generate(?!ing)/);
      // The SLH-DSA answer, had it come, would be dropped: no key pair.
      await page.waitForTimeout(3500);
      expect(await publicKey().count()).toBe(0);
      expect(await page.getByText(/key pair generated/).count()).toBe(0);
    } finally {
      await page.context().unroute("**/_next/static/**", delayWorker);
    }
  }, 30_000);

  it("marks a pair outdated, not relabelled, when the algorithm changes", async () => {
    await generate().click();
    await expect.poll(() => publicKey().count()).toBe(1);
    await page.getByRole("radio", { name: "87" }).click();
    expect(await page.getByText(/algorithm changed/).count()).toBe(1);
    expect(await page.getByText("ML-DSA-65 Public Key").count()).toBe(1);
  });

  it("clears both keys and returns focus to Generate", async () => {
    await generate().click();
    await expect.poll(() => publicKey().count()).toBe(1);
    await page
      .locator('[data-slot="field-header"]', { hasText: "Public Key" })
      .getByRole("button", { name: "Clear both" })
      .click();
    await expect.poll(() => publicKey().count()).toBe(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.textContent))
      .toMatch(/^Generate/);
  });

  it("drops the keys and the announcement when the page is hidden for the back/forward cache", async () => {
    await generate().click();
    await expect.poll(() => publicKey().count()).toBe(1);
    await button("Reveal private key").click();
    const secretHex = await privateKey().inputValue();
    const live = page.locator('[data-slot="card"] [aria-live="polite"]');
    await expect.poll(() => live.textContent()).toMatch(/key pair generated/);
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await live.textContent()).toBe("");
    expect(await publicKey().count()).toBe(0);
    expect((await page.content()).includes(secretHex.slice(200, 264))).toBe(
      false,
    );
  });

  it("never lets a key reach a request, the URL or storage", async () => {
    await generate().click();
    await expect.poll(() => publicKey().count()).toBe(1);
    await button("Reveal private key").click();
    const keys = [
      await publicKey().inputValue(),
      await privateKey().inputValue(),
    ];
    await page.getByRole("radio", { name: "Base64" }).click();
    keys.push(await publicKey().inputValue(), await privateKey().inputValue());
    await page.goto(`${server.baseUrl}/about`, { waitUntil: "networkidle" });
    await page.goBack({ waitUntil: "networkidle" });
    const storage = await page.evaluate(() =>
      JSON.stringify([
        location.href,
        decodeURIComponent(location.href),
        history.state,
        Object.entries(localStorage),
        Object.entries(sessionStorage),
        document.cookie,
      ]),
    );
    for (const key of keys) {
      const probe = key.slice(100, 164);
      expect(storage.includes(probe)).toBe(false);
      expect(requests.some((request) => request.includes(probe))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });
});
