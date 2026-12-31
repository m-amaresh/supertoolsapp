import { expect, it } from "vitest";
import { categoryComparison } from "../../src/lib/category-comparison";
import { toolCategories, toolsInCategory } from "../../src/lib/tools";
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
      await page.goto(server.baseUrl, { waitUntil: "networkidle" });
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
      await page.goto(server.baseUrl, { waitUntil: "networkidle" });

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
          ["/about", "/privacy", "/thanks"].includes(path),
        ),
      ).toEqual([]);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);

it("compares something on every hub without widening the page", async () => {
  const server = await startProductionServer();
  try {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      for (const category of toolCategories) {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto(`${server.baseUrl}/tools/category/${category.slug}`, {
          waitUntil: "networkidle",
        });
        const { heading, tables } = categoryComparison(category.name);
        await page
          .getByRole("heading", { level: 2, name: heading, exact: true })
          .waitFor();
        expect(await page.getByRole("table").count()).toBe(tables.length);
        for (const { caption, rows } of tables) {
          const table = page.getByRole("table", { name: caption, exact: true });
          expect(await table.getByRole("row").count()).toBe(rows.length + 1);
        }
        for (const width of [320, 375, 768, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          const sideways = await page.evaluate(
            () =>
              document.documentElement.scrollWidth >
              document.documentElement.clientWidth,
          );
          expect(
            sideways,
            `${category.slug} at ${width}px: the page scrolls sideways`,
          ).toBe(false);
        }
      }

      // Numbers come from the tools' own parameter sets.
      await page.goto(`${server.baseUrl}/tools/category/post-quantum`, {
        waitUntil: "networkidle",
      });
      const kem = page.getByRole("table", {
        name: "Key encapsulation sizes in bytes",
      });
      const signatures = page.getByRole("table", {
        name: "Signature sizes in bytes",
      });
      expect(
        await kem.getByRole("row", { name: /ML-KEM-768/ }).textContent(),
      ).toMatch(/FIPS 203.*3.*1,184.*2,400.*1,088.*32/);
      expect(
        await signatures.getByRole("row", { name: /ML-DSA-65/ }).textContent(),
      ).toMatch(/FIPS 204.*3.*1,952.*4,032.*3,309/);
      expect(await signatures.getByRole("row").count()).toBe(16);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);

it("draws the empty cell beside the last of an odd number of tools", async () => {
  const server = await startProductionServer();
  try {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      const emptyCell = () =>
        page.evaluate(() => {
          const last = document.querySelector(
            "main section ul > li:last-child",
          );
          if (!last) throw new Error("No tool list");
          const cell = getComputedStyle(last, "::after");
          return cell.content === "none"
            ? null
            : {
                edges: [cell.borderTopWidth, cell.borderLeftWidth],
                // The same lines as the cells around it.
                matches:
                  cell.borderTopColor ===
                    getComputedStyle(last).borderTopColor &&
                  cell.borderLeftColor ===
                    getComputedStyle(last).borderTopColor,
                // Both columns are the same width.
                fills:
                  Math.abs(
                    Number.parseFloat(cell.width) -
                      last.getBoundingClientRect().width,
                  ) <= 1,
              };
        });
      for (const { name, slug } of toolCategories) {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto(`${server.baseUrl}/tools/category/${slug}`, {
          waitUntil: "networkidle",
        });
        const odd = toolsInCategory(name).length % 2 === 1;
        expect(await emptyCell(), slug).toEqual(
          odd ? { edges: ["1px", "1px"], matches: true, fills: true } : null,
        );
        // One column on a phone: there is no empty cell to draw.
        await page.setViewportSize({ width: 375, height: 900 });
        expect(await emptyCell(), slug).toBeNull();
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);
