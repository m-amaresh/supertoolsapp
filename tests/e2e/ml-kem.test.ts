import { readFile } from "node:fs/promises";
import { ml_kem768, ml_kem1024 } from "@noble/post-quantum/ml-kem.js";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CLIPBOARD_PERMISSIONS, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/ml-kem-keygen";

/**
 * The ML-KEM key generator, beyond what the generic fixture checks: the
 * keys made in the browser work (checked with the same library in Node),
 * the private key stays off the page until Reveal, leaving the page drops
 * it, and no key reaches the network, the URL or storage. Every test starts
 * from a freshly loaded page.
 */
describe("ML-KEM key generator", () => {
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
    // Each URL also decoded: a Base64 key in a query string would be
    // percent-encoded (+, /, =) and slip past a search of the raw URL.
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

  const publicKey = () => page.locator("#ml-kem-public-key");
  const privateKey = () => page.locator("#ml-kem-private-key");
  const generate = () => page.getByRole("button", { name: /^Generate/ });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });

  /** Did any part of this key show up somewhere it should not? */
  function leaked(haystack: string, key: string) {
    const lower = haystack.toLowerCase();
    return [0, 600, key.length - 64].some((at) =>
      lower.includes(key.slice(at, at + 64).toLowerCase()),
    );
  }

  /** Generate, reveal and hide again; returns both keys as hex. */
  async function generatePair() {
    await generate().click();
    await expect.poll(() => publicKey().count()).toBe(1);
    const publicHex = await publicKey().inputValue();
    await button("Reveal private key").click();
    const secretHex = await privateKey().inputValue();
    await button("Hide private key").click();
    return { publicHex, secretHex };
  }

  it("generates a working key pair and keeps the private key hidden", async () => {
    await generate().click();
    await expect.poll(() => publicKey().count()).toBe(1);
    // Focus moves to the result, as on every manual tool.
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("ml-kem-public-key");

    const publicHex = await publicKey().inputValue();
    expect(publicHex).toMatch(/^[0-9a-f]{2368}$/);
    expect(
      await page
        .getByText(/Sizes checked: 1,184 bytes public, 2,400 bytes private/)
        .count(),
    ).toBe(1);
    // Before Reveal, nothing of the private key is anywhere in the page.
    const before = await page.content();
    expect(await privateKey().count()).toBe(0);

    await button("Reveal private key").click();
    const secretHex = await privateKey().inputValue();
    expect(secretHex).toMatch(/^[0-9a-f]{4800}$/);
    expect(leaked(before, secretHex)).toBe(false);
    // dk embeds ek at byte 1,152.
    expect(secretHex.slice(2304, 2304 + 2368)).toBe(publicHex);

    // The browser's keys agree on a shared secret in another runtime.
    const pk = Uint8Array.from(Buffer.from(publicHex, "hex"));
    const sk = Uint8Array.from(Buffer.from(secretHex, "hex"));
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(pk);
    expect(ml_kem768.decapsulate(cipherText, sk)).toEqual(sharedSecret);

    await button("Hide private key").click();
    expect(await privateKey().count()).toBe(0);
    expect(leaked(await page.content(), secretHex)).toBe(false);

    // Copy takes the public key; there is no Copy for the private key.
    const copy = page.getByRole("button", { name: "Copy to clipboard" });
    expect(await copy.count()).toBe(1);
    await copy.click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      publicHex,
    );

    // Download exports the private key explicitly, in the chosen encoding.
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button("Download").click(),
    ]);
    expect(file.suggestedFilename()).toBe("ml-kem-768-private-key-hex.txt");
    expect((await readFile(await file.path())).toString()).toBe(
      `${secretHex}\n`,
    );

    // Nothing about either key, in either encoding, reaches a request, the
    // URL, history or storage.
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
    const base64 = (hex: string) => Buffer.from(hex, "hex").toString("base64");
    for (const key of [
      publicHex,
      secretHex,
      base64(publicHex),
      base64(secretHex),
    ]) {
      expect(leaked(storage, key)).toBe(false);
      expect(requests.some((request) => leaked(request, key))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });

  it("keeps a gap between the result alert and the Generate button", async () => {
    await generate().click();
    const alert = page.locator('[data-slot="tool-status-stack"]');
    await expect.poll(() => alert.count()).toBe(1);
    const alertBox = await alert.boundingBox();
    const buttonBox = await generate().boundingBox();
    expect(alertBox && buttonBox).toBeTruthy();
    if (alertBox && buttonBox) {
      expect(
        buttonBox.y - (alertBox.y + alertBox.height),
      ).toBeGreaterThanOrEqual(12);
    }
  });

  it("re-encodes the same keys as Base64", async () => {
    const { publicHex } = await generatePair();
    await page.getByRole("radio", { name: "Base64" }).click();
    const publicB64 = await publicKey().inputValue();
    expect(publicB64).toHaveLength(1580);
    expect(Buffer.from(publicB64, "base64").toString("hex")).toBe(publicHex);
    expect(await page.getByText(/Base64 text file/).count()).toBe(1);

    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button("Download").click(),
    ]);
    expect(file.suggestedFilename()).toBe("ml-kem-768-private-key-base64.txt");
    const secretB64 = (await readFile(await file.path())).toString().trim();
    expect(secretB64).toHaveLength(3200);
    expect(
      Buffer.from(secretB64, "base64").subarray(1152, 1152 + 1184),
    ).toEqual(Buffer.from(publicB64, "base64"));
  });

  it("regenerates a different pair and hides the new private key", async () => {
    const { publicHex } = await generatePair();
    await button("Reveal private key").click();
    await generate().click();
    await expect.poll(() => publicKey().inputValue()).not.toBe(publicHex);
    expect(await privateKey().count()).toBe(0);
    expect(await button("Reveal private key").count()).toBe(1);
  });

  it("switches parameter set without relabelling the pair on screen", async () => {
    await generatePair();
    await page.getByRole("radio", { name: "1024" }).click();
    // The ML-KEM-768 pair stays, labelled as what it is.
    await expect
      .poll(() => page.getByText(/parameter set changed/).count())
      .toBe(1);
    expect(await page.getByText("ML-KEM-768 Public Key").count()).toBe(1);

    await generate().click();
    await expect
      .poll(() => page.getByText("ML-KEM-1024 Public Key").count())
      .toBe(1);
    expect(await page.getByText(/parameter set changed/).count()).toBe(0);
    expect(
      await page
        .getByText(/Sizes checked: 1,568 bytes public, 3,168 bytes private/)
        .count(),
    ).toBe(1);

    const publicHex = await publicKey().inputValue();
    expect(publicHex).toMatch(/^[0-9a-f]{3136}$/);
    await button("Reveal private key").click();
    const secretHex = await privateKey().inputValue();
    expect(secretHex).toMatch(/^[0-9a-f]{6336}$/);
    const { cipherText, sharedSecret } = ml_kem1024.encapsulate(
      Uint8Array.from(Buffer.from(publicHex, "hex")),
    );
    expect(cipherText).toHaveLength(1568);
    expect(
      ml_kem1024.decapsulate(
        cipherText,
        Uint8Array.from(Buffer.from(secretHex, "hex")),
      ),
    ).toEqual(sharedSecret);

    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button("Download").click(),
    ]);
    expect(file.suggestedFilename()).toBe("ml-kem-1024-private-key-hex.txt");
  });

  it("clears both keys from the public key's header and revokes downloads", async () => {
    await generatePair();
    // Record Blob URLs as they are made and revoked.
    await page.evaluate(() => {
      const log = { made: [] as string[], revoked: [] as string[] };
      Object.assign(window, { blobLog: log });
      const make = URL.createObjectURL.bind(URL);
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (blob: Blob | MediaSource) => {
        const url = make(blob);
        log.made.push(url);
        return url;
      };
      URL.revokeObjectURL = (url: string) => {
        log.revoked.push(url);
        revoke(url);
      };
    });
    await Promise.all([
      page.waitForEvent("download"),
      button("Download").click(),
    ]);

    // Clear both sits beside Copy on the public key, not in the run row.
    const header = page.locator('[data-slot="field-header"]', {
      hasText: "Public Key",
    });
    await header.getByRole("button", { name: "Clear both" }).click();
    const log = await page.evaluate(
      () =>
        (
          window as unknown as {
            blobLog: { made: string[]; revoked: string[] };
          }
        ).blobLog,
    );
    expect(log.made).toHaveLength(1);
    // Revoked at once, not a second later.
    expect(log.revoked).toContain(log.made[0]);

    await expect.poll(() => publicKey().count()).toBe(0);
    expect(
      await page
        .getByText("Click Generate to create an ML-KEM-768 key pair")
        .count(),
    ).toBe(1);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.textContent))
      .toMatch(/^Generate/);
    expect(pageErrors).toEqual([]);
  });

  it.each(["pagehide", "Generate"] as const)(
    "revokes a pending download's Blob URL at once on %s",
    async (trigger) => {
      await generatePair();
      // Download, then leave or regenerate, in one synchronous step: the
      // link's own one-second timer cannot have revoked it yet.
      const log = await page.evaluate((trigger) => {
        const made: string[] = [];
        const revoked: string[] = [];
        const make = URL.createObjectURL.bind(URL);
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = (blob: Blob | MediaSource) => {
          const url = make(blob);
          made.push(url);
          return url;
        };
        URL.revokeObjectURL = (url: string) => {
          revoked.push(url);
          revoke(url);
        };
        // Only the Blob URL's lifetime is under test (other tests check the
        // file). Stop the link from starting a real download: one still
        // starting when the next test navigates fails it in Firefox.
        HTMLAnchorElement.prototype.click = () => {};
        const buttons = [...document.querySelectorAll("button")];
        const named = (text: string) =>
          buttons.find((b) => b.textContent?.trim().startsWith(text));
        named("Download")?.click();
        if (trigger === "pagehide") {
          window.dispatchEvent(
            new PageTransitionEvent("pagehide", { persisted: true }),
          );
        } else {
          named("Generate")?.click();
        }
        return { made, revoked };
      }, trigger);
      expect(log.made).toHaveLength(1);
      expect(log.revoked).toContain(log.made[0]);
    },
  );

  it("drops the keys when the page is hidden for the back/forward cache", async () => {
    const { secretHex } = await generatePair();
    await button("Reveal private key").click();
    const live = page.locator('[data-slot="card"] [aria-live="polite"]');
    await expect.poll(() => live.textContent()).toMatch(/key pair generated/);
    // What a browser does before freezing the page for Back. This page stays
    // alive, so it shows what Back would: Playwright's browsers keep no
    // back/forward cache, so the real Back below reloads instead.
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await live.textContent()).toBe("");
    expect(await publicKey().count()).toBe(0);
    expect(await privateKey().count()).toBe(0);
    expect(leaked(await page.content(), secretHex)).toBe(false);

    // And a real round trip through another document and Back.
    // No field may come back holding the private key (WebKit restores form
    // fields into a reloaded page), and the announcement goes with the keys.
    const again = await generatePair();
    await button("Reveal private key").click();
    await page.goto(`${server.baseUrl}/about`, { waitUntil: "networkidle" });
    await page.goBack({ waitUntil: "networkidle" });
    expect(new URL(page.url()).pathname).toBe(ROUTE);
    expect(await publicKey().count()).toBe(0);
    expect(await button("Reveal private key").count()).toBe(0);
    const values = await page.evaluate(() =>
      [...document.querySelectorAll("textarea")].map((t) => t.value),
    );
    for (const value of values) {
      expect(leaked(value, again.secretHex)).toBe(false);
    }
    expect(
      await page
        .locator('[data-slot="card"] [aria-live="polite"]')
        .textContent(),
    ).toBe("");
    expect(pageErrors).toEqual([]);
  });
});
