import { ml_kem768, ml_kem1024 } from "@noble/post-quantum/ml-kem.js";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CLIPBOARD_PERMISSIONS, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/ml-kem-encapsulation";
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));

/**
 * ML-KEM Encapsulate & Decapsulate, checked against the same library in
 * Node: the browser's ciphertext opens with the Node key and the browser
 * opens Node's, a tampered ciphertext gives another secret without an
 * error (implicit rejection), results go stale only when their inputs
 * change, and no key or secret leaves the page or survives leaving it.
 * Every test starts from a freshly loaded page.
 */
describe("ML-KEM encapsulate and decapsulate", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];
  const requests: string[] = [];
  /** Every key, ciphertext and secret seen, to scan for leaks at the end. */
  const seen = new Set<string>();
  const keys = ml_kem768.keygen();

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    await context.grantPermissions(CLIPBOARD_PERMISSIONS);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("request", (request) =>
      requests.push(`${request.url()}\n${request.postData() ?? ""}`),
    );
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await page.goto(`${server.baseUrl}${ROUTE}`, { waitUntil: "networkidle" });
  });

  const button = (name: string | RegExp) =>
    page.getByRole("button", { name }).first();
  const radio = (name: string) => page.getByRole("radio", { name });
  const status = (id: string) => page.locator(`#${id}`).textContent();
  const cardAlerts = (role: "alert" | "presentation") =>
    page.locator(`[data-slot="card"] [role="${role}"]`);
  const field = (id: string) => page.locator(`#${id}`);

  async function revealSecret(which: "sent" | "received") {
    await button("Reveal").click();
    const value = await field(`ml-kem-shared-secret-${which}`).inputValue();
    seen.add(value);
    return value;
  }

  it("encapsulates to a Node key, which recovers the same secret", async () => {
    await field("ml-kem-public-key-input").fill(hex(keys.publicKey));
    expect(await status("ml-kem-public-key-status")).toMatch(
      /ML-KEM-768 public key \(Hex\), 1,184 bytes, checks passed/,
    );
    await button(/^Encapsulate/).click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("ml-kem-ciphertext-output");

    const cipherText = await field("ml-kem-ciphertext-output").inputValue();
    expect(cipherText).toMatch(/^[0-9a-f]{2176}$/);
    // Hidden until revealed: not in the page at all.
    const before = await page.content();
    const secret = await revealSecret("sent");
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(before.includes(secret)).toBe(false);
    expect(
      hex(ml_kem768.decapsulate(fromHex(cipherText), keys.secretKey)),
    ).toBe(secret);

    // Editing the key marks the result outdated and drops the success line.
    expect(await cardAlerts("presentation").count()).toBe(1);
    await field("ml-kem-public-key-input").press("End");
    await page.keyboard.type(" ");
    expect(await page.getByText(/changed after this was made/).count()).toBe(1);
    expect(await cardAlerts("presentation").count()).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  it("hides the old success when a new run fails", async () => {
    await field("ml-kem-public-key-input").fill(hex(keys.publicKey));
    await button(/^Encapsulate/).click();
    await expect.poll(() => cardAlerts("presentation").count()).toBe(1);
    await field("ml-kem-public-key-input").fill("00");
    await button(/^Encapsulate/).click();
    await expect.poll(() => cardAlerts("alert").count()).toBe(1);
    expect(await cardAlerts("presentation").count()).toBe(0);
  });

  it("decapsulates a Node ciphertext with a Base64 private key", async () => {
    const sent = ml_kem768.encapsulate(keys.publicKey);
    await radio("Decapsulate").click();
    await field("ml-kem-private-key-input").fill(
      Buffer.from(keys.secretKey).toString("base64"),
    );
    expect(await status("ml-kem-private-key-status")).toMatch(
      new RegExp(
        `private key \\(Base64\\), checks passed\\. Its public key starts ${hex(keys.publicKey).slice(0, 16)}`,
      ),
    );
    await field("ml-kem-ciphertext-input").fill(hex(sent.cipherText));
    await button(/^Decapsulate/).click();
    // Focus lands on Reveal: visible, and the next thing to press.
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.textContent))
      .toMatch(/Reveal/);
    expect(await revealSecret("received")).toBe(hex(sent.sharedSecret));
    // No verdict, and no green tick: decapsulation proves nothing.
    expect(await cardAlerts("presentation").count()).toBe(0);
    // The tool card's visible text (the FAQ below explains this in words).
    expect(await page.locator('[data-slot="card"]').textContent()).not.toMatch(
      /\bvalid\b/i,
    );

    // Implicit rejection: one changed byte, a different secret, no error.
    const tampered = hex(sent.cipherText);
    const flipped = `${tampered[0] === "0" ? "1" : "0"}${tampered.slice(1)}`;
    await field("ml-kem-ciphertext-input").fill(flipped);
    await button(/^Decapsulate/).click();
    const rejected = await revealSecret("received");
    expect(rejected).toMatch(/^[0-9a-f]{64}$/);
    expect(rejected).not.toBe(hex(sent.sharedSecret));
    expect(rejected).toBe(
      hex(ml_kem768.decapsulate(fromHex(flipped), keys.secretKey)),
    );
    expect(await cardAlerts("alert").count()).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  it("names the parameter set of a key pasted under the wrong one", async () => {
    const big = ml_kem1024.keygen();
    await field("ml-kem-public-key-input").fill(hex(big.publicKey));
    expect(await status("ml-kem-public-key-status")).toMatch(
      /An ML-KEM-768 public key is 1,184 bytes; this is 1,568 bytes as hex\. It is the size of an ML-KEM-1024 public key: choose 1024 above\./,
    );
    await button(/^Encapsulate/).click();
    await expect.poll(() => cardAlerts("alert").count()).toBe(1);

    await radio("1024").click();
    await expect.poll(() => cardAlerts("alert").count()).toBe(0);
    await button(/^Encapsulate/).click();
    const cipherText = await field("ml-kem-ciphertext-output").inputValue();
    expect(cipherText).toHaveLength(3136);
    expect(
      hex(ml_kem1024.decapsulate(fromHex(cipherText), big.secretKey)),
    ).toBe(await revealSecret("sent"));
  });

  it("offers the fresh ciphertext to Decapsulate and keeps it current across encodings", async () => {
    await button("Load sample key pair").click();
    await button(/^Encapsulate/).click();
    const cipherText = await field("ml-kem-ciphertext-output").inputValue();
    const sent = await revealSecret("sent");

    await radio("Decapsulate").click();
    expect(await field("ml-kem-ciphertext-input").inputValue()).toBe(
      cipherText,
    );
    seen.add(await field("ml-kem-private-key-input").inputValue());
    await button(/^Decapsulate/).click();
    expect(await revealSecret("received")).toBe(sent);

    // Output Encoding changes how the prefill is shown, not what it is.
    await radio("Base64").click();
    expect(
      Buffer.from(
        await field("ml-kem-ciphertext-input").inputValue(),
        "base64",
      ).toString("hex"),
    ).toBe(cipherText);
    expect(
      await page.getByText(/changed after this was recovered/).count(),
    ).toBe(0);

    // An edited field is not overwritten by a later encapsulation.
    await field("ml-kem-ciphertext-input").fill("");
    await radio("Encapsulate").click();
    await button(/^Encapsulate/).click();
    await radio("Decapsulate").click();
    expect(await field("ml-kem-ciphertext-input").inputValue()).toBe("");
    expect(pageErrors).toEqual([]);
  });

  it("drops the old ciphertext when a new sample pair is loaded", async () => {
    await button("Load sample key pair").click();
    await button(/^Encapsulate/).click();
    await button("Load sample key pair").click();
    await radio("Decapsulate").click();
    expect(await field("ml-kem-ciphertext-input").inputValue()).toBe("");
  });

  it("keeps a ciphertext the user entered when a sample pair is loaded", async () => {
    const typed = hex(ml_kem768.encapsulate(keys.publicKey).cipherText);
    await radio("Decapsulate").click();
    await field("ml-kem-ciphertext-input").fill(typed);
    await button("Load sample key pair").click();
    await radio("Encapsulate").click();
    await radio("Decapsulate").click();
    expect(await field("ml-kem-ciphertext-input").inputValue()).toBe(typed);
  });

  it("clears its announcement with the result", async () => {
    await button("Load sample key pair").click();
    await button(/^Encapsulate/).click();
    await radio("Decapsulate").click();
    await button(/^Decapsulate/).click();
    const live = page.locator('[data-slot="card"] [aria-live="polite"]');
    await expect.poll(() => live.textContent()).toMatch(/Decapsulated/);
    await page
      .locator('[data-slot="field-header"]', { hasText: "Ciphertext to" })
      .getByRole("button", { name: "Clear" })
      .click();
    await expect.poll(() => live.textContent()).toBe("");

    // A new parameter set outdates the result, and its announcement goes.
    await radio("Encapsulate").click();
    await button(/^Encapsulate/).click();
    await expect.poll(() => live.textContent()).toMatch(/Encapsulated/);
    await radio("1024").click();
    await expect.poll(() => live.textContent()).toBe("");
  });

  it("refuses text over the input limit without storing it", async () => {
    await field("ml-kem-public-key-input").fill("a".repeat(20_000));
    await expect.poll(() => cardAlerts("alert").count()).toBe(1);
    expect(await cardAlerts("alert").textContent()).toMatch(/over 16 KB/);
    expect(await field("ml-kem-public-key-input").inputValue()).toBe("");
  });

  it("drops private keys and secrets when the page is hidden for the back/forward cache", async () => {
    await button("Load sample key pair").click();
    await button(/^Encapsulate/).click();
    const sent = await revealSecret("sent");
    await radio("Decapsulate").click();
    const secretKey = await field("ml-kem-private-key-input").inputValue();
    expect(secretKey).toHaveLength(4800);
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await field("ml-kem-private-key-input").inputValue()).toBe("");
    const html = await page.content();
    expect(html.includes(secretKey.slice(100, 164))).toBe(false);
    expect(html.includes(sent)).toBe(false);
  });

  it("restores no private key or secret into any field after leaving and coming Back", async () => {
    await button("Load sample key pair").click();
    const publicKey = await field("ml-kem-public-key-input").inputValue();
    await button(/^Encapsulate/).click();
    const sent = await revealSecret("sent");
    await radio("Decapsulate").click();
    const secretKey = await field("ml-kem-private-key-input").inputValue();
    expect(secretKey).toHaveLength(4800);
    await button(/^Decapsulate/).click();
    const received = await revealSecret("received");
    expect(received).toBe(sent);

    // A real document navigation and Back: the page may come from the
    // back/forward cache, or be reloaded with the browser restoring form
    // fields. Either way no field may hold a private key or a secret, and
    // a restored value must not sit in a field meant for something else.
    await page.goto(`${server.baseUrl}/about`, { waitUntil: "networkidle" });
    await page.goBack({ waitUntil: "networkidle" });
    const probes = [secretKey.slice(100, 164), sent];
    const fieldValues = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("textarea")].map((t) => ({
          id: t.id,
          value: t.value,
        })),
      );
    expect(
      await page
        .locator('[data-slot="card"] [aria-live="polite"]')
        .textContent(),
    ).toBe("");
    for (const next of ["Encapsulate", "Decapsulate", "Encapsulate"]) {
      for (const { id, value } of await fieldValues()) {
        for (const probe of probes) expect(value.includes(probe)).toBe(false);
        if (id === "ml-kem-public-key-input" && value) {
          expect(value).toBe(publicKey);
        }
      }
      await radio(next).click();
    }
    expect(pageErrors).toEqual([]);
  });

  it("drops a paste still waiting on the clipboard when the page is left", async () => {
    await radio("Decapsulate").click();
    await page.evaluate(() => {
      const control = { answer: null as ((text: string) => void) | null };
      Object.assign(window, { __paste: control });
      navigator.clipboard.readText = () =>
        new Promise((resolve) => {
          control.answer = resolve;
        });
    });
    await page
      .locator('[data-slot="field-header"]', { hasText: "Private Key to" })
      .getByRole("button", { name: "Paste" })
      .click();
    // Playwright's browsers keep no back/forward cache, so send the event a
    // browser sends before freezing the page, then let the read finish as
    // it would after Back.
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    const answered = await page.evaluate(() => {
      const control = (
        window as { __paste?: { answer: ((text: string) => void) | null } }
      ).__paste;
      control?.answer?.("a".repeat(64));
      return Boolean(control?.answer);
    });
    expect(answered).toBe(true);
    await radio("Encapsulate").click();
    await radio("Decapsulate").click();
    expect(await field("ml-kem-private-key-input").inputValue()).toBe("");
  });

  it("never lets a key or secret reach a request, the URL or storage", async () => {
    // Its own run, in both encodings, so it holds without the tests above.
    const own = new Set<string>();
    const sent = ml_kem768.encapsulate(keys.publicKey);
    const both = (bytes: Uint8Array) => {
      own.add(hex(bytes));
      own.add(Buffer.from(bytes).toString("base64"));
    };
    [keys.publicKey, keys.secretKey, sent.cipherText, sent.sharedSecret].map(
      both,
    );
    await field("ml-kem-public-key-input").fill(hex(keys.publicKey));
    await button(/^Encapsulate/).click();
    own.add(await field("ml-kem-ciphertext-output").inputValue());
    own.add(await revealSecret("sent"));
    await radio("Base64").click();
    own.add(await field("ml-kem-ciphertext-output").inputValue());
    own.add(await field("ml-kem-shared-secret-sent").inputValue());
    await radio("Decapsulate").click();
    await field("ml-kem-private-key-input").fill(
      Buffer.from(keys.secretKey).toString("base64"),
    );
    await field("ml-kem-ciphertext-input").fill(
      Buffer.from(sent.cipherText).toString("base64"),
    );
    await button(/^Decapsulate/).click();
    expect(await revealSecret("received")).toBe(
      Buffer.from(sent.sharedSecret).toString("base64"),
    );
    await radio("Hex").click();
    own.add(await field("ml-kem-shared-secret-received").inputValue());
    // Leaving the page must not write anything either.
    await page.goto(`${server.baseUrl}/about`, { waitUntil: "networkidle" });
    await page.goBack({ waitUntil: "networkidle" });

    const storage = await page.evaluate(() =>
      JSON.stringify([
        location.href,
        Object.entries(localStorage),
        Object.entries(sessionStorage),
        document.cookie,
      ]),
    );
    expect(own.size).toBeGreaterThanOrEqual(10);
    for (const value of [...own, ...seen]) {
      const probe = value.length > 64 ? value.slice(100, 164) : value;
      expect(storage.includes(probe)).toBe(false);
      expect(requests.some((request) => request.includes(probe))).toBe(false);
    }
    expect(pageErrors).toEqual([]);
  });
});
