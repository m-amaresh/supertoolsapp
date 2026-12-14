import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { makeFormPdf, makePdf, makeTaggedPdf } from "./make-pdf";
import { encryptPdf } from "./pdf-helpers";
import { type RunningServer, startProductionServer } from "./server";

/**
 * A form-based PDF tool moves focus to its result once a run succeeds.
 *
 * Until this was wired in, these ten tools left focus on the button that had
 * just run, so the next Tab went on through the form instead of reaching the
 * Download link, and nothing told a keyboard user the result had arrived
 * below. Where a run makes several files, focus goes to "Download all".
 */

const RUN_TIMEOUT = 60_000;
const PASSPHRASE = "correct horse battery staple";

interface Case {
  route: string;
  /** Files set on the tool's file input. */
  files: (
    page: Page,
  ) => Promise<{ name: string; mimeType: string; buffer: Buffer }[]>;
  /** Live-region text that says the file was read and the tool is ready. */
  ready?: RegExp;
  /** Anything to fill or choose before running. */
  prepare?: (page: Page) => Promise<void>;
  /** The button that runs the tool. */
  action: string;
  /** The accessible name focus should land on. */
  focus: RegExp;
}

const pdf = (name: string, buffer: Buffer | Uint8Array) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(buffer),
});

/** A solid 30 × 20 PNG, encoded by the browser. */
async function browserPng(page: Page) {
  const encoded = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 30;
    canvas.height = 20;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    context.fillStyle = "#3366cc";
    context.fillRect(0, 0, 30, 20);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    const bytes = new Uint8Array(await (blob as Blob).arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  });
  return Buffer.from(encoded, "base64");
}

const CASES: Case[] = [
  {
    route: "/tools/pdf/unlock",
    files: async () => [
      pdf("locked.pdf", await encryptPdf(makePdf("U", 1), "open", "owner")),
    ],
    prepare: (page) => page.locator("#pdf-password").fill("open"),
    action: "Unlock PDF",
    focus: /^Download$/,
  },
  {
    route: "/tools/pdf/encrypt",
    files: async () => [pdf("plain.pdf", makePdf("E", 1))],
    prepare: async (page) => {
      await page.locator("#pdf-password").fill(PASSPHRASE);
      await page.locator("#pdf-password-confirm").fill(PASSPHRASE);
    },
    action: "Protect PDF",
    focus: /^Download$/,
  },
  {
    route: "/tools/pdf/split",
    files: async () => [pdf("report.pdf", makePdf("S", 4))],
    ready: /4 pages/,
    prepare: (page) => page.locator("#pdf-split-range").fill("2"),
    action: "Split PDF",
    focus: /^Download$/,
  },
  {
    route: "/tools/pdf/split",
    files: async () => [pdf("report.pdf", makePdf("S", 4))],
    ready: /4 pages/,
    prepare: async (page) => {
      await page.getByRole("radio", { name: "Split into files" }).click();
      await page.locator("#pdf-split-size").fill("2");
    },
    action: "Split PDF",
    focus: /^Download all/,
  },
  {
    route: "/tools/pdf/compress",
    files: async () => [pdf("report.pdf", makePdf("Repetitive text ", 40))],
    action: "Compress PDF",
    focus: /^Download$/,
  },
  {
    route: "/tools/pdf/rotate",
    files: async () => [pdf("scan.pdf", makePdf("R", 2))],
    ready: /2 pages/,
    action: "Rotate PDF",
    focus: /^Download$/,
  },
  {
    route: "/tools/pdf/to-image",
    files: async () => [pdf("deck.pdf", makePdf("I", 1))],
    ready: /1 page/,
    prepare: (page) => page.getByRole("radio", { name: "72 DPI" }).click(),
    action: "Convert to images",
    focus: /^Download page 1$/,
  },
  {
    route: "/tools/pdf/to-image",
    files: async () => [pdf("deck.pdf", makePdf("I", 2))],
    ready: /2 pages/,
    prepare: (page) => page.getByRole("radio", { name: "72 DPI" }).click(),
    action: "Convert to images",
    focus: /^Download all/,
  },
  {
    route: "/tools/pdf/from-images",
    files: async (page) => [
      {
        name: "shot.png",
        mimeType: "image/png",
        buffer: await browserPng(page),
      },
    ],
    ready: /1 image queued/,
    action: "Create PDF",
    focus: /^Download$/,
  },
  {
    route: "/tools/pdf/metadata",
    files: async () => [pdf("plan.pdf", makeTaggedPdf(true))],
    ready: /metadata fields found/,
    action: "Remove metadata",
    focus: /^Download$/,
  },
  {
    route: "/tools/pdf/organize",
    files: async () => [pdf("deck.pdf", makePdf("O", 2))],
    prepare: async (page) => {
      await expect
        .poll(() => page.locator('[data-slot="organize-grid"] > li').count(), {
          timeout: RUN_TIMEOUT,
        })
        .toBe(2);
      await page.getByRole("button", { name: "Move page 2 earlier" }).click();
    },
    action: "Save PDF",
    focus: /^Download$/,
  },
  {
    route: "/tools/pdf/flatten",
    files: async () => [pdf("form.pdf", makeFormPdf())],
    action: "Flatten PDF",
    focus: /^Download$/,
  },
];

