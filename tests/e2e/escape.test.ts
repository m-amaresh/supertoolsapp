import { expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { startProductionServer } from "./server";

it("escape keeps a labelled read-only output in the tab order only when populated", async () => {
  const server = await startProductionServer();
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.goto(`${server.baseUrl}/tools/encode/escape`, {
      waitUntil: "networkidle",
    });
    const label = page.locator('label[for="escape-output"]');
    const output = page.getByRole("textbox", {
      name: (await label.textContent()) ?? "",
    });
    const hint = page.getByText(/output appears here as you type/);
    for (const input of ["", "hello", ""]) {
      await page.locator("#escape-input").fill(input);
      expect(await output.count()).toBe(1);
      expect(
        await output.evaluate((field: HTMLTextAreaElement) => [
          field.readOnly,
          field.tabIndex,
          field.value,
        ]),
      ).toEqual([true, input ? 0 : -1, input]);
      expect(await hint.isVisible()).toBe(!input);
    }
  } finally {
    await browser.close();
    await server.stop();
  }
}, 60_000);
