import type { Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { type RunningServer, startProductionServer } from "./server";

describe("visible field labels", () => {
  let browser: Browser;
  let server: RunningServer;
  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });
  it.each([
    ["encode/base64", "base64-text-encoding"],
    ["encode/hash", "hash-input-text"],
    ["ids/password", "password-exclude-chars"],
    ["ids/qrcode", "qr-input"],
    ["data/baseconv", "baseconv-input"],
    ["data/color", "color-input"],
    ["data/color", "color-background"],
    ["time/timestamp", "timestamp-input"],
  ])(
    "%s names %s by its visible label",
    async (path, id) => {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      try {
        await page.goto(`${server.baseUrl}/tools/${path}`, {
          waitUntil: "networkidle",
        });
        const checkName = async () => {
          const label = page.locator(`label[for="${id}"]`);
          expect(await label.isVisible()).toBe(true);
          const role = path === "encode/base64" ? "combobox" : "textbox";
          const field = page.getByRole(role, {
            name: (await label.textContent()) ?? "",
            exact: true,
          });
          expect(await field.and(page.locator(`#${id}`)).count()).toBe(1);
        };
        await checkName();
        if (path === "encode/base64") {
          await page.getByRole("radio", { name: "Decode" }).click();
          await checkName();
        }
      } finally {
        await page.close();
      }
    },
    30_000,
  );
});
