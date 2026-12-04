import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The XML tool must never leave an earlier result on screen when a later
 * input fails. A 4,000-deep entity chain once overflowed the call stack: the
 * exception escaped the debounced callback, and the page kept showing the
 * previous output and its "Well-formed" status. Unit tests covered the
 * parser; only a browser shows what the page does with a failure.
 */
describe("xml tool validation", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    page = await (
      await browser.newContext({ viewport: { width: 1280, height: 900 } })
    ).newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  async function showValidResult() {
    await page.goto(`${server.baseUrl}/tools/data/xml`, {
      waitUntil: "networkidle",
    });
    await page.locator("#xml-input").fill("<a><b/></a>");
    await expect
      .poll(() => page.locator("#xml-output").inputValue())
      .toContain("<b/>");
  }

  const status = async () =>
    (await page.locator('[data-slot="card"]').first().textContent()) ?? "";

  it.each([
    '<!DOCTYPE a [<!ENTITY s "preserve">]><a xml:space="&s;">\n  <b/>\n</a>',
    '<!DOCTYPE a [<!ATTLIST a xml:space (default|preserve) "preserve">]><a>\n  <b/>\n</a>',
    '<!DOCTYPE a [<!ATTLIST a xmlns:p CDATA "urn:p">]><a><p:b/></a>',
  ])("preserves effective attributes without rewriting %s", async (input) => {
    await showValidResult();
    await page.locator("#xml-input").fill(input);
    await expect.poll(status).toMatch(/Well-formed XML/);
    await page
      .locator("button")
      .filter({ hasText: /^Minify$/ })
      .click();
    await expect
      .poll(() => page.locator("#xml-output").inputValue())
      .toBe(input);
    expect(pageErrors).toEqual([]);
  });

  it.each([
    [
      '<!DOCTYPE a [<!ENTITY u "urn:x">]><a xmlns:p="&u;" xmlns:q="urn:x" p:id="1" q:id="2"/>',
      /Duplicate attribute/,
    ],
    [
      '<!DOCTYPE a SYSTEM "x" [<!ENTITY e "&f;"><!ATTLIST a v CDATA "&e;"><!ENTITY f SYSTEM "y">]><a v="&e;"/>',
      /External entity &f;/,
    ],
  ])("clears a previous result for %s", async (input, message) => {
    await showValidResult();
    await page.locator("#xml-input").fill(input);
    await expect.poll(status).toMatch(message);
    expect(await page.locator("#xml-output").inputValue()).toBe("");
    expect(await status()).not.toMatch(/Well-formed XML/);
    expect(pageErrors).toEqual([]);
  });

  it("replaces a result with an error for a too-deep entity chain", async () => {
    await showValidResult();
    const decls = Array.from({ length: 4_000 }, (_, i) =>
      i === 0 ? '<!ENTITY e0 "x">' : `<!ENTITY e${i} "&e${i - 1};">`,
    ).join("");
    await page
      .locator("#xml-input")
      .fill(`<!DOCTYPE a [${decls}]><a>&e3999;</a>`);

    await expect.poll(status).toMatch(/nested more than 256 levels/);
    expect(await page.locator("#xml-output").inputValue()).toBe("");
    expect(await status()).not.toMatch(/Well-formed XML/);
    expect(pageErrors).toEqual([]);
  });

  it("explains formatted output that would be too large", async () => {
    await showValidResult();
    const depth = 10_000;
    await page
      .locator("#xml-input")
      .fill(`${"<a>".repeat(depth)}${"</a>".repeat(depth)}`);

    await expect.poll(status).toMatch(/no output was produced/);
    expect(await page.locator("#xml-output").inputValue()).toBe("");
    expect(pageErrors).toEqual([]);
  });
});