describe("pdf result focus", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    page = await context.newPage();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  async function waitForLive(pattern: RegExp) {
    await page.waitForFunction(
      (source) =>
        new RegExp(source, "i").test(
          document.querySelector("[aria-live]")?.textContent ?? "",
        ),
      pattern.source,
      { timeout: RUN_TIMEOUT },
    );
  }

  it.each(CASES)(
    "$route focuses $focus after $action",
    async ({ route, files, ready, prepare, action, focus }) => {
      await page.goto(`${server.baseUrl}${route}`, {
        waitUntil: "networkidle",
      });
      await page.locator('input[type="file"]').setInputFiles(await files(page));
      if (ready) await waitForLive(ready);
      await prepare?.(page);

      const button = page.getByRole("button", { name: action });
      await expect
        .poll(() => button.isEnabled(), { timeout: RUN_TIMEOUT })
        .toBe(true);
      await button.click();

      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const el = document.activeElement as HTMLElement | null;
              // The body's text contains every label on the page; focus
              // that fell back to it has not reached the result.
              if (!el || el === document.body) return "<body>";
              return (
                el.getAttribute("aria-label") ?? el.textContent?.trim() ?? ""
              );
            }),
          {
            timeout: RUN_TIMEOUT,
            message: `${route}: focus should move to the result`,
          },
        )
        .toMatch(focus);
    },
    RUN_TIMEOUT * 2,
  );

  // Clear removes the file and, with it, the control that had focus.
  const clearRoutes = [
    "/tools/pdf/unlock",
    "/tools/pdf/encrypt",
    "/tools/pdf/split",
    "/tools/pdf/compress",
    "/tools/pdf/rotate",
    "/tools/pdf/to-image",
    "/tools/pdf/from-images",
    "/tools/pdf/metadata",
    "/tools/pdf/organize",
    "/tools/pdf/flatten",
    "/tools/pdf/to-text",
    "/tools/pdf/page-numbers",
    "/tools/pdf/watermark",
    "/tools/pdf/compare",
  ];
  it.each(clearRoutes)(
    "%s returns focus to the file chooser after Clear",
    async (route) => {
      await page.goto(`${server.baseUrl}${route}`, {
        waitUntil: "networkidle",
      });
      const chosen =
        route === "/tools/pdf/from-images"
          ? [
              {
                name: "shot.png",
                mimeType: "image/png",
                buffer: await browserPng(page),
              },
            ]
          : [pdf("doc.pdf", makePdf("C", 1))];
      await page.locator('input[type="file"]').first().setInputFiles(chosen);
      const clear = page.getByRole("button", { name: "Clear" }).first();
      await clear.waitFor({ state: "visible", timeout: RUN_TIMEOUT });
      await clear.focus();
      await page.keyboard.press("Enter");
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const el = document.activeElement;
              if (!el || el === document.body) return "<body>";
              return el.textContent?.trim() ?? "";
            }),
          { message: `${route}: focus after Clear` },
        )
        .toMatch(/^choose (a file|files)$/);
    },
    RUN_TIMEOUT,
  );
});
