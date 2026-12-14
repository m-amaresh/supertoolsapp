import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { toolDefinitions } from "../../src/lib/tools";
import { resolveChromiumPath } from "./chromium";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Every Paste button drops a clipboard read that answers after the field was
 * edited, and still lands one nobody interrupted.
 *
 * Reading the clipboard is asynchronous and can wait on a permission prompt.
 * Before `useGuardedPaste`, 30 tools wrote whatever `readText` returned, so a
 * slow read could undo an edit or restore a secret the user had just cleared.
 * The sweep finds each Paste button from the page itself, so a tool added
 * later is covered without a fixture.
 */

/**
 * Holds navigator.clipboard.readText until the test answers it, and, while
 * `__reads.hold` is set, every file read (stream chunks, arrayBuffer, text)
 * until the test releases them.
 */
function holdClipboard() {
  const control = { answer: null as ((text: string) => void) | null };
  const reads = { hold: false, waiting: [] as (() => void)[] };
  Object.assign(window, { __paste: control, __reads: reads });
  navigator.clipboard.readText = () =>
    new Promise((resolve) => {
      control.answer = resolve;
    });
  const gate = <T>(run: () => Promise<T>): Promise<T> =>
    reads.hold
      ? new Promise((resolve, reject) => {
          reads.waiting.push(() => {
            run().then(resolve, reject);
          });
        })
      : run();
  const read = ReadableStreamDefaultReader.prototype.read;
  ReadableStreamDefaultReader.prototype.read = function (
    this: ReadableStreamDefaultReader,
  ) {
    return gate(() => read.call(this));
  } as typeof read;
  const arrayBuffer = Blob.prototype.arrayBuffer;
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return gate(() => arrayBuffer.call(this));
  };
  const text = Blob.prototype.text;
  Blob.prototype.text = function (this: Blob) {
    return gate(() => text.call(this));
  };
}

const routes = toolDefinitions
  .filter((tool) => tool.available)
  .map((tool) => tool.href);

