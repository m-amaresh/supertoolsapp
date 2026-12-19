import { ml_kem768, ml_kem1024 } from "@noble/post-quantum/ml-kem.js";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/ml-kem-key-exchange";
const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

/**
 * The ML-KEM key exchange simulator, checked against the same library in
 * Node: Bob's ciphertext opens with Alice's private key to Bob's secret,
 * Alice recovers it, a changed ciphertext gives her another secret with no
 * error, and nothing leaves the page or survives leaving it. Every test
 * starts from a freshly loaded page.
 */
describe("ML-KEM key exchange simulator", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];
  const requests: string[] = [];
  /** Every key and secret seen, to scan for leaks at the end. */
  const seen = new Set<string>();

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    // Each URL also decoded: a Base64 value in a query string would be
    // percent-encoded and slip past a search of the raw URL.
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

  /** The one filled button: its label is the next step. */
  const run = () =>
    page.getByRole("button", {
      name: /^(Generate Alice's Keys|Bob Encapsulates|Alice Decapsulates|New Exchange)/,
    });
  const action = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (id: string) => page.locator(`#${id}`);
  const value = async (id: string) => {
    const text = await field(id).inputValue();
    seen.add(text);
    return text;
  };
  const focusedId = () => page.evaluate(() => document.activeElement?.id ?? "");
  const alerts = (role: "alert" | "presentation") =>
    page.locator(`[data-slot="card"] [role="${role}"]`);
  const live = () => page.locator('[data-slot="card"] [aria-live="polite"]');

  async function revealPrivateKey() {
    await action("Reveal private key").click();
    return value("kex-private-key");
  }

  it("walks through the exchange one step at a time", async () => {
    expect(await run().textContent()).toMatch(/^Generate Alice's Keys/);
    expect(
      await page
        .getByText("Click Generate Alice's Keys to start the exchange")
        .count(),
    ).toBe(1);

    await run().click();
    await expect.poll(focusedId).toBe("kex-public-key");
    const publicKey = await value("kex-public-key");
    expect(publicKey).toMatch(/^[0-9a-f]{2368}$/);
    expect(await run().textContent()).toMatch(/^Bob Encapsulates/);
    // The private key is not in the page until Reveal, and has no Copy.
    const before = await page.content();
    const secretKey = await revealPrivateKey();
    expect(secretKey).toMatch(/^[0-9a-f]{4800}$/);
    expect(before.includes(secretKey.slice(100, 164))).toBe(false);
    expect(secretKey.slice(2304, 2304 + 2368)).toBe(publicKey);
    expect(
      await page
        .locator('[data-slot="field-header"]', { hasText: "Private Key" })
        .getByRole("button", { name: "Copy to clipboard" })
        .count(),
    ).toBe(0);

    await run().click();
    await expect.poll(focusedId).toBe("kex-ciphertext");
    const cipherText = await value("kex-ciphertext");
    const bobSecret = await value("kex-bob-secret");
    expect(cipherText).toMatch(/^[0-9a-f]{2176}$/);
    expect(bobSecret).toMatch(/^[0-9a-f]{64}$/);
    // Bob's ciphertext opens with Alice's private key, in another runtime.
    expect(
      hex(ml_kem768.decapsulate(fromHex(cipherText), fromHex(secretKey))),
    ).toBe(bobSecret);
    expect(await field("kex-ciphertext-status").textContent()).toMatch(
      /Exactly what Bob sent/,
    );
    expect(await run().textContent()).toMatch(/^Alice Decapsulates/);

    await run().click();
    await expect.poll(focusedId).toBe("kex-alice-secret");
    expect(await value("kex-alice-secret")).toBe(bobSecret);
    expect(await alerts("presentation").textContent()).toMatch(
      /The secrets match/,
    );
    await expect.poll(() => live().textContent()).toMatch(/secrets match/);
    expect(await run().textContent()).toMatch(/^New Exchange/);
    expect(await action("Run All Steps").count()).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  it("gives Alice another secret, and no error, when the ciphertext is changed", async () => {
    await action("Run All Steps").click();
    await expect.poll(focusedId).toBe("kex-alice-secret");
    const bobSecret = await value("kex-bob-secret");
    const secretKey = await revealPrivateKey();

    await action("Tamper").click();
    const status = await field("kex-ciphertext-status").textContent();
    expect(status).toMatch(/Changed on the way: byte \d+ differs/);
    // The old verdict and Alice's old secret go with the change.
    expect(await field("kex-alice-secret").count()).toBe(0);
    expect(await alerts("presentation").count()).toBe(0);
    await expect.poll(() => live().textContent()).toMatch(/was flipped/);
    expect(await run().textContent()).toMatch(/^Alice Decapsulates/);

    const tampered = await value("kex-ciphertext");
    await run().click();
    const aliceSecret = await value("kex-alice-secret");
    expect(aliceSecret).toMatch(/^[0-9a-f]{64}$/);
    expect(aliceSecret).not.toBe(bobSecret);
    expect(aliceSecret).toBe(
      hex(ml_kem768.decapsulate(fromHex(tampered), fromHex(secretKey))),
    );
    expect(await alerts("presentation").textContent()).toMatch(
      /The secrets differ/,
    );
    // Implicit rejection: a warning about the mismatch, never an error.
    expect(await alerts("alert").count()).toBe(0);

    // Restore puts back exactly what Bob sent, and the secrets agree again.
    await action("Restore").click();
    expect(await field("kex-ciphertext-status").textContent()).toMatch(
      /Exactly what Bob sent/,
    );
    await run().click();
    expect(await value("kex-alice-secret")).toBe(bobSecret);
    expect(await alerts("presentation").textContent()).toMatch(
      /The secrets match/,
    );
    expect(pageErrors).toEqual([]);
  });

  it("checks a ciphertext typed into the wire before Alice uses it", async () => {
    await action("Run All Steps").click();
    await field("kex-ciphertext").fill("00ff");
    expect(await field("kex-ciphertext-status").textContent()).toMatch(
      /ML-KEM-768 ciphertext is 1,088 bytes/,
    );
    await run().click();
    await expect.poll(() => alerts("alert").count()).toBe(1);
    expect(await field("kex-alice-secret").count()).toBe(0);
    expect(await alerts("presentation").count()).toBe(0);
  });

  it("runs ML-KEM-1024 end to end and starts over on a size change", async () => {
    await action("Run All Steps").click();
    await page.getByRole("radio", { name: "1024" }).click();
    // Keys of one size cannot finish an exchange of another: all gone.
    expect(await field("kex-public-key").count()).toBe(0);
    expect(await run().textContent()).toMatch(/^Generate Alice's Keys/);
    expect(await live().textContent()).toBe("");

    await action("Run All Steps").click();
    expect(await value("kex-public-key")).toMatch(/^[0-9a-f]{3136}$/);
    const cipherText = await value("kex-ciphertext");
    expect(cipherText).toMatch(/^[0-9a-f]{3136}$/);
    const secretKey = await revealPrivateKey();
    expect(
      hex(ml_kem1024.decapsulate(fromHex(cipherText), fromHex(secretKey))),
    ).toBe(await value("kex-alice-secret"));
  });

  it("shows the same exchange in Base64 without changing it", async () => {
    await action("Run All Steps").click();
    const bobSecret = await value("kex-bob-secret");
    await page.getByRole("radio", { name: "Base64" }).click();
    const bobBase64 = await value("kex-bob-secret");
    expect(Buffer.from(bobBase64, "base64").toString("hex")).toBe(bobSecret);
    expect(await alerts("presentation").textContent()).toMatch(
      /The secrets match/,
    );
    expect(await field("kex-ciphertext-status").textContent()).toMatch(
      /Exactly what Bob sent/,
    );
  });

  it("clears everything with Start Over and returns focus to the run button", async () => {
    await action("Run All Steps").click();
    await action("Start Over").click();
    expect(await field("kex-public-key").count()).toBe(0);
    expect(await alerts("presentation").count()).toBe(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.textContent))
      .toMatch(/^Generate Alice's Keys/);
    expect(await live().textContent()).toBe("");
  });

  it("drops keys, secrets and the announcement when the page is hidden for the back/forward cache", async () => {
    await action("Run All Steps").click();
    const secretKey = await revealPrivateKey();
    const bobSecret = await value("kex-bob-secret");
    await expect.poll(() => live().textContent()).toMatch(/secrets match/);
    // This page stays alive, so it shows what Back would: Playwright's
    // browsers keep no back/forward cache, so a real Back reloads instead.
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await live().textContent()).toBe("");
    expect(await field("kex-public-key").count()).toBe(0);
    const html = await page.content();
    expect(html.includes(secretKey.slice(100, 164))).toBe(false);
    expect(html.includes(bobSecret)).toBe(false);

    // And a real round trip: no field comes back holding a key or secret.
    await action("Run All Steps").click();
    const again = await revealPrivateKey();
    await page.goto(`${server.baseUrl}/about`, { waitUntil: "networkidle" });
    await page.goBack({ waitUntil: "networkidle" });
    const values = await page.evaluate(() =>
      [...document.querySelectorAll("textarea")].map((t) => t.value),
    );
    for (const text of values) {
      expect(text.includes(again.slice(100, 164))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });

  it("never lets a key or secret reach a request, the URL or storage", async () => {
    // Its own run, in both encodings, so it holds without the tests above.
    await action("Run All Steps").click();
    await revealPrivateKey();
    for (const id of [
      "kex-public-key",
      "kex-bob-secret",
      "kex-ciphertext",
      "kex-alice-secret",
    ]) {
      await value(id);
    }
    await page.getByRole("radio", { name: "Base64" }).click();
    for (const id of [
      "kex-public-key",
      "kex-private-key",
      "kex-bob-secret",
      "kex-alice-secret",
    ]) {
      await value(id);
    }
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
    expect(seen.size).toBeGreaterThanOrEqual(8);
    for (const text of seen) {
      const probe = text.length > 64 ? text.slice(100, 164) : text;
      expect(storage.includes(probe)).toBe(false);
      expect(requests.some((request) => request.includes(probe))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });
});
