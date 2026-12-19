import type { Browser, BrowserContext, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Tools that run in a Web Worker must recover when the worker cannot be
 * created at all: a browser can throw from the constructor (a blocked or
 * unsupported worker) before any error handler is attached. Each tool shows
 * an error, leaves its button usable and works once workers do.
 */

/** Makes `new Worker` throw while `__blockWorkers` is true. */
function controlWorkers() {
  const RealWorker = window.Worker;
  const control = window as unknown as { __blockWorkers: boolean };
  control.__blockWorkers = false;
  window.Worker = class extends RealWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      if (control.__blockWorkers) {
        throw new DOMException("Workers are blocked", "SecurityError");
      }
      super(url, options);
    }
  };
}

describe("worker failures", () => {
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
    pageErrors.length = 0;
    context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    await context.addInitScript(controlWorkers);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
  });

  const open = (route: string) =>
    page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
  const blockWorkers = (block: boolean) =>
    page.evaluate((value) => {
      (window as unknown as { __blockWorkers: boolean }).__blockWorkers = value;
    }, block);
  const crashed = () => page.getByText("Something went wrong").count();

  it("ML-DSA key generation reports the failure and can try again", async () => {
    await open("/tools/pqc/ml-dsa-keygen");
    await blockWorkers(true);
    const generate = page.getByRole("button", { name: /^Generat(e|ing)/ });
    await generate.click();
    await expect
      .poll(() =>
        page
          .getByText("Key generation failed to start in this browser.")
          .count(),
      )
      .toBe(1);
    expect(await generate.textContent()).toMatch(/^Generate/);
    expect(await generate.isEnabled()).toBe(true);

    await blockWorkers(false);
    await generate.click();
    await expect
      .poll(() => page.locator("#sig-public-key").count(), { timeout: 20_000 })
      .toBe(1);
    expect(await crashed()).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  it("the ACVP validator reports the failure and can try again", async () => {
    await open("/tools/pqc/acvp-validator");
    await page
      .getByRole("button", { name: "Load sample", exact: true })
      .click();
    await blockWorkers(true);
    const validate = page.getByRole("button", { name: /^Validat(e|ing)/ });
    await validate.click();
    await expect
      .poll(() =>
        page
          .getByText("The validator failed to start in this browser.")
          .count(),
      )
      .toBe(1);
    expect(await validate.textContent()).toMatch(/^Validate/);

    await blockWorkers(false);
    await validate.click();
    await expect
      .poll(() =>
        page.getByRole("region", { name: "Validation report" }).count(),
      )
      .toBe(1);
    expect(await crashed()).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  it("the regex tester shows an error instead of the error page", async () => {
    await open("/tools/text/regex");
    await blockWorkers(true);
    await page.locator("#regex-test-string").fill("abc");
    await page.locator("#regex-pattern").fill("a");
    await expect
      .poll(() => page.getByText("Regex worker failed to execute").count())
      .toBe(1);
    expect(await crashed()).toBe(0);

    await blockWorkers(false);
    await page.locator("#regex-pattern").fill("b");
    await expect
      .poll(() => page.getByText("1 match found.").count())
      .toBeGreaterThan(0);
    expect(pageErrors).toEqual([]);
  });

  it("does not count a slow worker start against the regex time limit", async () => {
    await open("/tools/text/regex");
    // Scripts requested from now on, the worker's included, load slowly.
    await page.route("**/*.js", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      await route.continue();
    });
    await page.locator("#regex-test-string").fill("abc");
    await page.locator("#regex-pattern").fill("a");
    await expect
      .poll(() => page.getByText("1 match found.").count(), {
        timeout: 10_000,
      })
      .toBeGreaterThan(0);
    expect(await page.getByText(/timed out/).count()).toBe(0);
  });
});