describe("paste guard", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await context.addInitScript(holdClipboard);
    page = await context.newPage();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  async function answer(text: string) {
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as { __paste: { answer: unknown } }).__paste
              .answer !== null,
        ),
      )
      .toBe(true);
    await page.evaluate((value) => {
      const control = (
        window as unknown as {
          __paste: { answer: ((t: string) => void) | null };
        }
      ).__paste;
      const resolve = control.answer;
      control.answer = null;
      resolve?.(value);
    }, text);
  }

  it("covers every tool with a Paste button", async () => {
    let fields = 0;
    for (const route of routes) {
      await page.goto(`${server.baseUrl}${route}`, {
        waitUntil: "networkidle",
      });
      const targets = await page
        .locator('[data-slot="field-header"]')
        .filter({ has: page.getByRole("button", { name: "Paste" }) })
        .evaluateAll((headers) =>
          headers.map((h) => h.querySelector("label")?.htmlFor ?? ""),
        );

      for (const id of targets) {
        expect(id, `${route}: a Paste button's field has no label`).not.toBe(
          "",
        );
        fields += 1;
        const field = page.locator(`[id="${id}"]`);
        const paste = page
          .locator('[data-slot="field-header"]', {
            has: page.locator(`label[for="${id}"]`),
          })
          .getByRole("button", { name: "Paste" });

        // The user edits the field while the clipboard is still answering.
        await paste.click();
        await field.fill("edited");
        await answer("late");
        await page.waitForTimeout(100);
        expect(
          await field.inputValue(),
          `${route} #${id}: a late paste overwrote an edit`,
        ).toBe("edited");

        // A paste nobody interrupts still lands.
        await paste.click();
        await answer("pasted");
        await expect
          .poll(() => field.inputValue(), {
            message: `${route} #${id}: an uninterrupted paste was dropped`,
          })
          .toBe("pasted");
      }
    }
    // 32 tools have a Paste button today; a collapse to none means the
    // locator broke, not that the tools are safe.
    expect(fields).toBeGreaterThanOrEqual(32);
  }, 240_000);

  const file = (name: string, text: string) => ({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  const upload = (name: string, text: string) =>
    page.locator('input[type="file"]').first().setInputFiles(file(name, text));
  const holdReads = (hold: boolean) =>
    page.evaluate((value) => {
      (window as unknown as { __reads: { hold: boolean } }).__reads.hold =
        value;
    }, hold);
  const releaseReads = () =>
    page.evaluate(async () => {
      const reads = (
        window as unknown as {
          __reads: { hold: boolean; waiting: (() => void)[] };
        }
      ).__reads;
      reads.hold = false;
      // Each released read may start the next; let them run to the end.
      for (let round = 0; round < 50; round++) {
        const next = reads.waiting.splice(0);
        for (const go of next) go();
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    });
  async function open(route: string) {
    await page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
  }

  it("drops a paste after the field was typed in and cleared back to empty", async () => {
    await open("/tools/encode/totp");
    const secret = page.locator("#totp-secret");
    await page.getByRole("button", { name: "Paste" }).click();
    await secret.fill("MYZA");
    await page.getByRole("button", { name: "Clear" }).click();
    await answer("MY");
    await page.waitForTimeout(100);
    expect(await secret.inputValue()).toBe("");
  });

  const fileTools: [string, string, string, string][] = [
    // route, field, output, what the uploaded "abc" encodes to
    ["/tools/encode/base32", "#base32-input", "#base32-output", "MFRGG==="],
    ["/tools/encode/base64", "#base64-input", "#base64-output", "YWJj"],
    ["/tools/encode/hex", "#hex-input", "#hex-output", "616263"],
  ];
  for (const [route, field, output, encoded] of fileTools) {
    it(`${route}: drops a paste once a file is chosen`, async () => {
      await open(route);
      await page.getByRole("button", { name: "Paste" }).click();
      await upload("x.txt", "abc");
      await expect.poll(() => page.locator(output).inputValue()).toBe(encoded);
      await answer("MY");
      await page.waitForTimeout(100);
      expect(await page.locator(field).inputValue()).toBe("");
      expect(await page.locator(output).inputValue()).toBe(encoded);
    });
  }

  it("drops a paste once a file of the same name replaces the last one", async () => {
    for (const route of ["/tools/encode/hash", "/tools/encode/crc32"]) {
      await open(route);
      await upload("x.txt", "abc");
      await page.waitForTimeout(400);
      await page.getByRole("button", { name: "Paste" }).click();
      await upload("x.txt", "def");
      await page.waitForTimeout(400);
      await answer("MY");
      await page.waitForTimeout(400);
      const body = (await page.locator("main").textContent()) ?? "";
      expect(body, `${route}: the pasted text replaced the new file`).toContain(
        "x.txt",
      );
    }
  });

  it("abandons a file still being read when text is pasted", async () => {
    // CRC-32 of "123456789" is CBF43926, the standard check value.
    await open("/tools/encode/crc32");
    await holdReads(true);
    await upload("digits.txt", "123456789");
    await page.getByRole("button", { name: "Paste" }).click();
    await answer("MY");
    await expect
      .poll(() => page.locator("#crc32-input").inputValue())
      .toBe("MY");
    await releaseReads();
    await page.waitForTimeout(300);
    expect(await page.locator("#crc32-input").inputValue()).toBe("MY");
    expect(await page.locator("main").textContent()).not.toContain("CBF43926");

    await open("/tools/encode/hash");
    await holdReads(true);
    await upload("digits.txt", "123456789");
    await page.getByRole("button", { name: "Paste" }).click();
    await answer("MY");
    await expect
      .poll(() => page.locator("#hash-input-text").inputValue())
      .toBe("MY");
    await releaseReads();
    await page.waitForTimeout(600);
    expect(await page.locator("#hash-input-text").inputValue()).toBe("MY");
  });
});
