import { expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { startProductionServer } from "./server";

/**
 * What the privacy page says of every visit: no cookies, nothing stored but
 * the theme, and no request to anyone else while a tool is used.
 */
it("sets no cookies and talks to no other site", async () => {
  const server = await startProductionServer();
  try {
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage();
      const elsewhere: string[] = [];
      page.on("request", (request) => {
        const { protocol, origin } = new URL(request.url());
        if (protocol.startsWith("http") && origin !== server.baseUrl) {
          elsewhere.push(request.url());
        }
      });
      const response = await page.goto(server.baseUrl, {
        waitUntil: "networkidle",
      });
      const policy = response?.headers()["content-security-policy"] ?? "";
      expect(policy).toContain("connect-src 'self';");
      expect(policy).not.toMatch(/https?:/);

      await page.goto(`${server.baseUrl}/tools/data/json`, {
        waitUntil: "networkidle",
      });
      await page.locator("main textarea").first().fill('{"private":1}');
      await page.getByRole("button", { name: "Copy to clipboard" }).click();
      await page.waitForTimeout(500);

      expect(elsewhere).toEqual([]);
      expect(await page.context().cookies()).toEqual([]);
      const stored = await page.evaluate(() => Object.keys(localStorage));
      expect(stored.filter((key) => key !== "theme")).toEqual([]);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}, 60_000);
