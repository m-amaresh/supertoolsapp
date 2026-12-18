import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import vectors from "../../src/lib/__fixtures__/x-wing/draft-11-vectors.json";
import { CLIPBOARD_PERMISSIONS, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/x-wing";
const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

/**
 * X-Wing Hybrid KEM: the draft's test vectors decapsulate to the draft's
 * secrets, the page's ciphertexts open in Node, a changed ciphertext gives
 * another secret without an error, and no key or secret leaves the page or
 * survives leaving it. Every test starts from a freshly loaded page.
 */
describe("X-Wing hybrid KEM", () => {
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

  const field = (id: string) => page.locator(`#${id}`);
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name }).first();
  const radio = (name: string) => page.getByRole("radio", { name });
  const alerts = (role: "alert" | "presentation") =>
    page.locator(`[data-slot="card"] [role="${role}"]`);

  async function revealSecret(which: "sent" | "received") {
    await button("Reveal shared secret").click();
    return field(`xwing-shared-secret-${which}`).inputValue();
  }

  it.each(vectors.vectors.map((v, i) => ({ ...v, n: i + 1 })))(
    "decapsulates draft vector $n to the draft's shared secret",
    async (v) => {
      await radio("Decapsulate").click();
      await field("xwing-private-key-input").fill(v.sk);
      await field("xwing-ciphertext-input").fill(v.ct);
      expect(await field("xwing-ciphertext-status").textContent()).toMatch(
        /X-Wing ciphertext \(Hex\), 1,120 bytes/,
      );
      await button(/^Decapsulate/).click();
      await expect
        .poll(() => page.evaluate(() => document.activeElement?.textContent))
        .toMatch(/Reveal/);
      expect(await revealSecret("received")).toBe(v.ss);
      expect(pageErrors).toEqual([]);
    },
  );

  it("encapsulates to the draft's public key, and Node opens the ciphertext", async () => {
    const v = vectors.vectors[2];
    await field("xwing-public-key-input").fill(v.pk);
    expect(await field("xwing-public-key-status").textContent()).toMatch(
      /X-Wing public key \(Hex\), 1,216 bytes, checks passed/,
    );
    await button(/^Encapsulate/).click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("xwing-ciphertext-output");
    const cipherText = await field("xwing-ciphertext-output").inputValue();
    expect(cipherText).toMatch(/^[0-9a-f]{2240}$/);
    expect(
      await page.getByText(/ML-KEM-768 1,088 bytes \+ X25519 32 bytes/).count(),
    ).toBe(1);
    const before = await page.content();
    const secret = await revealSecret("sent");
    expect(before.includes(secret)).toBe(false);
    expect(
      hex(ml_kem768_x25519.decapsulate(fromHex(cipherText), fromHex(v.sk))),
    ).toBe(secret);
  });

  it("gives another secret, and no error, for a changed ciphertext", async () => {
    const v = vectors.vectors[0];
    const changed = `${v.ct.slice(0, -2)}${v.ct.endsWith("00") ? "01" : "00"}`;
    await radio("Decapsulate").click();
    await field("xwing-private-key-input").fill(v.sk);
    await field("xwing-ciphertext-input").fill(changed);
    await button(/^Decapsulate/).click();
    const secret = await revealSecret("received");
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(secret).not.toBe(v.ss);
    expect(await alerts("alert").count()).toBe(0);
    // The page never calls a decapsulation genuine.
    expect(await page.locator('[data-slot="card"]').textContent()).not.toMatch(
      /\bvalid\b/i,
    );
  });

  it("keeps a sample private key out of the page until Reveal, and runs both halves", async () => {
    await button("Load sample key pair").click();
    await radio("Decapsulate").click();
    expect(await field("xwing-private-key-input").count()).toBe(0);
    await radio("Encapsulate").click();
    await button(/^Encapsulate/).click();
    const sent = await revealSecret("sent");
    await radio("Decapsulate").click();
    // The fresh ciphertext is offered to Decapsulate.
    await button(/^Decapsulate/).click();
    expect(await revealSecret("received")).toBe(sent);
    await button("Reveal private key").click();
    expect(await field("xwing-private-key-input").inputValue()).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });

  it("names a private key pasted as the public key and drops it on leaving", async () => {
    await field("xwing-public-key-input").fill(vectors.vectors[0].sk);
    expect(await field("xwing-public-key-status").textContent()).toMatch(
      /size of an X-Wing private key/,
    );
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await field("xwing-public-key-input").inputValue()).toBe("");
  });

  it("drops keys, secrets and the announcement when the page is hidden for the back/forward cache", async () => {
    await button("Load sample key pair").click();
    await button(/^Encapsulate/).click();
    const sent = await revealSecret("sent");
    const live = page.locator('[data-slot="card"] [aria-live="polite"]');
    await expect.poll(() => live.textContent()).toMatch(/Encapsulated/);
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await live.textContent()).toBe("");
    expect((await page.content()).includes(sent)).toBe(false);
    await radio("Decapsulate").click();
    expect(await field("xwing-private-key-input").inputValue()).toBe("");
  });

  it("never lets a key or secret reach a request, the URL or storage", async () => {
    const v = vectors.vectors[1];
    const values = [v.sk, v.ss];
    await radio("Decapsulate").click();
    await field("xwing-private-key-input").fill(v.sk);
    await field("xwing-ciphertext-input").fill(v.ct);
    await button(/^Decapsulate/).click();
    await revealSecret("received");
    await radio("Base64").click();
    values.push(await field("xwing-shared-secret-received").inputValue());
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
    for (const value of values) {
      expect(storage.includes(value)).toBe(false);
      expect(requests.some((request) => request.includes(value))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });
});
