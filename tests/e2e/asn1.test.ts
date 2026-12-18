import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CLIPBOARD_PERMISSIONS, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/encode/asn1";

/**
 * The ASN.1 / DER Decoder: the ML-DSA sample, a PEM certificate and an
 * uploaded DER file decode into a tree that names its identifiers, BER is
 * refused with the offset, and Copy gives the text form.
 */
describe("ASN.1 / DER decoder", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    await context.grantPermissions(CLIPBOARD_PERMISSIONS);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await page.goto(`${server.baseUrl}${ROUTE}`, { waitUntil: "networkidle" });
  });

  const tree = () => page.locator('ul[aria-label="ASN.1 structure"]');

  it("decodes the sample: an ML-DSA-44 public key", async () => {
    await page
      .getByRole("button", { name: "Load sample", exact: true })
      .click();
    await expect
      .poll(() => tree().textContent())
      .toMatch(/2\.16\.840\.1\.101\.3\.4\.3\.17 \(ML-DSA-44\) · post-quantum/);
    expect(await page.locator("#asn1-input-hint").textContent()).toBe(
      "PEM PUBLIC KEY, 1,334 bytes of DER.",
    );
    expect(await tree().textContent()).toMatch(/BIT STRING 1,312 bytes/);
    const live = page.locator('[data-slot="card"] [aria-live="polite"]');
    await expect.poll(() => live.textContent()).toMatch(/Decoded 4 ASN\.1/);
    expect(pageErrors).toEqual([]);
  });

  it("decodes a DER file, and folds a SEQUENCE shut", async () => {
    // SEQUENCE { INTEGER 5, OCTET STRING { SEQUENCE { NULL } } }
    const fixed = Buffer.from("3009020105040430020500", "hex");
    await page
      .locator('[data-slot="field-header"]', { hasText: "ASN.1 to Decode" })
      .locator('input[type="file"]')
      .setInputFiles({
        name: "value.der",
        mimeType: "application/octet-stream",
        buffer: fixed,
      });
    await expect
      .poll(() => page.locator("#asn1-input-hint").textContent())
      .toBe("Binary DER, 11 bytes of DER.");
    expect(await tree().textContent()).toMatch(/INTEGER 5/);
    expect(await tree().textContent()).toMatch(/contains DER/);
    const outer = tree().locator("details").first();
    expect(await outer.getAttribute("open")).not.toBeNull();
    await outer.locator("summary").first().click();
    expect(await outer.getAttribute("open")).toBeNull();
  });

  it("refuses BER's indefinite length with the offset", async () => {
    await page.locator("#asn1-input").fill("30 80 05 00 00 00");
    await expect
      .poll(() =>
        page.locator('[data-slot="card"] [role="alert"]').textContent(),
      )
      .toMatch(/Indefinite length: this is BER, not DER \(at byte 0\)/);
    expect(await tree().count()).toBe(0);
  });

  it("copies the structure as text", async () => {
    await page.locator("#asn1-input").fill("3003020105");
    await expect.poll(() => tree().count()).toBe(1);
    await page.getByRole("button", { name: "Copy to clipboard" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "     0: hl=2 l=    3  SEQUENCE\n     2: hl=2 l=    1    INTEGER 5",
    );
  });
});
