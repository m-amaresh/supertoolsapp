import { createHmac } from "node:crypto";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The TOTP generator runs on the clock, and Paste waits on the clipboard.
 * The generic fixtures only type two secrets, so this drives the page with a
 * fixed clock and a clipboard read that resolves when the test says. Every
 * secret is a test vector, never a real one.
 */

/** RFC 4226's key, "12345678901234567890", in Base32. */
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const OTHER_SECRET = "JBSWY3DPEHPK3PXP";

/** RFC 4226 worked out here, so the page is not checked against itself. */
function hotp(keyHex: string, counter: number, digits: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac("sha1", Buffer.from(keyHex, "hex"))
    .update(message)
    .digest();
  const value = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
  return String(value % 10 ** digits).padStart(digits, "0");
}

/** Lets a test answer the clipboard read, and see what was copied. */
function installControls() {
  const control = {
    paste: null as ((text: string) => void) | null,
    copied: null as string | null,
  };
  Object.assign(window, { __control: control });
  if (navigator.clipboard) {
    navigator.clipboard.writeText = async (text) => {
      control.copied = text;
    };
    navigator.clipboard.readText = () =>
      new Promise((resolve) => {
        control.paste = resolve;
      });
  }
}

describe("totp", () => {
  let server: RunningServer;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  const pageErrors: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await context?.close();
    context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    await context.addInitScript(installControls);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    // Paused 59 s after the epoch, RFC 6238's first test time (step 1), so
    // the code only moves when a test moves the clock.
    await page.clock.install({ time: 50_000 });
    await page.clock.pauseAt(59_000);
    await page.goto(`${server.baseUrl}/tools/encode/totp`, {
      waitUntil: "networkidle",
    });
  });

  const secret = () => page.locator("#totp-secret");
  const code = () => page.locator('[data-slot="totp-code"]');

  async function expectCode(text: string) {
    await expect
      .poll(() => code().textContent(), { timeout: 5_000 })
      .toBe(text);
  }

  /** Records every code the page renders from now on, with "bob" or not. */
  async function recordCodes() {
    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { __seen: seen });
      const main = document.querySelector("main") as HTMLElement;
      new MutationObserver(() => {
        const text = main.querySelector('[data-slot="totp-code"]')?.textContent;
        if (text) seen.push(`${main.textContent.includes("bob")}|${text}`);
      }).observe(main, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    return () =>
      page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
  }

  it("rejects oversized links before applying settings", async () => {
    await secret().fill(
      `otpauth://totp/x?secret=MY&algorithm=SHA512${" ".repeat(2049)}`,
    );
    expect(await page.locator("#totp-algorithm").textContent()).toMatch(
      /^SHA-1/,
    );
    expect(await page.getByText(/2,048 characters or fewer/).count()).toBe(1);
    expect(await code().count()).toBe(0);
  });

  it("shows the RFC code and moves on at the end of the step", async () => {
    await secret().fill(RFC_SECRET);
    // HOTP(1) is 94287082; six digits keep the last six.
    await expectCode("287 082");
    expect(await page.getByText(/Changes in 1 s/).count()).toBe(1);
    await page.clock.runFor(2_000);
    // HOTP(2), RFC 4226 Appendix D.
    await expectCode("359 152");
    expect(pageErrors).toEqual([]);
  });

  it("changes code at the time step, whenever in a second the key came", async () => {
    // Entered 0.1 s into a second: a tick every 1000 ms from then would keep
    // the expired code on screen until 60.1 s, and 0.1 s past every step.
    await page.clock.runFor(100);
    await secret().fill(RFC_SECRET);
    await expectCode("287 082");
    await page.clock.runFor(890); // 59.99 s: still step 1
    expect(await code().textContent()).toBe("287 082");
    await page.clock.runFor(20); // 60.01 s
    await expectCode("359 152");
  });

  it("wraps a long value echoed in an error on a phone", async () => {
    await page.setViewportSize({ width: 375, height: 800 });
    await secret().fill(
      `otpauth://totp/x?secret=${RFC_SECRET}&algorithm=${"A".repeat(250)}`,
    );
    const alert = page.locator('[data-slot="alert"]').first();
    await alert.waitFor();
    const box = await alert.boundingBox();
    expect(box && box.x + box.width).toBeLessThanOrEqual(375);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(overflow).toBeLessThanOrEqual(375);
  });

  it("takes its settings from an otpauth:// link", async () => {
    await secret().fill(
      `otpauth://totp/ACME:${"a".repeat(80)}?secret=${RFC_SECRET}&digits=8`,
    );
    await expectCode("9428 7082");
    await expect(
      page.getByRole("combobox", { name: "Digits" }).textContent(),
    ).resolves.toMatch(/8 digits/);
  });

  it("never shows one account's code under another", async () => {
    await secret().fill(RFC_SECRET);
    await expectCode("287 082");
    // Every state the page renders while the account changes, not just the
    // last one: a code may only ever appear with its own account's label.
    const recorded = await recordCodes();
    await secret().fill(
      `otpauth://totp/Other:bob?secret=${OTHER_SECRET}&digits=8`,
    );
    await expect
      .poll(async () => (await code().textContent())?.replace(" ", "").length)
      .toBe(8);
    // OTHER_SECRET is the bytes "Hello!" and DEADBEEF; 59 s is step 1.
    const bob = hotp("48656c6c6f21deadbeef", 1, 8);
    const seen = await recorded();
    expect(seen.length).toBeGreaterThan(0);
    expect([...new Set(seen)]).toEqual([
      `true|${bob.slice(0, 4)} ${bob.slice(4)}`,
    ]);
    await page.getByRole("button", { name: "Copy to clipboard" }).click();
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __control: { copied: string } }).__control
            .copied,
      ),
    ).toBe(bob);
  });

  it("starts from the current time after sitting idle without a secret", async () => {
    const recorded = await recordCodes();
    await page.clock.runFor(65_000); // 124 s: from step 1 to step 4
    await secret().fill(RFC_SECRET);
    await expectCode("338 314");
    // Not even for one render may the code for the idle clock appear.
    expect([...new Set(await recorded())]).toEqual(["false|338 314"]);
  });

  it("explains a code it cannot compute instead of failing the page", async () => {
    await page.evaluate(() => {
      DataView.prototype.setUint32 = () => {
        throw new Error("refused");
      };
    });
    await secret().fill(RFC_SECRET);
    await expect
      .poll(() =>
        page
          .getByRole("alert")
          .filter({ hasText: /could not compute the code/ })
          .count(),
      )
      .toBe(1);
    expect(await code().count()).toBe(0);
    expect(await secret().inputValue()).toBe(RFC_SECRET);
    expect(pageErrors).toEqual([]);
  });

  it("refuses a link with a broken % escape without crashing", async () => {
    await secret().fill("otpauth://totp/%?secret=MY");
    await expect
      .poll(() =>
        page
          .getByRole("alert")
          .filter({ hasText: /broken % escape/ })
          .count(),
      )
      .toBe(1);
    expect(await secret().isVisible()).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  it("clears only the secret, and returns focus to it", async () => {
    await page.getByRole("combobox", { name: "Digits" }).click();
    await page.getByRole("option", { name: "8 digits" }).click();
    await secret().fill(RFC_SECRET);
    await expectCode("9428 7082");
    await page.getByRole("button", { name: "Clear" }).click();
    expect(await secret().inputValue()).toBe("");
    // Focus returns on the next animation frame, which the paused clock
    // holds back.
    await page.clock.runFor(50);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("totp-secret");
    await expect(
      page.getByRole("combobox", { name: "Digits" }).textContent(),
    ).resolves.toMatch(/8 digits/);
  });

  it("drops a paste that arrives after Clear", async () => {
    await secret().fill(OTHER_SECRET);
    await page.getByRole("button", { name: "Paste" }).click();
    await page.getByRole("button", { name: "Clear" }).click();
    // The clipboard answers late, with the secret the user just cleared.
    await page.evaluate((text) => {
      (
        window as unknown as { __control: { paste: (t: string) => void } }
      ).__control.paste(text);
    }, RFC_SECRET);
    await page.waitForTimeout(200);
    expect(await secret().inputValue()).toBe("");
    // A paste nobody interrupts still lands.
    await page.getByRole("button", { name: "Paste" }).click();
    await page.evaluate((text) => {
      (
        window as unknown as { __control: { paste: (t: string) => void } }
      ).__control.paste(text);
    }, RFC_SECRET);
    await expect.poll(() => secret().inputValue()).toBe(RFC_SECRET);
  });

  it("drops the secret, codes and announcement when the page is hidden for the back/forward cache", async () => {
    await secret().fill(RFC_SECRET);
    await expectCode("287 082");
    const live = page.locator('[data-slot="card"] [aria-live="polite"]');
    // The announcement waits 300 ms; stay inside the same time step.
    await page.clock.runFor(400);
    await expect.poll(() => live.textContent()).toMatch(/Code/);
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    expect(await secret().inputValue()).toBe("");
    expect(await code().count()).toBe(0);
    expect(await live.textContent()).toBe("");
    expect((await page.content()).includes(RFC_SECRET)).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  it("drops a paste still pending when the page is hidden", async () => {
    await page.getByRole("button", { name: "Paste" }).click();
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      ),
    );
    await page.evaluate((text) => {
      (
        window as unknown as { __control: { paste: (t: string) => void } }
      ).__control.paste(text);
    }, RFC_SECRET);
    await page.waitForTimeout(100);
    expect(await secret().inputValue()).toBe("");
  });
});
