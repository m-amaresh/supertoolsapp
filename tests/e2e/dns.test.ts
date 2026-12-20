import type { Browser, BrowserContext, Page, Route } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

/**
 * DNS Lookup asks a public resolver over DNS-over-HTTPS from a worker under
 * /dns/, the only place the site's CSP lets a request leave. These tests
 * answer for every resolver with a mock that decodes the real DNS
 * question the page sent, so nothing reaches the internet.
 */

const RESOLVER_HOSTS = [
  "https://cloudflare-dns.com/**",
  "https://dns.google/**",
];

const LONG_TXT = `v=spf1 ${"include:_spf.example.net ".repeat(9)}-all`.slice(
  0,
  250,
);

/** The mock zone: type code → [record data as wire bytes]. */
function zone(name: string): Map<number, Buffer[]> {
  const records = new Map<number, Buffer[]>();
  if (name !== "example.com") return records;
  const txt = (text: string) =>
    Buffer.concat([Buffer.from([text.length]), Buffer.from(text)]);
  records.set(1, [Buffer.from([192, 0, 2, 1])]);
  records.set(28, [Buffer.from("20010db8000000000000000000000001", "hex")]);
  // MX: preference 10, then a pointer to the question name (c00c),
  // prefixed with "mail".
  records.set(15, [Buffer.from("000a046d61696cc00c", "hex")]);
  records.set(16, [txt(LONG_TXT)]);
  return records;
}

interface Asked {
  host: string;
  name: string;
  type: number;
}

/** Answers a DNS-over-HTTPS GET the way a resolver would. */
function answer(route: Route, asked: Asked[], { ad = true } = {}) {
  const url = new URL(route.request().url());
  const query = Buffer.from(url.searchParams.get("dns") ?? "", "base64url");
  // Question name: labels from byte 12, then type.
  const labels: string[] = [];
  let at = 12;
  while (query[at] !== 0) {
    labels.push(query.subarray(at + 1, at + 1 + query[at]).toString());
    at += 1 + query[at];
  }
  const question = query.subarray(12, at + 5);
  const name = labels.join(".");
  const type = query.readUInt16BE(at + 1);
  asked.push({ host: url.host, name, type });
  const exists = name === "example.com";
  const data = zone(name).get(type) ?? [];
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x8180 | (ad ? 0x20 : 0) | (exists ? 0 : 3), 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(data.length, 6);
  const records = data.map((rdata) => {
    const rr = Buffer.alloc(12);
    rr.writeUInt16BE(0xc00c, 0);
    rr.writeUInt16BE(type, 2);
    rr.writeUInt16BE(1, 4);
    rr.writeUInt32BE(300, 6);
    rr.writeUInt16BE(rdata.length, 10);
    return Buffer.concat([rr, rdata]);
  });
  return route.fulfill({
    status: 200,
    headers: {
      "content-type": "application/dns-message",
      "access-control-allow-origin": "*",
    },
    body: Buffer.concat([header, question, ...records]),
  });
}

