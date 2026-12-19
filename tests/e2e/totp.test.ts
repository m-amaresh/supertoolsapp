import type { Browser, BrowserContext, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The TOTP generator is asynchronous twice over: Web Crypto signs each code,
 * and Paste waits on the clipboard. The generic fixtures only type two
 * secrets, so this drives the page with a fixed clock, a signer that can be
 * held or made to fail, and a clipboard read that resolves when the test
 * says. Every secret is a test vector, never a real one.
 */

/** RFC 4226's key, "12345678901234567890", in Base32. */
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const OTHER_SECRET = "JBSWY3DPEHPK3PXP";

/** Lets a test hold or fail crypto.subtle.sign and the clipboard read. */
function installControls() {
  const subtle = crypto.subtle;
  const realSign = subtle.sign.bind(subtle);
  const control = {
    hold: false,
    fail: false,
    waiting: [] as (() => void)[],
    paste: null as ((text: string) => void) | null,
  };
  Object.assign(window, { __control: control });
  subtle.sign = ((...args: Parameters<SubtleCrypto["sign"]>) => {
    if (control.fail) return Promise.reject(new Error("sign failed"));
    if (!control.hold) return realSign(...args);
    return new Promise((resolve, reject) => {
      control.waiting.push(() => {
        realSign(...args).then(resolve, reject);
      });
    });
  }) as SubtleCrypto["sign"];
  if (navigator.clipboard) {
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
  const control = (script: string) =>
    page.evaluate(`window.__control.${script}`);

  async function expectCode(text: string) {
    await expect
      .poll(() => code().textContent(), { timeout: 5_000 })
      .toBe(text);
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

  it("never shows one account's code under another while signing", async () => {
    await secret().fill(RFC_SECRET);
    await expectCode("287 082");
    await control("hold = true");
    await secret().fill(
      `otpauth://totp/Other:bob?secret=${OTHER_SECRET}&digits=8`,
    );
    // The signer is held: nothing may be shown, or copied, for Bob yet.
    await page.waitForTimeout(200);
    expect(await code().count()).toBe(0);
    expect(await page.getByRole("button", { name: /Copy/ }).count()).toBe(0);
    expect(await page.getByText("Other · bob").count()).toBe(0);
    await control("hold = false");
    await control("waiting.splice(0).forEach((run) => run())");
    await expect
      .poll(async () => (await code().textContent())?.replace(" ", "").length)
      .toBe(8);
  });

  it("explains a signing failure instead of showing nothing", async () => {
    await control("fail = true");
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
