import type { Browser, Page } from "playwright-core";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { decryptPayloadAesGcm, parseAesPayload } from "../../src/lib/aes";
import { toolDefinitions } from "../../src/lib/tools";
import { launchBrowser } from "./browser";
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
  const reads = { hold: false, fail: false, waiting: [] as (() => void)[] };
  Object.assign(window, { __paste: control, __reads: reads });
  navigator.clipboard.readText = () =>
    new Promise((resolve) => {
      control.answer = resolve;
    });
  const gate = <T>(run: () => Promise<T>): Promise<T> =>
    reads.hold
      ? new Promise((resolve, reject) => {
          reads.waiting.push(() => {
            // With `fail` set when released, the read is refused instead.
            (reads.fail
              ? Promise.reject(new Error("read failed"))
              : run()
            ).then(resolve, reject);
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
    browser = await launchBrowser();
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

  for (const [tool, expected] of [
    ["base32", "EA======"],
    ["base64", "IA=="],
    ["hex", "20"],
    ["crc32", "E96CCF45"],
  ]) {
    it(`${tool} treats a space as data`, async () => {
      await open(`/tools/encode/${tool}`);
      await page.fill(`#${tool}-input`, " ");
      expect(await page.inputValue(`#${tool}-output`)).toBe(expected);
    });
  }

  for (const tool of ["aes", "crc32", "tls-cert"]) {
    it(`${tool} keeps reading the accepted file when a replacement is too large`, async () => {
      await open(`/tools/encode/${tool}`);
      await holdReads(true);
      await upload("first.txt", "abc");
      await page.waitForFunction(
        () =>
          (window as unknown as { __reads: { waiting: unknown[] } }).__reads
            .waiting.length > 0,
      );
      await page.evaluate(() =>
        Object.defineProperty(File.prototype, "size", {
          get() {
            return this.name === "large" ? 1024 ** 3 : 3;
          },
        }),
      );
      await upload("large", "x");
      await page
        .getByText(/File is too large|Certificate files must be/)
        .first()
        .waitFor();
      await releaseReads();
      expect(
        await page
          .getByText(/File is too large|Certificate files must be/)
          .count(),
      ).toBe(0);
      if (tool === "tls-cert")
        expect(await page.inputValue("#tls-cert-input")).toBe("abc");
      else if (tool === "crc32")
        expect(await page.inputValue("#crc32-output")).toBe("352441C2");
      else
        expect(await page.inputValue("#aes-input")).toContain(
          "Loaded file: first.txt (",
        );
    });
  }

  it("drops cancelled AES metadata and labels retained plaintext by the completed operation", async () => {
    await open("/tools/encode/aes");
    const mode = (name: string) =>
      page.getByRole("radio", { name, exact: true }).click();
    await holdReads(true);
    await upload("old.txt", "old");
    await mode("Decrypt");
    await mode("Encrypt");
    await releaseReads();
    expect(await page.inputValue("#aes-input")).toBe("");
    await mode("Text");
    await page.fill("#aes-passphrase", "test-passphrase-1234");
    await page.fill("#aes-input", "plaintext");
    const run = page.locator("button[aria-keyshortcuts]").first();
    await run.click();
    const payload = await page.inputValue("#aes-output");
    await mode("Decrypt");
    await page.fill("#aes-input", payload);
    await run.click();
    await expect.poll(() => page.inputValue("#aes-output")).toBe("plaintext");
    await mode("Encrypt");
    expect(await page.locator('label[for="aes-output"]').textContent()).toBe(
      "Decrypted Output",
    );
  });

  it("keeps a verified JWT on denied paste and clears announcements on edits and failures", async () => {
    await open("/tools/encode/jwt-verify");
    await page
      .getByRole("button", { name: "Load sample token and key" })
      .click();
    await expect.poll(() => page.inputValue("#jwt-verify-token")).not.toBe("");
    const run = page.locator("button[aria-keyshortcuts]").first();
    const live = page.locator("main [aria-live]");
    await run.click();
    await expect.poll(() => live.textContent()).toContain("Signature verified");
    await page.evaluate(() => {
      navigator.clipboard.readText = async () => {
        throw new Error("Denied");
      };
    });
    await page.getByRole("button", { name: "Paste" }).click();
    await page
      .getByText(/Clipboard access denied/)
      .first()
      .waitFor();
    expect(await live.textContent()).toContain("Signature verified");
    await page.fill(
      "#jwt-verify-key",
      "different-key-with-at-least-thirty-two-bytes",
    );
    expect(await live.textContent()).toBe("");
    await run.click();
    await page
      .getByText(/Signature is invalid/)
      .first()
      .waitFor();
    expect(await live.textContent()).toBe("");
    await page.fill("#jwt-verify-token", "abc");
    await run.click();
    await page
      .getByText(/Invalid JWT format/)
      .first()
      .waitFor();
    expect(await run.evaluate((el) => el === document.activeElement)).toBe(
      true,
    );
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
    for (const [route, first, second] of [
      [
        "/tools/encode/hash",
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        "cb8379ac2098aa165029e3938a51da0bcecfc008fd6795f401178647f96c5b34",
      ],
      ["/tools/encode/crc32", "352441C2", "0CC4E161"],
    ]) {
      await open(route);
      const body = () => page.locator("main").textContent();
      await upload("x.txt", "abc");
      await expect.poll(body).toContain(first);
      await page.getByRole("button", { name: "Paste" }).click();
      await upload("x.txt", "def");
      await expect.poll(body).toContain(second);
      await answer("MY");
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      expect(await body()).toContain(second);
      expect(await body()).not.toContain(first);
      expect(await page.locator("main textarea").first().inputValue()).toBe("");
    }
  });

  it("keeps a newer Paste even when the Hash file finishes first", async () => {
    await open("/tools/encode/hash");
    await holdReads(true);
    await upload("x.txt", "abc");
    await page.getByRole("button", { name: "Paste" }).click();
    await releaseReads();
    await answer("MY");
    await expect.poll(() => page.inputValue("#hash-input-text")).toBe("MY");
    await expect
      .poll(() => page.locator("main").textContent())
      .toContain(
        "2dea92d2b6fb1e7ccb7d23d5526737766e0523b832e5c9b9b24d9f4647d2e736",
      );
  });

  it("keeps Decode selected when an earlier Base64 upload finishes", async () => {
    await open("/tools/encode/base64");
    await holdReads(true);
    await upload("x.txt", "abc");
    const decode = page.getByRole("radio", { name: "Decode", exact: true });
    await decode.click();
    await releaseReads();
    expect(await decode.getAttribute("aria-checked")).toBe("true");
    expect(await page.inputValue("#base64-output")).toBe("");
  });

  const settingTools: [string, string, () => Promise<void>][] = [
    [
      "/tools/encode/base64",
      "base64",
      async () => {
        await page.click("#base64-alphabet-variant");
        await page.getByRole("option", { name: "URL-safe" }).click();
      },
    ],
    [
      "/tools/encode/base32",
      "base32",
      () => page.getByRole("checkbox", { name: "Padding" }).click(),
    ],
    [
      "/tools/encode/hex",
      "hex",
      () => page.getByRole("checkbox", { name: "Uppercase" }).click(),
    ],
  ];
  for (const [route, id, changeSetting] of settingTools) {
    for (const outcome of ["finishes", "fails"] as const) {
      it(`${route}: a setting changed mid-upload drops the read when it ${outcome}`, async () => {
        await open(route);
        await page.fill(`#${id}-input`, "keep");
        await expect.poll(() => page.inputValue(`#${id}-output`)).not.toBe("");
        await holdReads(true);
        await upload("x.bin", "\xff");
        await changeSetting();
        await page.evaluate((fail) => {
          (window as unknown as { __reads: { fail: boolean } }).__reads.fail =
            fail;
        }, outcome === "fails");
        await releaseReads();
        await page.evaluate(() => {
          (window as unknown as { __reads: { fail: boolean } }).__reads.fail =
            false;
        });
        // The text and its output under the new setting are untouched.
        expect(await page.inputValue(`#${id}-input`)).toBe("keep");
        expect(await page.inputValue(`#${id}-output`)).not.toBe("");
        expect(
          await page
            .getByRole("radio", { name: "Encode", exact: true })
            .getAttribute("aria-checked"),
        ).toBe("true");
        expect(await page.getByText(/Failed to read|read failed/).count()).toBe(
          0,
        );
      });
    }
  }

  it("respects the URL-safe variant for binary uploads", async () => {
    await open("/tools/encode/base64");
    await page.click("#base64-alphabet-variant");
    await page.getByRole("option", { name: "URL-safe" }).click();
    await page.locator('input[type="file"]').setInputFiles({
      ...file("test.bin", ""),
      buffer: Buffer.from([251, 255]),
    });
    await expect.poll(() => page.inputValue("#base64-output")).toBe("-_8");
  });

  it("cancels a pending paste even if the new file is refused", async () => {
    await open("/tools/encode/base64");
    await page.getByRole("button", { name: "Paste" }).click();
    await page.evaluate(() =>
      Object.defineProperty(File.prototype, "size", {
        get: () => 20 * 1024 * 1024,
      }),
    );
    await upload("large", "x");
    await answer("MY");
    await page
      .getByText(/File is too large/)
      .first()
      .waitFor();
    expect(await page.inputValue("#base64-input")).toBe("");
  });

  for (const [route, selector] of [
    ["tls-cert", "#tls-cert-input"],
    ["aes", "#aes-input"],
  ]) {
    it(`${route} drops a file read after Paste`, async () => {
      await open(`/tools/encode/${route}`);
      await holdReads(true);
      await upload("x.txt", "OLD");
      await page.getByRole("button", { name: "Paste" }).click();
      await answer("MY");
      await expect.poll(() => page.inputValue(selector)).toBe("MY");
      await releaseReads();
      expect(await page.inputValue(selector)).toBe("MY");
    });
  }

  type GateWindow = typeof window & {
    __ready?: boolean;
    __cryptoGate: { release: () => void; done: boolean };
  };
  const waitForCrypto = () =>
    page.waitForFunction(() => (window as GateWindow).__ready);
  async function holdEncryption() {
    await page.evaluate(() => {
      const subtle = crypto.subtle;
      const real = subtle.encrypt.bind(subtle) as (
        ...args: unknown[]
      ) => Promise<ArrayBuffer>;
      const gate = { waiting: false, release: () => {}, done: false };
      Object.assign(window, { __cryptoGate: gate });
      Object.assign(subtle, {
        encrypt: async (...args: unknown[]) => {
          if (gate.waiting) return real(...args);
          gate.waiting = true;
          const result = await real(...args);
          await new Promise<void>((resolve) => {
            gate.release = resolve;
            Object.assign(window, { __ready: true });
          });
          gate.done = true;
          return result;
        },
      });
    });
  }
  async function releaseCrypto() {
    await page.evaluate(() => (window as GateWindow).__cryptoGate.release());
    await page.waitForFunction(() => (window as GateWindow).__cryptoGate.done);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
  }

  describe("on a stopped clock", () => {
    // Debounces and timers move only when a test says so.
    let shared: Page;
    beforeEach(async () => {
      shared = page;
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
      });
      await context.addInitScript(holdClipboard);
      await context.addInitScript(() => {
        const ran: string[] = [];
        Object.assign(window, { __ran: ran });
        for (const type of ["load", "error"]) {
          document.addEventListener(
            type,
            ({ target }) => {
              if (target instanceof HTMLScriptElement) ran.push(target.src);
            },
            true,
          );
        }
      });
      page = await context.newPage();
      await page.clock.install({ time: 1_800_000_000_000 });
      await page.clock.pauseAt(1_800_000_001_000);
    });
    afterEach(async () => {
      await page.context().close();
      page = shared;
    });

    /**
     * Holds every script the open page asks for from now on: the crypto
     * libraries, which load on first use. `held` resolves once one is
     * waiting. `finish` lets them go and returns when this page has nothing
     * left to do: every script it asked for has run, every timer up to ten
     * seconds away has fired, and React has rendered what came of it.
     */
    async function holdScripts() {
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let reached = () => {};
      const held = new Promise<void>((resolve) => {
        reached = resolve;
      });
      const asked = new Set<string>();
      await page.route("**/_next/static/chunks/**/*.js", async (route) => {
        asked.add(route.request().url());
        reached();
        await released;
        await route.fallback();
      });
      const waiting = () =>
        page.evaluate((urls) => {
          const { __ran } = window as unknown as { __ran: string[] };
          return urls.filter((url) => !__ran.includes(url));
        }, Array.from(asked));
      const finish = async () => {
        release();
        // What one script starts may ask for another.
        for (let known = -1; known !== asked.size; ) {
          known = asked.size;
          await expect.poll(waiting, { timeout: 15_000 }).toEqual([]);
          await page.clock.runFor(10_000);
          // React renders in a message task, which the clock does not hold.
          await page.evaluate(async () => {
            for (let i = 0; i < 5; i++) {
              await new Promise((resolve) => {
                const { port1, port2 } = new MessageChannel();
                port1.onmessage = resolve;
                port2.postMessage(null);
              });
            }
          });
        }
      };
      return { held, finish };
    }

    // Each run is also left to finish: that its result is there after
    // `finish` is what makes its absence after a cancel mean something.
    it.each([false, true])(
      "does not publish digests after Clear (cleared: %s)",
      async (cleared) => {
        await open("/tools/encode/hash");
        const scripts = await holdScripts();
        await page.fill("#hash-input-text", "abc");
        await page.clock.runFor(300);
        await scripts.held;
        if (cleared) await page.getByRole("button", { name: "Clear" }).click();
        await scripts.finish();
        const results = page.getByText("Hash Results", { exact: true });
        expect(await results.count()).toBe(cleared ? 0 : 1);
      },
    );

    it.each([false, true])(
      "does not replace a pasted JWT with a delayed sample (pasted: %s)",
      async (pasted) => {
        await open("/tools/encode/jwt-verify");
        await page.fill("#jwt-verify-key", "original");
        const scripts = await holdScripts();
        await page.getByRole("button", { name: "Load sample" }).click();
        await scripts.held;
        const token = page.locator("#jwt-verify-token");
        if (pasted) {
          await page.getByRole("button", { name: "Paste" }).click();
          await answer("MY");
          await expect.poll(() => token.inputValue()).toBe("MY");
        }
        await scripts.finish();
        const key = await page.inputValue("#jwt-verify-key");
        if (pasted) {
          expect(await token.inputValue()).toBe("MY");
          expect(key).toBe("original");
        } else {
          expect(await token.inputValue()).toMatch(/^eyJ/);
          expect(key).not.toBe("original");
        }
      },
    );

    it("keeps Hash results on screen while the next ones are computed", async () => {
      await open("/tools/encode/hash");
      await page.fill("#hash-input-text", "abc");
      await page.clock.runFor(300);
      const results = page.getByText("Hash Results", { exact: true });
      await expect.poll(() => results.count()).toBe(1);
      const copies = page.getByRole("button", { name: "Copy to clipboard" });
      await expect.poll(() => copies.first().isEnabled()).toBe(true);
      await page.locator("#hash-input-text").press("End");
      await page.keyboard.type("d");
      // Inside the 300 ms debounce, for as long as the clock stands still:
      // the previous results must not blink out.
      const disabled = () =>
        copies.evaluateAll((nodes) =>
          nodes.map((el) => el.matches(":disabled")),
        );
      await expect.poll(disabled).not.toContain(false);
      expect((await disabled()).length).toBeGreaterThan(1);
      expect(await results.count()).toBe(1);
      await page.clock.runFor(300);
      await expect
        .poll(() => page.locator("main").textContent())
        .toContain(
          "88d4266fd4e6338d13b845fcf289579d209c897823b9217da3e161936f031589",
        );
      await expect.poll(() => copies.first().isEnabled()).toBe(true);
    });
  });

  it("encrypts the replacement file even when a paste is pending", async () => {
    await open("/tools/encode/aes");
    const passphrase = "test-passphrase-1234";
    await page.fill("#aes-passphrase", passphrase);
    await upload("x.txt", "abc");
    const action = page.locator("button[aria-keyshortcuts]").first();
    await expect.poll(() => action.isEnabled()).toBe(true);
    await page.getByRole("button", { name: "Paste" }).click();
    await upload("x.txt", "def");
    await expect.poll(() => action.isEnabled()).toBe(true);
    await answer("MY");
    await action.click();
    const payload = parseAesPayload(await page.inputValue("#aes-output"));
    expect(payload.name).toBe("x.txt");
    const decrypted = await decryptPayloadAesGcm(payload, passphrase);
    expect(new TextDecoder().decode(decrypted)).toBe("def");
  });

  it("keeps the AES file notice while the passphrase is typed", async () => {
    await open("/tools/encode/aes");
    const status = page.locator('[data-slot="tool-status-stack"]');
    await upload("x.txt", "abc");
    await expect
      .poll(() => status.textContent())
      .toContain("Loaded file: x.txt");
    await page.fill("#aes-passphrase", "test-passphrase-1234");
    expect(await status.textContent()).toContain("Loaded file: x.txt");
  });

  it("only publishes the latest AES encryption", async () => {
    await open("/tools/encode/aes");
    await holdEncryption();
    await page.fill("#aes-input", "first");
    await page.fill("#aes-passphrase", "test-passphrase-1234");
    const action = page.locator("button[aria-keyshortcuts]").first();
    await action.click();
    await waitForCrypto();
    expect(await action.isDisabled()).toBe(true);
    expect(await action.evaluate((el) => getComputedStyle(el).opacity)).toBe(
      "0.5",
    );
    await page.getByRole("button", { name: "Paste" }).click();
    await answer("MY");
    await expect.poll(() => page.inputValue("#aes-input")).toBe("MY");
    await action.click();
    // The second encryption is not held; wait for it to land.
    await expect.poll(() => page.inputValue("#aes-output")).not.toBe("");
    const latest = await page.inputValue("#aes-output");
    await releaseCrypto();
    expect(await page.inputValue("#aes-output")).toBe(latest);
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
