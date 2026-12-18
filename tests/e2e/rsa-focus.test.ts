import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * RSA needs a real PKCS#8 key, so it cannot be driven by the generic fixtures.
 * It gets its own test because the focus defect lived precisely here: keying
 * `useFocusResult` on the signature value meant signing the same input twice
 * produced an identical signature, no state change, and no focus — and a
 * successful Verify changed nothing at all.
 */
describe("rsa focus", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    page = await (
      await browser.newContext({ viewport: { width: 1280, height: 1000 } })
    ).newPage();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  async function signOnce() {
    await page.getByRole("button", { name: "Sign" }).last().click();
    await page.waitForTimeout(900);
    return page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return a ? a.id || a.tagName.toLowerCase() : "none";
    });
  }

  it("focuses the signature on every Sign, including a repeat", async () => {
    await page.goto(`${server.baseUrl}/tools/encode/rsa`, {
      waitUntil: "networkidle",
    });

    const pem = await page.evaluate(async () => {
      const pair = await crypto.subtle.generateKey(
        {
          name: "RSASSA-PKCS1-v1_5",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256",
        },
        true,
        ["sign", "verify"],
      );
      const raw = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
      const b64 = btoa(String.fromCharCode(...new Uint8Array(raw)));
      return `-----BEGIN PRIVATE KEY-----\n${(b64.match(/.{1,64}/g) ?? []).join("\n")}\n-----END PRIVATE KEY-----`;
    });

    await page.locator("#rsa-message").fill("hello");
    await page.locator("#rsa-key").fill(pem);

    expect(await signOnce(), "first Sign should focus the signature").toBe(
      "rsa-signature",
    );

    // Signing identical input yields an identical signature. Focus must still
    // move — this is the exact case the value-keyed hook missed.
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    expect(
      await signOnce(),
      "repeat Sign should focus the signature again",
    ).toBe("rsa-signature");
    const saved = await page.inputValue("#rsa-signature");
    await page.getByRole("radio", { name: "Verify" }).click();
    expect(await page.inputValue("#rsa-signature")).toBe(saved);
    await page.fill("#rsa-signature", "manual");
    await page.getByRole("radio", { name: "Sign", exact: true }).click();
    expect(await page.inputValue("#rsa-signature")).toBe(saved);
    await signOnce();
    await page.getByRole("radio", { name: "Verify" }).click();
    expect(await page.inputValue("#rsa-signature")).toBe("manual");
    await page.getByRole("radio", { name: "Sign", exact: true }).click();
    await page.fill("#rsa-message", "changed");
    await page.fill("#rsa-key", "bad");
    await page.getByRole("button", { name: "Sign", exact: true }).click();
    await page.getByText("Invalid PEM format", { exact: true }).waitFor();
    expect(await page.inputValue("#rsa-signature")).toBe(saved);
    expect(await page.getByText(/changed after this was signed/).count()).toBe(
      1,
    );
  }, 90_000);

  it("focuses the verdict after a *successful* Verify", async () => {
    await page.goto(`${server.baseUrl}/tools/encode/rsa`, {
      waitUntil: "networkidle",
    });

    // A real public key and a real signature over the same message. Filling
    // only the message reaches "Public key PEM is required" — an error path
    // that focuses the same wrapper, so the test would pass without ever
    // verifying anything.
    const { publicPem, signatureB64 } = await page.evaluate(async () => {
      const pair = await crypto.subtle.generateKey(
        {
          name: "RSASSA-PKCS1-v1_5",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256",
        },
        true,
        ["sign", "verify"],
      );
      const pem = (label: string, buf: ArrayBuffer) => {
        const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
        return `-----BEGIN ${label}-----\n${(b64.match(/.{1,64}/g) ?? []).join("\n")}\n-----END ${label}-----`;
      };
      const spki = await crypto.subtle.exportKey("spki", pair.publicKey);
      const sig = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        pair.privateKey,
        new TextEncoder().encode("hello"),
      );
      return {
        publicPem: pem("PUBLIC KEY", spki),
        signatureB64: btoa(String.fromCharCode(...new Uint8Array(sig))),
      };
    });

    await page.getByRole("radio", { name: "Verify" }).click();
    await page.locator("#rsa-message").fill("hello");
    await page.locator("#rsa-key").fill(publicPem);
    await page.locator("#rsa-signature").fill(signatureB64);
    await page.getByRole("button", { name: "Verify" }).last().click();
    await page.waitForTimeout(1200);

    // The verification must actually have succeeded.
    const verdict = await page.evaluate(
      () =>
        document.querySelector('[data-slot="tool-status-stack"]')
          ?.textContent ?? "",
    );
    expect(verdict, "Verify did not succeed").toContain("Signature is valid");

    const focused = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return "body";
      // In Verify mode the signature box is an input the user pasted into, so
      // focusing it would be wrong — the verdict is the result.
      if (a.id === "rsa-signature") return "signature-input";
      return a.contains(
        document.querySelector('[data-slot="tool-status-stack"]')?.firstChild ??
          null,
      ) || a.closest('[data-slot="tool-status-stack"]')
        ? "verdict"
        : a.tagName.toLowerCase();
    });
    expect(focused).toBe("verdict");

    // Verify again from the keyboard, as someone editing the signature
    // would: the verdict that takes focus must show it, or a keyboard user
    // cannot tell where focus went.
    await page.locator("#rsa-signature").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Control+Enter");
    await expect
      .poll(() =>
        page.evaluate(() =>
          Boolean(
            document.activeElement?.closest('[data-slot="tool-status-stack"]'),
          ),
        ),
      )
      .toBe(true);
    const ring = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement as HTMLElement);
      return { style: style.outlineStyle, width: style.outlineWidth };
    });
    expect(ring.style, "the focused verdict has no outline").not.toBe("none");
    expect(Number.parseFloat(ring.width)).toBeGreaterThan(0);

    const live = page.locator("main [aria-live]");
    expect(await live.textContent()).toContain("Signature is valid");
    await page.fill("#rsa-message", "changed");
    expect(await live.textContent()).toBe("");
    await page.getByRole("button", { name: "Verify" }).last().click();
    await page.getByText("Signature is invalid", { exact: true }).waitFor();
    expect(await live.textContent()).toBe("");
    await page.getByRole("radio", { name: "Sign", exact: true }).click();
    expect(await page.inputValue("#rsa-signature")).toBe("");
  }, 90_000);

  it("leaves focus alone when Sign fails", async () => {
    await page.goto(`${server.baseUrl}/tools/encode/rsa`, {
      waitUntil: "networkidle",
    });
    // Sign with empty fields: the operation fails, so focus must not land on
    // the empty signature output as though a result had been produced.
    await page.getByRole("button", { name: "Sign" }).last().click();
    await page.waitForTimeout(900);

    const state = await page.evaluate(() => ({
      focused: (document.activeElement as HTMLElement | null)?.id ?? "",
      signature: (
        document.querySelector("#rsa-signature") as HTMLTextAreaElement | null
      )?.value,
      status:
        document.querySelector('[data-slot="tool-status-stack"]')
          ?.textContent ?? "",
    }));
    expect(state.status, "Sign should have failed").toContain("required");
    expect(state.signature, "no signature should exist").toBe("");
    expect(
      state.focused,
      "focus must not move to the empty signature output on failure",
    ).not.toBe("rsa-signature");
  }, 90_000);

  it("never publishes a verdict on a message that has since changed", async () => {
    // A fresh page whose crypto.subtle.verify waits until the test releases
    // each call, so two verifications can finish in either order.
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    await context.addInitScript(() => {
      const subtle = crypto.subtle;
      const real = subtle.verify.bind(subtle);
      const held: (() => void)[] = [];
      Object.assign(window, { __held: held });
      subtle.verify = ((...args: Parameters<SubtleCrypto["verify"]>) =>
        new Promise((resolve, reject) => {
          held.push(() => {
            real(...args).then(resolve, reject);
          });
        })) as SubtleCrypto["verify"];
    });
    const held = await context.newPage();
    await held.goto(`${server.baseUrl}/tools/encode/rsa`, {
      waitUntil: "networkidle",
    });

    const { publicPem, signatureB64 } = await held.evaluate(async () => {
      const pair = await crypto.subtle.generateKey(
        {
          name: "RSASSA-PKCS1-v1_5",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256",
        },
        true,
        ["sign", "verify"],
      );
      const spki = await crypto.subtle.exportKey("spki", pair.publicKey);
      const sig = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        pair.privateKey,
        new TextEncoder().encode("first"),
      );
      const b64 = (buf: ArrayBuffer) =>
        btoa(String.fromCharCode(...new Uint8Array(buf)));
      return {
        publicPem: `-----BEGIN PUBLIC KEY-----\n${(b64(spki).match(/.{1,64}/g) ?? []).join("\n")}\n-----END PUBLIC KEY-----`,
        signatureB64: b64(sig),
      };
    });
    const waiting = () =>
      held.evaluate(
        () => (window as unknown as { __held: unknown[] }).__held.length,
      );
    const release = (index: number) =>
      held.evaluate((i) => {
        (window as unknown as { __held: (() => void)[] }).__held[i]();
      }, index);

    await held.getByRole("radio", { name: "Verify" }).click();
    await held.locator("#rsa-message").fill("first");
    await held.locator("#rsa-key").fill(publicPem);
    await held.locator("#rsa-signature").fill(signatureB64);
    const verify = held.getByRole("button", { name: /Verify|Working/ }).last();

    // A: the valid signature for "first", held. A second press while it
    // works must not start another verification.
    await verify.click();
    await expect.poll(waiting).toBe(1);
    // The button says it is busy (aria-disabled) but can still be pressed;
    // Playwright will not click it, so send the click itself.
    await verify.dispatchEvent("click");
    await held.waitForTimeout(200);
    expect(await waiting(), "a second press started another run").toBe(1);

    // The message changes; B verifies the same signature against "MY".
    await held.locator("#rsa-message").fill("MY");
    await verify.click();
    await expect.poll(waiting).toBe(2);

    // B (invalid) answers first, then A (valid).
    await release(1);
    await release(0);
    await held.waitForTimeout(500);

    const status = await held.evaluate(
      () =>
        document.querySelector('[data-slot="tool-status-stack"]')
          ?.textContent ?? "",
    );
    expect(status).toContain("Signature is invalid");
    expect(
      status,
      "A's verdict was published for the new message",
    ).not.toContain("Signature is valid");
    const live = await held.evaluate(
      () => document.querySelector("[aria-live]")?.textContent ?? "",
    );
    expect(live).not.toContain("valid.");
    await context.close();
  }, 90_000);
});