describe("dns lookup", () => {
  let server: RunningServer;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let asked: Asked[];
  let resolverDown: boolean;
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
    asked = [];
    resolverDown = false;
    pageErrors.length = 0;
    context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    for (const host of RESOLVER_HOSTS) {
      await context.route(host, (route) =>
        resolverDown ? route.abort() : answer(route, asked),
      );
    }
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await page.goto(`${server.baseUrl}/tools/network/dns`, {
      waitUntil: "networkidle",
    });
  });

  const domain = () => page.locator("#dns-domain");
  const lookUp = () =>
    page.getByRole("button", { name: /^Look(ing)? up/ }).click();
  const section = (type: string) =>
    page.locator("section").filter({
      has: page.getByText(`${type} records`, { exact: true }),
    });

  it("looks up every common type, sends nothing while typing, and focuses the result", async () => {
    await domain().fill("https://Example.com/some/path");
    expect(asked).toEqual([]);
    await lookUp();
    await expect
      .poll(() => page.getByText("DNS Records for example.com").count())
      .toBe(1);
    expect(new Set(asked.map((a) => a.name))).toEqual(new Set(["example.com"]));
    expect(asked.map((a) => a.type).sort((a, b) => a - b)).toEqual([
      1, 2, 5, 6, 15, 16, 28, 257,
    ]);
    expect(await section("A").textContent()).toContain("192.0.2.1");
    expect(await section("AAAA").textContent()).toContain("2001:db8::1");
    // MX shows its priority as a badge beside the host.
    const mx = section("MX").getByRole("listitem");
    expect(await mx.getByText("10", { exact: true }).count()).toBe(1);
    expect(await mx.textContent()).toContain("mail.example.com.");
    expect(await section("TXT").getByText("SPF", { exact: true }).count()).toBe(
      1,
    );
    // TTLs read in words; the exact seconds stay in Copy.
    expect(await section("A").getByText("5 min").count()).toBe(1);
    expect(await section("TXT").textContent()).toContain(LONG_TXT);
    // Types with no records share one line rather than a box each.
    expect(await section("NS").count()).toBe(0);
    expect(
      await page
        .getByText("No records of type CNAME, NS, SOA, CAA.", { exact: true })
        .count(),
    ).toBe(1);
    expect(
      await page
        .getByText("DNSSEC validated by resolver", { exact: false })
        .count(),
    ).toBe(1);
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.textContent ?? ""),
      )
      .toContain("DNS Records for example.com");
    await expect
      .poll(() => page.locator('[aria-live="polite"]').allTextContents())
      .toContainEqual(
        expect.stringContaining("Found 4 records for example.com."),
      );
    expect(pageErrors).toEqual([]);
  });

  it("asks only the resolver chosen, for only the type chosen", async () => {
    await page.click("#dns-resolver");
    await page.getByRole("option", { name: "Google (8.8.8.8)" }).click();
    await page.click("#dns-type");
    await page.getByRole("option", { name: "MX", exact: true }).click();
    await domain().fill("example.com");
    await lookUp();
    await expect.poll(() => section("MX").count()).toBe(1);
    expect(asked).toEqual([
      { host: "dns.google", name: "example.com", type: 15 },
    ]);
    expect(await page.getByText("via Google (8.8.8.8)").count()).toBe(1);
  });

  it("says a name does not exist", async () => {
    await domain().fill("no-such-name.example");
    await lookUp();
    await expect
      .poll(() =>
        page
          .getByText("no-such-name.example does not exist (NXDOMAIN).")
          .count(),
      )
      .toBeGreaterThan(0);
  });

  it("names the resolver when it cannot be reached", async () => {
    resolverDown = true;
    await page.click("#dns-type");
    await page.getByRole("option", { name: "A", exact: true }).click();
    await domain().fill("example.com");
    await lookUp();
    await expect
      .poll(() =>
        page
          .getByText(
            "Cloudflare (1.1.1.1) could not be reached. Check your connection or try another resolver.",
          )
          .count(),
      )
      .toBe(1);
    expect(pageErrors).toEqual([]);
  });

  it("refuses an IP address or an invalid name without sending anything", async () => {
    await domain().fill("192.0.2.1");
    await lookUp();
    await expect
      .poll(() => page.getByText(/That is an IP address/).count())
      .toBe(1);
    await domain().fill("bad..name");
    await lookUp();
    await expect
      .poll(() => page.getByText(/empty parts|not a valid/).count())
      .toBeGreaterThan(0);
    expect(asked).toEqual([]);
  });

  it("marks the records outdated once the domain changes", async () => {
    await domain().fill("example.com");
    await lookUp();
    await expect.poll(() => section("A").count()).toBe(1);
    await domain().fill("example.org");
    expect(await page.getByText(/changed after this lookup/).count()).toBe(1);
  });

  it("fits a phone with a long TXT record", async () => {
    await page.setViewportSize({ width: 320, height: 800 });
    await domain().fill("example.com");
    await lookUp();
    await expect.poll(() => section("TXT").count()).toBe(1);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      ),
    ).toBe(false);
  });

  it("lets only the /dns/ worker reach the resolvers", async () => {
    const csp = async (path: string) =>
      (await fetch(`${server.baseUrl}${path}`)).headers.get(
        "content-security-policy",
      ) ?? "";
    const connect = (policy: string) =>
      policy.match(/connect-src([^;]*)/)?.[1] ?? "";
    for (const path of ["/tools/network/dns", "/", "/pdf/qpdf-worker.js"]) {
      expect(connect(await csp(path))).not.toMatch(
        /cloudflare-dns|dns\.google/,
      );
    }
    expect(connect(await csp("/dns/doh-worker.js"))).toMatch(
      /https:\/\/cloudflare-dns\.com https:\/\/dns\.google(;|\s|$)/,
    );
    // The page itself cannot fetch a resolver: the CSP blocks it.
    const fromPage = await page.evaluate(() =>
      fetch("https://cloudflare-dns.com/dns-query?dns=AAAB").then(
        () => "fetched",
        () => "blocked",
      ),
    );
    expect(fromPage).toBe("blocked");
    expect(asked).toEqual([]);
  });
});
