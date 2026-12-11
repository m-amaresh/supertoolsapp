import { chromium } from "playwright-core";
import { expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { startProductionServer } from "./server";

it("combines search with category filters and restores the directory when cleared", async () => {
  const server = await startProductionServer();
  try {
    const browser = await chromium.launch({
      executablePath: resolveChromiumPath(),
    });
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
    const browser = await chromium.launch({
      executablePath: resolveChromiumPath(),
    });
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
