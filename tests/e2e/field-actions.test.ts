import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLIPBOARD_PERMISSIONS, launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * A field's actions act on that field, and results stay tied to the inputs
 * that produced them.
 *
 * Each case is a defect found in review: Clear beside one field emptied its
 * neighbours, Clear dropped focus to the page body, Paste bypassed the update
 * that discards an outdated comparison, and a generator relabelled an old batch
 * with the strength of new settings.
 */
describe("field actions", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await context.grantPermissions(CLIPBOARD_PERMISSIONS);
    page = await context.newPage();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  async function open(route: string) {
    await page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
  }

  function header(label: string) {
    return page.locator('[data-slot="field-header"]', { hasText: label });
  }

  it("returns focus to the field after Clear", async () => {
    await open("/tools/data/json");
    await page.locator("#json-input").fill('{"a":1}');
    await header("Input JSON").getByRole("button", { name: "Clear" }).click();

    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("json-input");
    expect(await page.locator("#json-input").inputValue()).toBe("");
  });

  it("clears only the Diff side the button sits beside", async () => {
    await open("/tools/text/diff");
    await page.locator("#diff-original").fill("a");
    await page.locator("#diff-modified").fill("b");
    await header("Original").getByRole("button", { name: "Clear" }).click();

    expect(await page.locator("#diff-original").inputValue()).toBe("");
    expect(await page.locator("#diff-modified").inputValue()).toBe("b");
  });

  it("discards a Diff comparison when a side is pasted over", async () => {
    await open("/tools/text/diff");
    await page.locator("#diff-original").fill("a");
    await page.locator("#diff-modified").fill("b");
    await page.getByRole("button", { name: /^Compare/ }).click();
    await expect.poll(() => page.getByText("Diff Result").count()).toBe(1);

    await page.evaluate(() => navigator.clipboard.writeText("c"));
    await header("Modified").getByRole("button", { name: "Paste" }).click();

    await expect
      .poll(() => page.locator("#diff-modified").inputValue())
      .toBe("c");
    expect(await page.getByText("Diff Result").count()).toBe(0);
  });

  it("keeps the Regex pattern when the test string is cleared", async () => {
    await open("/tools/text/regex");
    await page.locator("#regex-pattern").fill("a+");
    await page.locator("#regex-test-string").fill("aaa");
    await header("Test String").getByRole("button", { name: "Clear" }).click();

    expect(await page.locator("#regex-test-string").inputValue()).toBe("");
    expect(await page.locator("#regex-pattern").inputValue()).toBe("a+");
  });

  it("keeps a generated batch's strength and flags changed settings", async () => {
    await open("/tools/ids/password");
    await page.getByRole("button", { name: /^Generate/ }).click();
    const result = header("Generated Passwords");
    const before = await result.textContent();
    expect(await page.getByText(/Settings changed/).count()).toBe(0);

    await page.getByRole("combobox", { name: "Length" }).click();
    await page.getByRole("option", { name: "64", exact: true }).click();

    // The batch on screen still reports the strength it was made with.
    expect(await result.textContent()).toBe(before);
    await expect.poll(() => page.getByText(/Settings changed/).count()).toBe(1);
  });

  it("returns focus to Original after Clear both", async () => {
    await open("/tools/text/diff");
    await page.locator("#diff-original").fill("a");
    await page.locator("#diff-modified").fill("b");
    await page.getByRole("button", { name: "Clear both" }).focus();
    await page.keyboard.press("Enter");

    await expect
      .poll(() => page.evaluate(() => document.activeElement?.id))
      .toBe("diff-original");
  });

  it("flags AES output once a new file replaces one of the same name and size", async () => {
    await open("/tools/encode/aes");
    await page.locator("#aes-passphrase").fill("correct horse battery");
    const upload = page.locator('input[type="file"]');
    await upload.setInputFiles({
      name: "test.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("aaaa"),
    });
    await page.getByRole("button", { name: /^Encrypt/ }).click();
    await expect.poll(() => page.locator("#aes-output").count()).toBe(1);
    expect(await page.getByText(/changed after this ran/).count()).toBe(0);

    await upload.setInputFiles({
      name: "test.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("bbbb"),
    });
    await expect
      .poll(() => page.getByText(/changed after this ran/).count())
      .toBe(1);
  });

  it("offers an AES payload as a file and accepts that size back in Decrypt", async () => {
    await open("/tools/encode/aes");
    await page.locator("#aes-passphrase").fill("correct horse battery");
    await page.locator('input[type="file"]').setInputFiles({
      name: "report.bin",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("payload"),
    });
    await page.getByRole("button", { name: /^Encrypt/ }).click();
    const download = page.getByRole("link", { name: "Download" });
    await expect.poll(() => download.count()).toBe(1);
    expect(await download.getAttribute("download")).toBe(
      "report.bin.st-aesgcm.txt",
    );

    // A 40 MB payload is what a 22 MB file encrypts to: Decrypt takes it,
    // while Encrypt still refuses a file over 32 MB.
    await page.getByRole("radio", { name: "Decrypt", exact: true }).click();
    await page.evaluate(() =>
      Object.defineProperty(File.prototype, "size", {
        configurable: true,
        get: () => 40 * 1024 * 1024,
      }),
    );
    await page.locator('input[type="file"]').setInputFiles({
      name: "big.st-aesgcm.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("st-aesgcm:"),
    });
    expect(await page.getByText(/File is too large/).count()).toBe(0);
    await page.getByRole("radio", { name: "Encrypt", exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: "big.bin",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("x"),
    });
    await expect
      .poll(() => page.getByText(/File is too large \(40\.0 MB\)/).count())
      .toBe(1);
    await page.evaluate(() => {
      delete (File.prototype as { size?: number }).size;
    });
  });

  it("withdraws Copied as soon as the value to copy changes", async () => {
    await open("/tools/encode/base64");
    await page.locator("#base64-input").fill("a");
    await page.getByRole("button", { name: "Copy to clipboard" }).click();
    await expect
      .poll(() => page.getByRole("button", { name: "Copied" }).count())
      .toBe(1);
    await page.locator("#base64-input").fill("b");
    // The button resets in an effect after the new value renders; WebKit
    // can be checked before that effect runs, so wait for it.
    await expect
      .poll(() => page.getByRole("button", { name: "Copied" }).count())
      .toBe(0);
    expect(
      await page.getByRole("button", { name: "Copy to clipboard" }).count(),
    ).toBe(1);
  });

  it("says when the clipboard refuses a copy, and how to copy instead", async () => {
    await open("/tools/encode/base64");
    await page.evaluate(() => {
      navigator.clipboard.writeText = () =>
        Promise.reject(new DOMException("denied", "NotAllowedError"));
    });
    await page.locator("#base64-input").fill("a");
    await page.getByRole("button", { name: "Copy to clipboard" }).click();
    await expect
      .poll(() => page.getByRole("button", { name: "Copy failed" }).count())
      .toBe(1);
    expect(
      await page
        .getByRole("status")
        .filter({ hasText: /Select the text and press Ctrl\+C/ })
        .count(),
    ).toBe(1);
    // A new value clears the failure too.
    await page.locator("#base64-input").fill("b");
    await expect
      .poll(() => page.getByRole("button", { name: "Copy failed" }).count())
      .toBe(0);
  });

  it("shows an HMAC key's decode error once and keeps the digests", async () => {
    await open("/tools/encode/hash");
    await page.locator("#hash-input-text").fill("abc");
    await page.getByRole("checkbox", { name: "Enable HMAC" }).click();
    await page.click("#hash-hmac-key-encoding");
    await page.getByRole("option", { name: "Hex" }).click();
    await page.locator("#hash-hmac-key").fill("zz");
    await expect
      .poll(() =>
        page
          .getByRole("alert")
          .filter({ hasText: /^HMAC key: / })
          .count(),
      )
      .toBe(1);
    // The plain digests are still there.
    expect(
      await page
        .getByText(
          "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        )
        .count(),
    ).toBe(1);

    await page.locator("#hash-hmac-key").fill("6b6579");
    await expect
      .poll(() =>
        page
          .getByRole("alert")
          .filter({ hasText: /^HMAC key: / })
          .count(),
      )
      .toBe(0);
    // HMAC is offered for SHA-1, SHA-256, SHA-512 and SHA3-256, not MD5.
    // The digests are computed asynchronously, after the key error clears.
    await expect
      .poll(() =>
        page
          .getByText(
            "9c196e32dc0175f86f4b1cb89289d6619de6bee699e4c378e68309ed97a1a6ab",
          )
          .count(),
      )
      .toBe(1);
  });

  it("reports a hash library that does not load, and recovers on the next edit", async () => {
    await open("/tools/encode/hash");
    const chunks = "**/_next/static/chunks/**";
    await page.route(chunks, (route) => route.abort());
    await page.locator("#hash-input-text").fill("abc");
    const failure = page
      .getByRole("alert")
      .filter({ hasText: /could not be loaded\. Check your connection/ });
    await expect.poll(() => failure.count()).toBe(1);
    // Nothing to copy, and nothing announced as computed.
    const results = page.getByText("Hash Results", { exact: true });
    expect(await results.count()).toBe(0);
    expect(await page.getByRole("button", { name: /^Copy/ }).count()).toBe(0);
    await page.waitForTimeout(700);
    expect(await page.getByText(/digests computed/).count()).toBe(0);

    await page.unroute(chunks);
    await page.locator("#hash-input-text").fill("abcd");
    await expect.poll(() => results.count()).toBe(1);
    expect(await failure.count()).toBe(0);
  });

  it("shows an Escape error, not the error page, for a lone surrogate in URL mode", async () => {
    await open("/tools/encode/escape");
    await page.click("#escape-mode");
    await page.getByRole("option", { name: "JSON" }).click();
    await page.getByRole("radio", { name: "Unescape" }).click();
    await page.locator("#escape-input").fill("x\\ud83dy");
    await expect.poll(() => page.inputValue("#escape-output")).not.toBe("");
    await page.getByRole("button", { name: "Swap" }).click();
    expect(
      await page.evaluate(() =>
        (
          document.querySelector("#escape-input") as HTMLTextAreaElement
        ).value.isWellFormed(),
      ),
    ).toBe(false);
    await page.click("#escape-mode");
    await page.getByRole("option", { name: "URL (Percent)" }).click();
    await expect
      .poll(() =>
        page
          .getByRole("alert")
          .filter({ hasText: "Text contains an unpaired surrogate character" })
          .count(),
      )
      .toBe(1);
    expect(await page.getByText("Something went wrong").count()).toBe(0);
    expect(
      await page
        .getByRole("radio", { name: "Escape", exact: true })
        .getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("keeps split editors level when one header wraps", async () => {
    for (const width of [768, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await open("/tools/encode/base64");
      await page.locator("#base64-input").fill("hello");
      const input = await page.locator("#base64-input").boundingBox();
      const output = await page.locator("#base64-output").boundingBox();
      expect(
        Math.round(input?.y ?? 0),
        `${width}px: editors start at different heights`,
      ).toBe(Math.round(output?.y ?? -1));
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  });
});
