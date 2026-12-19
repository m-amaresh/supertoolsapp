import { expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { startProductionServer } from "./server";

it("cron Builder shows all valid custom fields and ignores invalid parser edits", async () => {
  const server = await startProductionServer();
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.goto(`${server.baseUrl}/tools/time/cron`, {
      waitUntil: "networkidle",
    });
    const expression = page.locator("#cron-expression");
    const fields = page.locator('[id^="cron-builder-"]');
    const builder = page.getByRole("radio", { name: "Builder" });
    await expression.fill("17 13 8 3 3");
    await builder.click();
    expect(await fields.allTextContents()).toEqual([
      "17",
      "13",
      "8",
      "3",
      "Wednesday",
    ]);
    await page.getByRole("button", { name: "Apply to parser" }).click();
    expect(await expression.inputValue()).toBe("17 13 8 3 3");

    await expression.fill("17 13 8 3 2,4");
    await builder.click();
    expect(await fields.last().textContent()).toBe("2,4");
    await page.getByRole("radio", { name: "Parser" }).click();
    await expression.fill("99 13 8 3 3");
    await builder.click();
    expect(await fields.first().textContent()).toBe("17");
  } finally {
    await browser.close();
    await server.stop();
  }
}, 60_000);
