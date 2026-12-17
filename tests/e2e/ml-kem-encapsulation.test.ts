import { ml_kem768, ml_kem1024 } from "@noble/post-quantum/ml-kem.js";
import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/ml-kem-encapsulation";
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));

/**
 * ML-KEM Encapsulate & Decapsulate, checked against the same library in
 * Node: the browser's ciphertext opens with the Node key and the browser
 * opens Node's, a tampered ciphertext gives another secret without an
 * error (implicit rejection), and no key or secret leaves the page.
 */
describe("ML-KEM encapsulate and decapsulate", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];
  const requests: string[] = [];
  const keys = ml_kem768.keygen();

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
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

  const button = (name: string | RegExp) =>
    page.getByRole("button", { name }).first();
  const status = (id: string) => page.locator(`#${id}`).textContent();
  const errorAlerts = () =>
    page.locator('[data-slot="card"] [role="alert"]').count();

  async function revealSecret(which: "sent" | "received") {
    await button("Reveal").click();
    return page.locator(`#ml-kem-shared-secret-${which}`).inputValue();
  }

  it("encapsulates to a Node key, which recovers the same secret", async () => {
    await page.locator("#ml-kem-public-key-input").fill(hex(keys.publicKey));
    expect(await status("ml-kem-public-key-status")).toMatch(
      /ML-KEM-768 public key \(Hex\), 1,184 bytes, checks passed/,
    );
    await button(/^Encapsulate/).click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("ml-kem-ciphertext-output");

    const cipherText = await page
      .locator("#ml-kem-ciphertext-output")
      .inputValue();
    expect(cipherText).toMatch(/^[0-9a-f]{2176}$/);
    // Hidden until revealed: not in the page at all.
    expect(await page.locator("#ml-kem-shared-secret-sent").count()).toBe(0);
    const secret = await revealSecret("sent");
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(
      hex(ml_kem768.decapsulate(fromHex(cipherText), keys.secretKey)),
    ).toBe(secret);

    // Editing the key marks the result outdated rather than hiding it.
    await page.locator("#ml-kem-public-key-input").press("End");
    await page.keyboard.type(" ");
    expect(await page.getByText(/changed after this was made/).count()).toBe(1);
    expect(pageErrors).toEqual([]);
  });

  it("decapsulates a Node ciphertext with a Base64 private key", async () => {
    const sent = ml_kem768.encapsulate(keys.publicKey);
    await page.getByRole("radio", { name: "Decapsulate" }).click();
    await page
      .locator("#ml-kem-private-key-input")
      .fill(Buffer.from(keys.secretKey).toString("base64"));
    expect(await status("ml-kem-private-key-status")).toMatch(
      new RegExp(
        `private key \\(Base64\\), checks passed\\. Its public key starts ${hex(keys.publicKey).slice(0, 16)}`,
      ),
    );
    await page.locator("#ml-kem-ciphertext-input").fill(hex(sent.cipherText));
    await button(/^Decapsulate/).click();
    expect(await revealSecret("received")).toBe(hex(sent.sharedSecret));
    // No verdict: the success line says to compare, never "valid".
    const success = await page
      .locator('[role="presentation"]')
      .first()
      .textContent();
    expect(success).toMatch(/compare the secret with the sender/);
    expect(success).not.toMatch(/\bvalid\b/i);

    // Implicit rejection: one changed byte, a different secret, no error.
    const tampered = hex(sent.cipherText);
    const flipped = `${tampered[0] === "0" ? "1" : "0"}${tampered.slice(1)}`;
    await page.locator("#ml-kem-ciphertext-input").fill(flipped);
    await button(/^Decapsulate/).click();
    const rejected = await revealSecret("received");
    expect(rejected).toMatch(/^[0-9a-f]{64}$/);
    expect(rejected).not.toBe(hex(sent.sharedSecret));
    expect(rejected).toBe(
      hex(ml_kem768.decapsulate(fromHex(flipped), keys.secretKey)),
    );
    expect(await errorAlerts()).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  it("names the parameter set of a key pasted under the wrong one", async () => {
    await page.getByRole("radio", { name: "Encapsulate" }).click();
    const big = ml_kem1024.keygen();
    await page.locator("#ml-kem-public-key-input").fill(hex(big.publicKey));
    expect(await status("ml-kem-public-key-status")).toMatch(
      /An ML-KEM-768 public key is 1,184 bytes; this is 1,568 bytes as hex\. It is the size of an ML-KEM-1024 public key: choose 1024 above\./,
    );
    await button(/^Encapsulate/).click();
    await expect.poll(errorAlerts).toBe(1);

    await page.getByRole("radio", { name: "1024" }).click();
    await expect.poll(errorAlerts).toBe(0);
    await button(/^Encapsulate/).click();
    const cipherText = await page
      .locator("#ml-kem-ciphertext-output")
      .inputValue();
    expect(cipherText).toHaveLength(3136);
    expect(
      hex(ml_kem1024.decapsulate(fromHex(cipherText), big.secretKey)),
    ).toBe(await revealSecret("sent"));
    await page.getByRole("radio", { name: "768" }).click();
  });

  it("runs both halves in the browser with a sample key pair", async () => {
    await button("Load sample key pair").click();
    await button(/^Encapsulate/).click();
    const sent = await revealSecret("sent");

    // The fresh ciphertext is offered to Decapsulate until edited.
    await page.getByRole("radio", { name: "Decapsulate" }).click();
    await page.locator("#ml-kem-ciphertext-input").fill("");
    await page.getByRole("radio", { name: "Encapsulate" }).click();
    await button(/^Encapsulate/).click();
    const resent = await revealSecret("sent");
    expect(resent).not.toBe(sent);
    const cipherText = await page
      .locator("#ml-kem-ciphertext-output")
      .inputValue();
    await page.getByRole("radio", { name: "Decapsulate" }).click();
    // An edited (here emptied) field is not overwritten by a new result.
    expect(await page.locator("#ml-kem-ciphertext-input").inputValue()).toBe(
      "",
    );
    await page.locator("#ml-kem-ciphertext-input").fill(cipherText);
    await button(/^Decapsulate/).click();
    expect(await revealSecret("received")).toBe(resent);

    // Nothing about keys or secrets reaches a request, the URL or storage.
    const secretKey = await page
      .locator("#ml-kem-private-key-input")
      .inputValue();
    const storage = await page.evaluate(() =>
      JSON.stringify([
        location.href,
        Object.entries(localStorage),
        Object.entries(sessionStorage),
        document.cookie,
      ]),
    );
    for (const value of [
      secretKey.slice(100, 164),
      resent,
      cipherText.slice(0, 64),
    ]) {
      expect(storage.includes(value)).toBe(false);
      expect(requests.some((request) => request.includes(value))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });
});
