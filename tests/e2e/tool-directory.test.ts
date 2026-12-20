import { expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { startProductionServer } from "./server";

it("combines search with category filters and restores the directory when cleared", async () => {
  const server = await startProductionServer();
  try {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 375, height: 812 },
      });
      await page.route("**/*.googletagmanager.com/**", (route) =>
        route.abort(),
      );
      await page.goto(server.baseUrl);
      const banner = page.locator("#stcm-banner .stcm-reject-all");
      await banner
        .waitFor({ state: "visible", timeout: 3000 })
        .then(() => banner.click())
        .catch(() => {});
      const results = page.locator("#all-tools li");
      const total = await results.count();
      const search = page.getByRole("searchbox", { name: "Search tools" });
      await search.fill(" format   JSON ");
      await page
        .getByRole("combobox", { name: "Filter by category" })
        .selectOption("Data");
      const formatter = results.getByRole("link", { name: /JSON Formatter/ });
      expect(await formatter.isVisible()).toBe(true);
      await page
        .getByRole("combobox", { name: "Filter by category" })
        .selectOption("PDF");
      await expect.poll(() => results.count()).toBe(0);
      expect(
        await page
          .getByText("No tools match your search.", { exact: false })
          .isVisible(),
      ).toBe(true);
      await page.getByRole("button", { name: "Clear filters" }).click();
      expect(await results.count()).toBe(total);
      expect(
        await search.evaluate((element) => element === document.activeElement),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);

it("opens a lone result with Enter and restores the search on Back", async () => {
  const server = await startProductionServer();
  try {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      await page.route("**/*.googletagmanager.com/**", (route) =>
        route.abort(),
      );
      await page.goto(server.baseUrl);
      const banner = page.locator("#stcm-banner .stcm-reject-all");
      await banner
        .waitFor({ state: "visible", timeout: 3000 })
        .then(() => banner.click())
        .catch(() => {});

      const search = page.getByRole("searchbox", { name: "Search tools" });
      await search.fill("sha256");
      await expect.poll(() => page.locator("#all-tools li").count()).toBe(1);
      await search.press("Enter");
      await page.waitForURL("**/tools/encode/hash");

      await page.goBack();
      await expect.poll(() => search.inputValue()).toBe("sha256");
      expect(await page.locator("#all-tools li").count()).toBe(1);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);

it("follows same-page URL changes and drops an unknown category", async () => {
  const server = await startProductionServer();
  try {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 900 },
      });
      await page.goto(`${server.baseUrl}/?q=json&category=Data`);
      const search = page.getByRole("searchbox", { name: "Search tools" });
      const select = page.getByRole("combobox", { name: "Filter by category" });
      await expect.poll(() => search.inputValue()).toBe("json");
      expect(await select.inputValue()).toBe("Data");

      // The logo links to a bare "/": the filters must follow the URL.
      await page.getByRole("link", { name: "SuperTools" }).first().click();
      await expect.poll(() => search.inputValue()).toBe("");
      expect(await select.inputValue()).toBe("");
      expect(new URL(page.url()).search).toBe("");

      await page.goto(`${server.baseUrl}/?category=Bogus`);
      await expect
        .poll(() => page.locator("#all-tools li").count())
        .toBeGreaterThan(0);
      expect(await select.inputValue()).toBe("");
      await expect.poll(() => new URL(page.url()).search).toBe("");
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);

it("does not prefetch the footer's project pages", async () => {
  const server = await startProductionServer();
  try {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 900 },
      });
      await page.route("**/*.googletagmanager.com/**", (route) =>
        route.abort(),
      );
      const requested: string[] = [];
      page.on("request", (request) => {
        requested.push(new URL(request.url()).pathname);
      });
      await page.goto(server.baseUrl, { waitUntil: "networkidle" });
      // Prefetching starts when a link scrolls into view.
      await page
        .getByRole("navigation", { name: "About this site" })
        .scrollIntoViewIfNeeded();
      await page.waitForTimeout(1500);
      expect(
        requested.filter((path) =>
          ["/about", "/privacy", "/cookies"].includes(path),
        ),
      ).toEqual([]);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);

it("compares post-quantum sizes on the hub without widening the page", async () => {
  const server = await startProductionServer();
  try {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      await page.route("**/*.googletagmanager.com/**", (route) =>
        route.abort(),
      );
      await page.goto(`${server.baseUrl}/tools/category/post-quantum`, {
        waitUntil: "networkidle",
      });
      const kem = page.getByRole("table", {
        name: "Key encapsulation sizes in bytes",
      });
      const signatures = page.getByRole("table", {
        name: "Signature sizes in bytes",
      });
      // Numbers come from the tools' own parameter sets.
      expect(
        await kem.getByRole("row", { name: /ML-KEM-768/ }).textContent(),
      ).toMatch(/FIPS 203.*3.*1,184.*2,400.*1,088.*32/);
      expect(
        await signatures.getByRole("row", { name: /ML-DSA-65/ }).textContent(),
      ).toMatch(/FIPS 204.*3.*1,952.*4,032.*3,309/);
      expect(await signatures.getByRole("row").count()).toBe(16);
      for (const width of [320, 375, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const sideways = await page.evaluate(
          () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
        );
        expect(sideways, `${width}px: the page scrolls sideways`).toBe(false);
      }
      // Other hubs don't show it.
      await page.goto(`${server.baseUrl}/tools/category/crypto`, {
        waitUntil: "networkidle",
      });
      expect(await page.getByRole("table").count()).toBe(0);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
});
