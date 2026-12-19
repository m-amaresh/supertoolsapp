import { readFile } from "node:fs/promises";
import { ml_dsa44, ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { slh_dsa_sha2_128f } from "@noble/post-quantum/slh-dsa.js";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CLIPBOARD_PERMISSIONS, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/sign-verify";
const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const utf8 = (text: string) => new TextEncoder().encode(text);

/**
 * PQC Sign & Verify, checked against the same library in Node: the page's
 * signatures verify there, Node's verify in the page, the context and
 * every input are bound, and private keys never leave the tab or survive
 * leaving it. Every test starts from a freshly loaded page.
 */
describe("PQC Sign & Verify", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];
  const requests: string[] = [];
  const nodeKeys = ml_dsa65.keygen();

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

  const field = (id: string) => page.locator(`#${id}`);
  const radio = (name: string) => page.getByRole("radio", { name });
  // "Sign" or "Signing…", "Verify" or "Verifying…".
  const signButton = () =>
    page.getByRole("button", { name: /^Sign(ing…)?(Ctrl|⌘|$)/ });
  const verifyButton = () =>
    page.getByRole("button", { name: /^Verify(ing…)?(Ctrl|⌘|$)/ });
  const alerts = (role: "alert" | "presentation") =>
    page.locator(`[data-slot="card"] [role="${role}"]`);
  const live = () => page.locator('[data-slot="card"] [aria-live="polite"]');

  async function sign() {
    await signButton().click();
    await expect.poll(() => field("sig-signature-output").count()).toBe(1);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("sig-signature-output");
    return field("sig-signature-output").inputValue();
  }

  async function verify() {
    await verifyButton().click();
    await expect
      .poll(
        async () =>
          (await alerts("presentation").count()) +
          (await alerts("alert").count()),
      )
      .toBeGreaterThan(0);
  }

  async function loadSample() {
    await page.getByRole("button", { name: "Load sample key pair" }).click();
    await expect
      .poll(() => live().textContent())
      .toMatch(/test key pair loaded/);
  }

  it("signs with a sample key pair, and the signature verifies elsewhere and here", async () => {
    await field("sig-message").fill("post-quantum hello");
    await loadSample();
    // The sample private key is not in the page until Reveal.
    expect(await field("sig-private-key").count()).toBe(0);
    const before = await page.content();
    const signature = await sign();
    expect(signature).toMatch(/^[0-9a-f]{6618}$/);
    expect(await alerts("presentation").textContent()).toMatch(
      /Signed with ML-DSA-65/,
    );

    await radio("Verify").click();
    const publicKey = await field("sig-public-key").inputValue();
    expect(publicKey).toMatch(/^[0-9a-f]{3904}$/);
    // Verify offers the new signature, and the message is shared.
    expect(await field("sig-signature-input").inputValue()).toBe(signature);
    expect(
      ml_dsa65.verify(
        fromHex(signature),
        utf8("post-quantum hello"),
        fromHex(publicKey),
      ),
    ).toBe(true);
    await verify();
    await expect
      .poll(() =>
        page.evaluate(
          () => (document.activeElement as HTMLElement | null)?.tabIndex,
        ),
      )
      .toBe(-1);
    expect(await alerts("presentation").textContent()).toMatch(
      /Signature is valid/,
    );
    await expect.poll(() => live().textContent()).toMatch(/valid/);

    // Any change to the message withdraws the verdict; verifying again
    // says it is invalid.
    await field("sig-message").fill("post-quantum hellO");
    expect(await alerts("presentation").count()).toBe(0);
    await verify();
    expect(await alerts("alert").textContent()).toMatch(/Signature is invalid/);

    await radio("Sign").click();
    await page.getByRole("button", { name: "Reveal private key" }).click();
    const secretKey = await field("sig-private-key").inputValue();
    expect(before.includes(secretKey.slice(200, 264))).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  it("verifies a signature made in Node, and rejects a changed one", async () => {
    const message = "made elsewhere";
    const signature = ml_dsa65.sign(utf8(message), nodeKeys.secretKey);
    await radio("Verify").click();
    await field("sig-message").fill(message);
    await field("sig-public-key").fill(hex(nodeKeys.publicKey));
    await field("sig-signature-input").fill(
      Buffer.from(signature).toString("base64"),
    );
    expect(await field("sig-signature-status").textContent()).toMatch(
      /ML-DSA-65 signature \(Base64\), 3,309 bytes/,
    );
    await verify();
    expect(await alerts("presentation").textContent()).toMatch(
      /Signature is valid/,
    );
    const changed = signature.slice();
    changed[50] ^= 1;
    await field("sig-signature-input").fill(hex(changed));
    await verify();
    expect(await alerts("alert").textContent()).toMatch(/invalid/);
  });

  it("signs deterministically on request, and hedged by default", async () => {
    await field("sig-message").fill("same message");
    await field("sig-private-key").fill(hex(nodeKeys.secretKey));
    const hedgedOne = await sign();
    const hedgedTwo = await sign();
    expect(hedgedOne).not.toBe(hedgedTwo);
    await page.getByRole("checkbox", { name: "Deterministic signing" }).click();
    const one = await sign();
    const two = await sign();
    expect(one).toBe(two);
    expect(one).toBe(
      hex(
        ml_dsa65.sign(utf8("same message"), nodeKeys.secretKey, {
          extraEntropy: false,
        }),
      ),
    );
  });

  it("binds the context string, and refuses one over 255 bytes", async () => {
    await field("sig-message").fill("with context");
    await field("sig-context").fill("invoice-v2");
    await field("sig-private-key").fill(hex(nodeKeys.secretKey));
    const signature = await sign();
    expect(
      ml_dsa65.verify(
        fromHex(signature),
        utf8("with context"),
        nodeKeys.publicKey,
        {
          context: utf8("invoice-v2"),
        },
      ),
    ).toBe(true);
    expect(
      ml_dsa65.verify(
        fromHex(signature),
        utf8("with context"),
        nodeKeys.publicKey,
      ),
    ).toBe(false);

    await field("sig-context").fill("é".repeat(128));
    expect(await field("sig-context-hint").textContent()).toMatch(
      /256 bytes of UTF-8: a context string is at most 255 bytes/,
    );
    await signButton().click();
    await expect
      .poll(() => alerts("alert").textContent())
      .toMatch(/at most 255 bytes/);
  });

  it("signs a file byte for byte and downloads the raw signature", async () => {
    const bytes = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
    await page
      .locator('[data-slot="field-header"]', { hasText: "Message to Sign" })
      .locator('input[type="file"]')
      .setInputFiles({
        name: "report.bin",
        mimeType: "application/octet-stream",
        buffer: bytes,
      });
    await expect.poll(() => page.getByText(/report\.bin · /).count()).toBe(1);
    await field("sig-private-key").fill(hex(nodeKeys.secretKey));
    const signature = await sign();
    expect(ml_dsa65.verify(fromHex(signature), bytes, nodeKeys.publicKey)).toBe(
      true,
    );
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download", exact: true }).click(),
    ]);
    expect(file.suggestedFilename()).toBe("ml-dsa-65.sig");
    expect(hex(await readFile(await file.path()))).toBe(signature);
  });

  it("verifies SLH-DSA, and names the algorithm a value belongs to", async () => {
    const slhKeys = slh_dsa_sha2_128f.keygen();
    const signature = slh_dsa_sha2_128f.sign(
      utf8("hash based"),
      slhKeys.secretKey,
    );
    await radio("Verify").click();
    await field("sig-message").fill("hash based");
    // An ML-DSA-44 public key under ML-DSA-65: the hint names ML-DSA-44.
    await field("sig-public-key").fill(hex(ml_dsa44.keygen().publicKey));
    expect(await field("sig-public-key-status").textContent()).toMatch(
      /It is the size of an ML-DSA-44 public key/,
    );
    await radio("SLH-DSA").click();
    await page.locator("#sig-slh-set").click();
    await page.getByRole("option", { name: /^SHA2-128f/ }).click();
    await page.getByRole("listbox").waitFor({ state: "detached" });
    await field("sig-public-key").fill(hex(slhKeys.publicKey));
    await field("sig-signature-input").fill(hex(signature));
    await verify();
    expect(await alerts("presentation").textContent()).toMatch(
      /SLH-DSA-SHA2-128f public key/,
    );
  });

  it("names a private key pasted as a public key and drops it on leaving", async () => {
    await radio("Verify").click();
    await field("sig-public-key").fill(hex(nodeKeys.secretKey));
    expect(await field("sig-public-key-status").textContent()).toMatch(
      /size of a private key, not a public key/,
    );
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await field("sig-public-key").inputValue()).toBe("");
  });

  it("drops the private key and the announcement when the page is hidden for the back/forward cache", async () => {
    await field("sig-message").fill("leaving");
    await loadSample();
    await page.getByRole("button", { name: "Reveal private key" }).click();
    const secretKey = await field("sig-private-key").inputValue();
    await sign();
    await expect.poll(() => live().textContent()).toMatch(/Signed with/);
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await live().textContent()).toBe("");
    expect(await field("sig-private-key").inputValue()).toBe("");
    expect((await page.content()).includes(secretKey.slice(200, 264))).toBe(
      false,
    );
  });

  it("keeps a signature typed while a signature file is still being read", async () => {
    await radio("Verify").click();
    // Hold file reads until the test releases them.
    await page.evaluate(() => {
      const real = Blob.prototype.arrayBuffer;
      const w = window as unknown as {
        __release: () => void;
        __restore: () => void;
      };
      let release = () => {};
      Blob.prototype.arrayBuffer = function (this: Blob) {
        return new Promise((resolve, reject) => {
          release = () => real.call(this).then(resolve, reject);
        });
      };
      w.__release = () => release();
      w.__restore = () => {
        Blob.prototype.arrayBuffer = real;
      };
    });
    await page
      .locator('section:has(#sig-signature-input) input[type="file"]')
      .setInputFiles({
        name: "x.sig",
        mimeType: "application/octet-stream",
        buffer: Buffer.from("abc"),
      });
    await field("sig-signature-input").fill("12345678");
    await page.evaluate(() =>
      (window as unknown as { __release: () => void }).__release(),
    );
    await page.waitForTimeout(100);
    expect(await field("sig-signature-input").inputValue()).toBe("12345678");
    await page.evaluate(() =>
      (window as unknown as { __restore: () => void }).__restore(),
    );
  });

  it("never lets a key or signature reach a request, the URL or storage", async () => {
    await field("sig-message").fill("private message text");
    await loadSample();
    await page.getByRole("button", { name: "Reveal private key" }).click();
    const values = [await field("sig-private-key").inputValue()];
    values.push(await sign());
    await radio("Base64").click();
    values.push(await field("sig-signature-output").inputValue());
    await radio("Verify").click();
    values.push(await field("sig-public-key").inputValue());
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
    for (const value of [...values, "private message text"]) {
      const probe = value.length > 64 ? value.slice(100, 164) : value;
      expect(storage.includes(probe)).toBe(false);
      expect(requests.some((request) => request.includes(probe))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });
});
