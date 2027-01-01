import { readFile } from "node:fs/promises";
import type { Browser, BrowserContext, Page } from "playwright-core";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  decryptPayloadAesGcm,
  encryptBytesAesGcm,
  parseAesPayload,
  serializeAesPayload,
} from "../../src/lib/aes";
import { launchBrowser } from "./browser";
import { TEST_CERTIFICATE } from "./fixtures";
import { makePdf } from "./make-pdf";
import { type Gate, instrument, type ProbeWindow } from "./page-probe";
import { encryptPdf } from "./pdf-helpers";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Tools that hold a secret drop it when the page is hidden for the
 * back/forward cache, where unmount never runs. TOTP and the post-quantum
 * tools check the same in their own files. The secrets are made up.
 */

const SECRET = "wipe-test-secret-with-at-least-32-bytes";
const PLAINTEXT = "wipe-test-plaintext";
const ENGINE_TIMEOUT = 60_000;

describe("secrets when the page is left", () => {
  let server: RunningServer;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  /** AES payloads and a locked PDF, all opened by SECRET. */
  let textPayload: string;
  let filePayload: string;
  let binaryPayload: string;
  let notedPayload: string;
  let lockedPdf: Buffer;
  const plainPdf = makePdf("Page ", 1);
  const pageErrors: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const bytes = new TextEncoder().encode(PLAINTEXT);
    const payload = await encryptBytesAesGcm(bytes, SECRET);
    textPayload = serializeAesPayload(payload);
    notedPayload = JSON.stringify({ ...payload, notes: "private note" });
    binaryPayload = serializeAesPayload(
      await encryptBytesAesGcm(new Uint8Array([...bytes, 0xff]), SECRET),
    );
    filePayload = serializeAesPayload(
      await encryptBytesAesGcm(bytes, SECRET, { name: "private-plan.txt" }),
    );
    lockedPdf = await encryptPdf(plainPdf, SECRET, SECRET);
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await context?.close();
    pageErrors.length = 0;
    context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    await context.addInitScript(instrument);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
  });

  // Checked last, so an error in a late callback cannot pass for a clean page.
  afterEach(() => {
    expect(pageErrors).toEqual([]);
  });

  const open = (route: string) =>
    page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
  /**
   * Hides the page as a browser keeping it for Back does, and reads it in
   * the same task: what is there then is what would be frozen.
   */
  const hide = () =>
    page.evaluate(() => {
      const { __probe: probe } = window as ProbeWindow;
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      );
      return { text: probe.text(), live: probe.live(), urls: probe.urls.size };
    });
  const look = () =>
    page.evaluate(() => {
      const { __probe: probe } = window as ProbeWindow;
      return {
        text: probe.text(),
        live: probe.live(),
        urls: probe.urls.size,
        pagehides: probe.pagehides,
        zeroed: probe.zeroed(),
        workers: { ...probe.workers },
      };
    });

  /**
   * Leaves the page and checks that none of `secrets`, each of which must be
   * there beforehand, is anywhere in it, and that no announcement or blob:
   * URL is left. Nothing may bring them back afterwards either.
   */
  async function leave(secrets: string[], { announces = true } = {}) {
    if (announces)
      await expect.poll(async () => (await look()).live).not.toBe("");
    const before = await look();
    for (const secret of secrets)
      expect(before.text.includes(secret), `"${secret}" was never there`).toBe(
        true,
      );
    const clean = (now: { text: string; live: string; urls: number }) => {
      for (const secret of secrets)
        expect(now.text.includes(secret), `"${secret}" is still there`).toBe(
          false,
        );
      expect(now.live).toBe("");
      expect(now.urls).toBe(0);
    };
    clean(await hide());
    await settle();
    clean(await look());
  }

  /** How many byte arrays that held `text` are now all zeros. */
  const zeroedWith = ({ zeroed }: { zeroed: string[] }, text: string) =>
    zeroed.filter((was) => was.includes(text)).length;

  /** Lets everything already due run: promises, tasks and React's renders. */
  const settle = () =>
    page.evaluate(async () => {
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = resolve;
          port2.postMessage(null);
        });
      }
    });
  const hold = (gate: Gate) =>
    page.evaluate((name) => (window as ProbeWindow).__probe.hold(name), gate);
  /** Waits until the held result exists, so only its delivery is left. */
  const held = (gate: Gate) =>
    page.waitForFunction(
      (name) => (window as ProbeWindow).__probe.waiting(name) > 0,
      gate,
      { timeout: ENGINE_TIMEOUT },
    );
  const release = async (gate: Gate) => {
    await page.evaluate(
      (name) => (window as ProbeWindow).__probe.release(name),
      gate,
    );
    await settle();
  };

  /** Delivers a held result and leaves before React can render it. */
  const releaseAndHide = async (gate: Gate) => {
    await page.evaluate(async (name) => {
      (window as ProbeWindow).__probe.release(name);
      // Only promises run here, never the task React renders in.
      for (let i = 0; i < 1_000; i++) await null;
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      );
    }, gate);
    await settle();
  };

  const radio = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  const checked = (name: string) => radio(name).getAttribute("aria-checked");
  const choose = async (select: string, option: string) => {
    await page.click(select);
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  const runButton = () => page.locator("button[aria-keyshortcuts]").first();
  const upload = (name: string, mimeType: string, buffer: Buffer) =>
    page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({ name, mimeType, buffer });
  const filled = (selector: string) =>
    expect
      .poll(async () =>
        (await page.locator(selector).count()) ? page.inputValue(selector) : "",
      )
      .not.toBe("");

  it("Hash drops the HMAC key and the HMACs, and keeps the text", async () => {
    await open("/tools/encode/hash");
    await page.fill("#hash-input-text", "abc");
    await page.getByRole("checkbox", { name: "Enable HMAC" }).click();
    await page.fill("#hash-hmac-key", SECRET);
    const prompt = page.getByText(
      "Enter an HMAC key to generate keyed hashes.",
    );
    await expect.poll(() => prompt.count()).toBe(0);
    await hide();
    expect(await page.inputValue("#hash-hmac-key")).toBe("");
    expect(await prompt.count()).toBe(1);
    expect(await page.inputValue("#hash-input-text")).toBe("abc");
    // A run started with the key may not bring its HMACs back.
    await page.fill("#hash-hmac-key", SECRET);
    await hide();
    await page.waitForTimeout(800);
    expect(await prompt.count()).toBe(1);
  });

  it("JWT Verify drops the token, the key and the verdict", async () => {
    await open("/tools/encode/jwt-verify");
    await page.getByRole("button", { name: "Load sample" }).click();
    await expect.poll(() => page.inputValue("#jwt-verify-token")).not.toBe("");
    await page.getByRole("button", { name: /^Verify/ }).click();
    const verdict = page
      .locator('[data-slot="card"]')
      .getByText(/Signature verified/);
    await expect.poll(() => verdict.count()).toBeGreaterThan(0);
    await hide();
    expect(await page.inputValue("#jwt-verify-token")).toBe("");
    expect(await page.inputValue("#jwt-verify-key")).toBe("");
    expect(await verdict.count()).toBe(0);
  });

  it("JWT Sign drops the key and the signed token", async () => {
    await open("/tools/encode/jwt-verify");
    await page.getByRole("radio", { name: "Sign" }).click();
    await page.fill("#jwt-verify-payload", '{"sub":"1"}');
    await page.fill("#jwt-verify-key", SECRET);
    await page.getByRole("button", { name: /^Sign/ }).click();
    await expect.poll(() => page.inputValue("#jwt-verify-output")).not.toBe("");
    await hide();
    expect(await page.inputValue("#jwt-verify-key")).toBe("");
    expect(await page.inputValue("#jwt-verify-output")).toBe("");
    expect((await page.content()).includes(SECRET)).toBe(false);
  });

  describe("AES", () => {
    const ROUTE = "/tools/encode/aes";
    async function decrypt(payload: string) {
      await open(ROUTE);
      await radio("Decrypt").click();
      await page.fill("#aes-passphrase", SECRET);
      await page.fill("#aes-input", payload);
      await runButton().click();
    }
    const fillEncrypt = async () => {
      await page.fill("#aes-passphrase", SECRET);
      await page.fill("#aes-input", PLAINTEXT);
    };

    it("drops the passphrase, plaintext and payload, and keeps the settings", async () => {
      await open(ROUTE);
      await choose("#aes-pbkdf2-iteration-count", "150k");
      await choose("#aes-text-encoding", "Latin-1");
      await fillEncrypt();
      await runButton().click();
      await filled("#aes-output");
      const payload = await page.inputValue("#aes-output");
      await leave([SECRET, PLAINTEXT, payload]);
      expect(await page.locator("#aes-output").count()).toBe(0);
      expect(
        await page.locator("#aes-pbkdf2-iteration-count").textContent(),
      ).toBe("150k");
      expect(await page.locator("#aes-text-encoding").textContent()).toBe(
        "Latin-1",
      );
    });

    it("drops the decrypted text, and keeps the payload to decrypt", async () => {
      await decrypt(textPayload);
      await filled("#aes-output");
      await leave([SECRET, PLAINTEXT]);
      expect(await page.inputValue("#aes-input")).toBe(textPayload);
      expect(await checked("Decrypt")).toBe("true");
    });

    it("drops a payload with a note that decrypting ignores", async () => {
      await decrypt(notedPayload);
      await filled("#aes-output");
      await leave([SECRET, PLAINTEXT, "private note"]);
    });

    it("drops a decrypted file, its name and its download", async () => {
      await decrypt(filePayload);
      await page.getByRole("link", { name: "Download" }).waitFor();
      expect((await look()).urls).toBe(1);
      await leave([SECRET, "private-plan.txt"]);
      // The decrypted bytes and the copy made for the file are both zeroed.
      expect(zeroedWith(await look(), PLAINTEXT)).toBe(2);
    });

    it("zeroes decrypted bytes that are not valid text", async () => {
      await decrypt(binaryPayload);
      await page.getByText(/Invalid UTF-8 bytes/).waitFor();
      expect(zeroedWith(await look(), PLAINTEXT)).toBe(1);
    });

    it("drops a download made just before leaving, before it is shown", async () => {
      await open(ROUTE);
      await radio("Decrypt").click();
      await page.fill("#aes-passphrase", SECRET);
      await page.fill("#aes-input", filePayload);
      await hold("decrypt");
      await runButton().click();
      await held("decrypt");
      const made = await page.evaluate(async () => {
        const { __probe: probe } = window as ProbeWindow;
        probe.release("decrypt");
        // Only promises run here, so React has not rendered the new URL.
        for (let i = 0; i < 1_000 && probe.urls.size === 0; i++) await null;
        const urls = probe.urls.size;
        window.dispatchEvent(
          new PageTransitionEvent("pagehide", { persisted: true }),
        );
        return urls;
      });
      expect(made).toBe(1);
      await settle();
      const after = await look();
      expect(after.urls).toBe(0);
      expect(after.text.includes(SECRET)).toBe(false);
      expect(await page.locator("#aes-output").count()).toBe(0);
    });

    it("drops an uploaded file and zeroes its bytes", async () => {
      await open(ROUTE);
      await upload("private-plan.txt", "text/plain", Buffer.from(PLAINTEXT));
      await expect
        .poll(() => page.inputValue("#aes-input"))
        .toContain("private-plan.txt");
      await leave(["private-plan.txt"], { announces: false });
      // As read from the file, and as the page keeps them.
      expect(zeroedWith(await look(), PLAINTEXT)).toBe(2);
      expect(await checked("File")).toBe("true");
    });

    /** Uploads a file whose bytes have arrived, but not word of its end. */
    const readAllButTheEnd = async () => {
      await open(ROUTE);
      await hold("read");
      await upload("private-plan.txt", "text/plain", Buffer.from(PLAINTEXT));
      await held("read");
      await page.evaluate(() => {
        const { __probe: probe } = window as ProbeWindow;
        probe.release("read");
        probe.hold("read");
      });
      await held("read");
    };

    it("zeroes the part of a file read so far, without waiting for the rest", async () => {
      await readAllButTheEnd();
      await hide();
      expect(zeroedWith(await look(), PLAINTEXT)).toBe(1);
    });

    // Paste is caught before the clipboard answers, as when it is denied.
    it.each([
      {
        by: "another upload",
        abandon: () =>
          upload("other.txt", "text/plain", Buffer.from("another file")),
      },
      {
        by: "Paste",
        abandon: async () => {
          await hold("clipboard");
          await page.getByRole("button", { name: "Paste" }).click();
          await held("clipboard");
        },
      },
      {
        by: "Clear",
        abandon: () =>
          page.getByRole("button", { name: "Clear", exact: true }).click(),
      },
      { by: "Decrypt", abandon: () => radio("Decrypt").click() },
      { by: "Text", abandon: () => radio("Text").click() },
    ])(
      "zeroes a file still being read as soon as $by abandons it",
      async ({ abandon }) => {
        await readAllButTheEnd();
        await abandon();
        await settle();
        expect(zeroedWith(await look(), PLAINTEXT)).toBe(1);
      },
    );

    it("keeps the bytes of a file that replaces one still being read", async () => {
      await readAllButTheEnd();
      await upload("other.txt", "text/plain", Buffer.from("another file"));
      await release("read");
      await expect
        .poll(() => page.inputValue("#aes-input"))
        .toContain("other.txt");
      await page.fill("#aes-passphrase", SECRET);
      await runButton().click();
      await filled("#aes-output");
      const payload = parseAesPayload(await page.inputValue("#aes-output"));
      const bytes = await decryptPayloadAesGcm(payload, SECRET);
      expect(new TextDecoder().decode(bytes)).toBe("another file");
    });

    it("zeroes an uploaded file on Clear", async () => {
      await open(ROUTE);
      await upload("private-plan.txt", "text/plain", Buffer.from(PLAINTEXT));
      await expect
        .poll(() => page.inputValue("#aes-input"))
        .toContain("private-plan.txt");
      await page.getByRole("button", { name: "Clear", exact: true }).click();
      expect(zeroedWith(await look(), PLAINTEXT)).toBe(2);
    });

    it("zeroes a file read just before leaving, before it is shown", async () => {
      await readAllButTheEnd();
      await releaseAndHide("read");
      const now = await look();
      expect(zeroedWith(now, PLAINTEXT)).toBe(2);
      expect(now.text.includes("private-plan.txt")).toBe(false);
    });

    it("drops plaintext left in the field after switching to Decrypt", async () => {
      await open(ROUTE);
      await fillEncrypt();
      await radio("Decrypt").click();
      await leave([SECRET, PLAINTEXT], { announces: false });
    });

    it("drops plaintext that only starts like a payload", async () => {
      await open(ROUTE);
      await page.fill("#aes-input", `st-aesgcm: ${PLAINTEXT}`);
      await radio("Decrypt").click();
      await leave([PLAINTEXT], { announces: false });
    });

    // Each run is also left to finish: that its result shows after `release`
    // is what makes its absence after leaving mean something.
    it.each([
      { verb: "encryption", left: false },
      { verb: "encryption", left: true },
      { verb: "decryption", left: false },
      { verb: "decryption", left: true },
    ] as const)(
      "publishes no $verb finished after leaving (left: $left)",
      async ({ verb, left }) => {
        const gate = verb === "encryption" ? "encrypt" : "decrypt";
        await open(ROUTE);
        if (verb === "decryption") await radio("Decrypt").click();
        await fillEncrypt();
        if (verb === "decryption") await page.fill("#aes-input", filePayload);
        await hold(gate);
        await runButton().click();
        await held(gate);
        expect(await runButton().textContent()).toContain("Working");
        if (left) await leave([SECRET], { announces: false });
        await release(gate);
        const after = await look();
        expect(await page.locator("#aes-output").count()).toBe(left ? 0 : 1);
        expect(after.urls).toBe(left ? 0 : 1);
        expect(after.live === "").toBe(left);
        expect(after.text.includes(SECRET)).toBe(!left);
        if (verb === "decryption" && left)
          expect(zeroedWith(after, PLAINTEXT)).toBe(1);
        expect(await runButton().getAttribute("aria-disabled")).toBe("false");
      },
    );

    it.each([false, true])(
      "drops a file still being read (left: %s)",
      async (left) => {
        await open(ROUTE);
        await hold("read");
        await upload("private-plan.txt", "text/plain", Buffer.from(PLAINTEXT));
        await held("read");
        if (left) await leave(["private-plan.txt"], { announces: false });
        await release("read");
        const now = await look();
        const { text } = now;
        if (left) expect(zeroedWith(now, PLAINTEXT)).toBe(1);
        expect(text.includes("private-plan.txt")).toBe(!left);
        expect(text.includes("Reading file")).toBe(false);
      },
    );
  });

  describe("RSA", () => {
    const ROUTE = "/tools/encode/rsa";
    const newKeys = () =>
      page.evaluate(async () => {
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
        const pem = (label: string, der: ArrayBuffer) => {
          const body = btoa(String.fromCharCode(...new Uint8Array(der)));
          return `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
        };
        return {
          privatePem: pem(
            "PRIVATE KEY",
            await crypto.subtle.exportKey("pkcs8", pair.privateKey),
          ),
          publicPem: pem(
            "PUBLIC KEY",
            await crypto.subtle.exportKey("spki", pair.publicKey),
          ),
        };
      });
    const body = (pem: string) => pem.split("\n")[1];
    async function sign(privatePem: string) {
      await page.fill("#rsa-message", "message to sign");
      await page.fill("#rsa-key", privatePem);
      await runButton().click();
      await filled("#rsa-signature");
      return page.inputValue("#rsa-signature");
    }

    it("drops the private key and signature, and keeps the message and settings", async () => {
      await open(ROUTE);
      const { privatePem } = await newKeys();
      await choose("#rsa-signature-encoding", "Hex");
      const signature = await sign(privatePem);
      await leave([body(privatePem), signature]);
      expect(await page.inputValue("#rsa-key")).toBe("");
      expect(await page.inputValue("#rsa-message")).toBe("message to sign");
      expect(await page.locator("#rsa-signature-encoding").textContent()).toBe(
        "Hex",
      );
    });

    it("drops a private key left in the field after switching to Verify", async () => {
      await open(ROUTE);
      const { privatePem } = await newKeys();
      await page.fill("#rsa-key", privatePem);
      await radio("Verify").click();
      await leave([body(privatePem)], { announces: false });
      expect(await checked("Verify")).toBe("true");
    });

    it("drops a private key labelled as a public one", async () => {
      await open(ROUTE);
      const { privatePem } = await newKeys();
      await page.fill(
        "#rsa-key",
        privatePem.replaceAll("PRIVATE KEY", "PUBLIC KEY"),
      );
      await leave([body(privatePem)], { announces: false });
    });

    it("keeps a public key and the signature being verified, without the verdict", async () => {
      await open(ROUTE);
      const { privatePem, publicPem } = await newKeys();
      const signature = await sign(privatePem);
      await radio("Verify").click();
      await page.fill("#rsa-key", publicPem);
      await page.fill("#rsa-signature", `${signature}\n`);
      await runButton().click();
      await page.getByText("Signature is valid", { exact: true }).waitFor();
      await leave(["Signature is valid"]);
      expect(await page.inputValue("#rsa-key")).toBe(publicPem);
      expect(await page.inputValue("#rsa-signature")).toBe(`${signature}\n`);
    });

    it.each([false, true])(
      "publishes no signature finished after leaving (left: %s)",
      async (left) => {
        await open(ROUTE);
        const { privatePem } = await newKeys();
        await page.fill("#rsa-message", "message to sign");
        await page.fill("#rsa-key", privatePem);
        await hold("sign");
        await runButton().click();
        await held("sign");
        expect(await runButton().textContent()).toContain("Working");
        if (left) await leave([body(privatePem)], { announces: false });
        await release("sign");
        const after = await look();
        expect((await page.inputValue("#rsa-signature")) === "").toBe(left);
        expect(after.live === "").toBe(left);
        expect(after.text.includes(body(privatePem))).toBe(!left);
        expect(await runButton().getAttribute("aria-disabled")).toBe("false");
      },
    );
  });

  describe("PDF passwords", () => {
    const OWNER = "wipe-test-owner-password";
    const download = () => page.getByRole("link", { name: /Download/ });
    const submit = () => page.locator('button[type="submit"]');

    async function fillEncrypt() {
      await open("/tools/pdf/encrypt");
      await upload("report.pdf", "application/pdf", plainPdf);
      await page.fill("#pdf-password", SECRET);
      await page.fill("#pdf-password-confirm", SECRET);
      await page.getByText("Permissions password (optional)").click();
      await page.fill("#pdf-owner-password", OWNER);
    }
    async function fillUnlock() {
      await open("/tools/pdf/unlock");
      await upload("report.pdf", "application/pdf", lockedPdf);
      await page.fill("#pdf-password", SECRET);
    }

    it(
      "Protect drops all three passwords and the result, and keeps the file and settings",
      async () => {
        await fillEncrypt();
        await radio("AES-128").click();
        await page.getByRole("checkbox", { name: "Printing" }).click();
        await page.getByRole("button", { name: "Show password" }).click();
        await submit().click();
        await download().waitFor({ timeout: ENGINE_TIMEOUT });
        await leave([SECRET, OWNER, "report-protected.pdf"]);
        for (const field of ["", "-confirm"])
          expect(await page.getAttribute(`#pdf-password${field}`, "type")).toBe(
            "password",
          );
        expect((await look()).text).toContain("report.pdf");
        expect(await checked("AES-128")).toBe("true");
        expect(
          await page
            .getByRole("checkbox", { name: "Printing" })
            .getAttribute("aria-checked"),
        ).toBe("false");
      },
      2 * ENGINE_TIMEOUT,
    );

    it(
      "Unlock drops the password and the unlocked PDF, and keeps the locked file",
      async () => {
        await fillUnlock();
        await page.getByRole("button", { name: "Show password" }).click();
        await submit().click();
        await download().waitFor({ timeout: ENGINE_TIMEOUT });
        await leave([SECRET, "report-unlocked.pdf"]);
        expect(await page.getAttribute("#pdf-password", "type")).toBe(
          "password",
        );
        expect((await look()).text).toContain("report.pdf");
      },
      2 * ENGINE_TIMEOUT,
    );

    it.each(
      (["Protect", "Unlock"] as const).flatMap((tool) =>
        (["read", "worker"] as const).flatMap((gate) =>
          [false, true].map((left) => ({ tool, gate, left })),
        ),
      ),
    )(
      "$tool stops a run left at its $gate step (left: $left)",
      async ({ tool, gate, left }) => {
        await (tool === "Protect" ? fillEncrypt() : fillUnlock());
        await hold(gate);
        await submit().click();
        await held(gate);
        if (left) {
          await leave([SECRET], { announces: false });
          // An engine at work holds the document and password: it is ended.
          const made = gate === "worker" ? 1 : 0;
          expect((await look()).workers).toEqual({ made, ended: made });
        }
        await release(gate);
        if (left) {
          const after = await look();
          expect(after.workers.made).toBe(gate === "worker" ? 1 : 0);
          expect(after.live).toBe("");
          expect(after.urls).toBe(0);
          expect(await download().count()).toBe(0);
          expect(await submit().isEnabled()).toBe(true);
        } else if (gate === "read") {
          expect((await look()).workers.made).toBe(1);
          await download().waitFor({ timeout: ENGINE_TIMEOUT });
        } else {
          expect(await download().count()).toBe(1);
          expect((await look()).urls).toBe(1);
        }
      },
      2 * ENGINE_TIMEOUT,
    );
  });

  it.each(["Password", "Passphrase"])(
    "Password Generator drops a %s batch, and keeps the settings",
    async (type) => {
      await open("/tools/ids/password");
      await radio(type).click();
      await choose("#password-count", "3");
      await expect.poll(() => runButton().isEnabled()).toBe(true);
      await runButton().click();
      await filled("#password-output");
      const batch = (await page.inputValue("#password-output")).split("\n");
      expect(batch).toHaveLength(3);
      // As the field holds them, since HTML escapes some symbols.
      await leave([batch.join("\n"), ...batch]);
      expect(await page.locator("#password-output").count()).toBe(0);
      expect(await checked(type)).toBe("true");
      expect(await page.locator("#password-count").textContent()).toBe("3");
    },
  );

  const base64url = (text: string) => Buffer.from(text).toString("base64url");
  const TOKEN = `${base64url('{"alg":"HS256"}')}.${base64url('{"sub":"wipe-test-subject"}')}.${base64url("signature")}`;

  it("JWT Decoder drops the token and what it decoded to", async () => {
    await open("/tools/encode/jwt");
    await page.fill("#jwt-input", TOKEN);
    await leave([TOKEN, "wipe-test-subject"]);
  });

  // A DER UTF8String, so that decoding it shows the secret.
  const DER = Buffer.concat([
    Buffer.from([0x0c, SECRET.length]),
    Buffer.from(SECRET),
  ]);

  it("ASN.1 Decoder drops pasted DER and its tree", async () => {
    await open("/tools/encode/asn1");
    await page.fill("#asn1-input", DER.toString("hex"));
    await page.getByRole("list", { name: "ASN.1 structure" }).waitFor();
    await leave([DER.toString("hex"), SECRET]);
  });

  it("ASN.1 Decoder drops an uploaded file and zeroes its bytes", async () => {
    await open("/tools/encode/asn1");
    const base64 = DER.toString("base64");
    await upload(
      "private.pem",
      "application/x-pem-file",
      Buffer.from(`-----BEGIN DATA-----\n${base64}\n-----END DATA-----\n`),
    );
    await page.getByRole("list", { name: "ASN.1 structure" }).waitFor();
    await leave(["private.pem", SECRET]);
    // The PEM file as read, and the DER decoded from it.
    const now = await look();
    expect(zeroedWith(now, base64)).toBe(1);
    expect(zeroedWith(now, SECRET)).toBe(1);
  });

  it.each([false, true])(
    "ASN.1 Decoder drops a file still being read (left: %s)",
    async (left) => {
      await open("/tools/encode/asn1");
      await hold("read");
      await upload("private.der", "application/octet-stream", DER);
      await held("read");
      if (left) await hide();
      await release("read");
      const now = await look();
      expect(now.text.includes("private.der")).toBe(!left);
      if (left) expect(zeroedWith(now, SECRET)).toBe(1);
    },
  );

  it("ASN.1 Decoder zeroes an uploaded file on Clear", async () => {
    await open("/tools/encode/asn1");
    await upload("private.der", "application/octet-stream", DER);
    await page.getByRole("list", { name: "ASN.1 structure" }).waitFor();
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    expect(zeroedWith(await look(), SECRET)).toBeGreaterThan(0);
  });

  it("ASN.1 Decoder zeroes a file read just before leaving", async () => {
    await open("/tools/encode/asn1");
    await hold("read");
    await upload("private.der", "application/octet-stream", DER);
    await held("read");
    await releaseAndHide("read");
    const now = await look();
    expect(zeroedWith(now, SECRET)).toBe(1);
    expect(now.text.includes("private.der")).toBe(false);
  });

  describe("TLS Certificate Decoder", () => {
    const ROUTE = "/tools/encode/tls-cert";
    // A server's bundle: Analyze reads the certificate and skips the key.
    const KEY = Buffer.from(SECRET.repeat(4)).toString("base64");
    const BUNDLE = `${TEST_CERTIFICATE}\n-----BEGIN PRIVATE KEY-----\n${KEY}\n-----END PRIVATE KEY-----`;
    const parsed = () => page.getByText("Parsed 1 certificate");

    it("drops a private key pasted with a certificate", async () => {
      await open(ROUTE);
      await page.fill("#tls-cert-input", BUNDLE);
      await runButton().click();
      await parsed().waitFor();
      await leave([KEY]);
      expect(await page.inputValue("#tls-cert-input")).toBe("");
      expect(await parsed().count()).toBe(0);
    });

    it.each([false, true])(
      "drops a file still being read (left: %s)",
      async (left) => {
        await open(ROUTE);
        await hold("read");
        await upload("bundle.pem", "text/plain", Buffer.from(BUNDLE));
        await held("read");
        if (left) await hide();
        await release("read");
        expect(await page.inputValue("#tls-cert-input")).toBe(
          left ? "" : BUNDLE,
        );
      },
    );

    it.each([false, true])(
      "shows no result finished after leaving (left: %s)",
      async (left) => {
        await open(ROUTE);
        // Once first, so the run below does not wait for its hash to load.
        await page.fill("#tls-cert-input", BUNDLE);
        await runButton().click();
        await parsed().waitFor();
        await page.getByRole("button", { name: "Clear", exact: true }).click();
        await page.fill("#tls-cert-input", BUNDLE);
        await runButton().evaluate((button: HTMLElement, leaving) => {
          button.click();
          if (leaving)
            window.dispatchEvent(
              new PageTransitionEvent("pagehide", { persisted: true }),
            );
        }, left);
        await settle();
        expect(await parsed().count()).toBe(left ? 0 : 1);
        expect(await runButton().getAttribute("aria-disabled")).toBe("false");
      },
    );
  });

  it("QR Code drops the text and its code, and keeps the settings", async () => {
    await open("/tools/ids/qrcode");
    await choose("#qrcode-error-correction-level", "H · ~30% recovery");
    await page.fill("#qr-input", `WIFI:T:WPA;S:Home;P:${SECRET};;`);
    const code = page.getByRole("img", { name: "Generated QR code" });
    await code.waitFor();
    expect((await look()).urls).toBe(1);
    await leave([SECRET]);
    expect(await code.count()).toBe(0);
    expect(
      await page.locator("#qrcode-error-correction-level").textContent(),
    ).toBe("H · ~30% recovery");
  });

  const SECRET_URL = `https://private-user:${SECRET}@private-host.test:8443/private-path?token=wipe-test-token#private-part`;

  it("URL Parser drops the URL and every part of it", async () => {
    await open("/tools/encode/url-parser");
    await page.fill("#url-parser-input", SECRET_URL);
    await expect.poll(() => page.inputValue("#url-password")).toBe(SECRET);
    await leave([
      SECRET,
      "private-user",
      "private-host.test",
      "8443",
      "private-path",
      "wipe-test-token",
      "private-part",
    ]);
  });

  it.each([false, true])(
    "URL Parser does not parse a URL once left (left: %s)",
    async (left) => {
      await page.clock.install({ time: 1_800_000_000_000 });
      await open("/tools/encode/url-parser");
      await page.clock.pauseAt(1_800_000_600_000);
      await page.fill("#url-parser-input", SECRET_URL);
      expect(await page.inputValue("#url-password")).toBe("");
      if (left) await hide();
      // The parse waits 300 ms.
      await page.clock.runFor(1_000);
      await settle();
      expect(await page.inputValue("#url-password")).toBe(left ? "" : SECRET);
    },
  );

  it.each(
    [
      { route: "/tools/encode/aes", field: "#aes-input" },
      { route: "/tools/encode/rsa", field: "#rsa-message" },
      { route: "/tools/encode/jwt", field: "#jwt-input" },
      { route: "/tools/encode/asn1", field: "#asn1-input" },
      { route: "/tools/encode/tls-cert", field: "#tls-cert-input" },
      { route: "/tools/encode/url-parser", field: "#url-parser-input" },
      { route: "/tools/ids/qrcode", field: "#qr-input" },
    ].flatMap((tool) => [false, true].map((left) => ({ ...tool, left }))),
  )(
    "$route drops a paste answered after leaving (left: $left)",
    async ({ route, field, left }) => {
      await open(route);
      await page.evaluate((text) => {
        (window as ProbeWindow).__probe.clipboard = text;
      }, SECRET);
      await hold("clipboard");
      await page.getByRole("button", { name: "Paste" }).first().click();
      await held("clipboard");
      if (left) await hide();
      await release("clipboard");
      expect(await page.inputValue(field)).toBe(left ? "" : SECRET);
    },
  );

  describe("a download", () => {
    // Following a Download link must not count as leaving, or the result
    // would vanish as it is saved.
    async function keepsResult(button: () => Promise<void>) {
      const before = await look();
      expect(before.urls).toBe(1);
      const [saved] = await Promise.all([
        page.waitForEvent("download"),
        button(),
      ]);
      expect(await saved.failure()).toBeNull();
      await settle();
      const after = await look();
      expect(after.pagehides).toBe(0);
      expect(after.urls).toBe(1);
      expect(after.live).toBe(before.live);
      return {
        name: saved.suggestedFilename(),
        body: await readFile(await saved.path()),
      };
    }
    const follow = () => page.getByRole("link", { name: /Download/ }).click();

    it("from AES leaves the result on the page", async () => {
      await open("/tools/encode/aes");
      await radio("Decrypt").click();
      await page.fill("#aes-passphrase", SECRET);
      await page.fill("#aes-input", filePayload);
      await runButton().click();
      await filled("#aes-output");
      const saved = await keepsResult(follow);
      expect(saved.name).toBe("private-plan.txt");
      // Zeroing the page's own copies must not reach the file.
      expect(saved.body.toString()).toBe(PLAINTEXT);
      expect(await page.inputValue("#aes-passphrase")).toBe(SECRET);
    });

    it.each([
      ["encrypt", "report-protected.pdf"],
      ["unlock", "report-unlocked.pdf"],
    ])(
      "from PDF %s leaves the result on the page",
      async (slug, name) => {
        await open(`/tools/pdf/${slug}`);
        await upload(
          "report.pdf",
          "application/pdf",
          slug === "encrypt" ? plainPdf : lockedPdf,
        );
        await page.fill("#pdf-password", SECRET);
        if (slug === "encrypt")
          await page.fill("#pdf-password-confirm", SECRET);
        await page.locator('button[type="submit"]').click();
        await page
          .getByRole("link", { name: /Download/ })
          .waitFor({ timeout: ENGINE_TIMEOUT });
        expect((await keepsResult(follow)).name).toBe(name);
        expect(await page.inputValue("#pdf-password")).toBe(SECRET);
      },
      2 * ENGINE_TIMEOUT,
    );

    it.each(["SVG", "PNG"])(
      "of a QR %s leaves the code on the page",
      async (type) => {
        await open("/tools/ids/qrcode");
        await page.fill("#qr-input", SECRET);
        await page.getByRole("img", { name: "Generated QR code" }).waitFor();
        const saved = await keepsResult(() =>
          page.getByRole("button", { name: type, exact: true }).click(),
        );
        expect(saved.name).toBe(`qrcode.${type.toLowerCase()}`);
        expect(await page.inputValue("#qr-input")).toBe(SECRET);
      },
    );
  });
});
