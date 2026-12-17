import { readFile } from "node:fs/promises";
import { ml_kem768, ml_kem1024 } from "@noble/post-quantum/ml-kem.js";
import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/ml-kem-keygen";

/**
 * The ML-KEM-768 key generator, beyond what the generic fixture checks: the
 * keys made in the browser work (checked here with the same library in
 * Node), the private key stays off the page until Reveal, and no key reaches
 * the network, the URL or storage.
 */
describe("ML-KEM-768 key generator", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];
  const requests: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
      acceptDownloads: true,
    });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("request", (request) =>
      requests.push(`${request.url()}\n${request.postData() ?? ""}`),
    );
    await page.goto(`${server.baseUrl}${ROUTE}`, { waitUntil: "networkidle" });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  const publicKey = () => page.locator("#ml-kem-public-key");
  const privateKey = () => page.locator("#ml-kem-private-key");
  const generate = () => page.getByRole("button", { name: /^Generate/ });

  /** Did any part of this key show up somewhere it should not? */
  function leaked(haystack: string, key: string) {
    const lower = haystack.toLowerCase();
    return [0, 600, key.length - 64].some((at) =>
      lower.includes(key.slice(at, at + 64).toLowerCase()),
    );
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
    expect(await privateKey().count()).toBe(0);

    await page.getByRole("button", { name: "Reveal" }).click();
    const secretHex = await privateKey().inputValue();
    expect(secretHex).toMatch(/^[0-9a-f]{4800}$/);
    // dk embeds ek at byte 1,152.
    expect(secretHex.slice(2304, 2304 + 2368)).toBe(publicHex);

    // The browser's keys agree on a shared secret in another runtime.
    const pk = Uint8Array.from(Buffer.from(publicHex, "hex"));
    const sk = Uint8Array.from(Buffer.from(secretHex, "hex"));
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(pk);
    expect(ml_kem768.decapsulate(cipherText, sk)).toEqual(sharedSecret);

    await page.getByRole("button", { name: "Hide" }).click();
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
      page.getByRole("button", { name: "Download" }).click(),
    ]);
    expect(file.suggestedFilename()).toBe("ml-kem-768-private-key-hex.txt");
    expect((await readFile(await file.path())).toString()).toBe(
      `${secretHex}\n`,
    );

    // Nothing about either key reaches a request, the URL or storage.
    const storage = await page.evaluate(() =>
      JSON.stringify([
        location.href,
        Object.entries(localStorage),
        Object.entries(sessionStorage),
        document.cookie,
      ]),
    );
    for (const key of [publicHex, secretHex]) {
      expect(leaked(storage, key)).toBe(false);
      expect(requests.some((request) => leaked(request, key))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });

  it("re-encodes the same keys as Base64", async () => {
    const publicHex = await publicKey().inputValue();
    await page.getByRole("radio", { name: "Base64" }).click();
    const publicB64 = await publicKey().inputValue();
    expect(publicB64).toHaveLength(1580);
    expect(Buffer.from(publicB64, "base64").toString("hex")).toBe(publicHex);
    expect(await page.getByText(/Base64 text file/).count()).toBe(1);

    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download" }).click(),
    ]);
    expect(file.suggestedFilename()).toBe("ml-kem-768-private-key-base64.txt");
    const secretB64 = (await readFile(await file.path())).toString().trim();
    expect(secretB64).toHaveLength(3200);
    expect(
      Buffer.from(secretB64, "base64").subarray(1152, 1152 + 1184),
    ).toEqual(Buffer.from(publicB64, "base64"));
    await page.getByRole("radio", { name: "Hex" }).click();
  });

  it("regenerates a different pair and hides the new private key", async () => {
    const before = await publicKey().inputValue();
    await page.getByRole("button", { name: "Reveal" }).click();
    await generate().click();
    await expect.poll(() => publicKey().inputValue()).not.toBe(before);
    expect(await privateKey().count()).toBe(0);
    expect(await page.getByRole("button", { name: "Reveal" }).count()).toBe(1);
  });

  it("switches parameter set without relabelling the pair on screen", async () => {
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
    await page.getByRole("button", { name: "Reveal" }).click();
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
      page.getByRole("button", { name: "Download" }).click(),
    ]);
    expect(file.suggestedFilename()).toBe("ml-kem-1024-private-key-hex.txt");
    await page.getByRole("radio", { name: "768" }).click();
  });

  it("clears both keys and returns focus to Generate", async () => {
    await page.getByRole("button", { name: "Clear both" }).click();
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
});
