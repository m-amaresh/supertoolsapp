import { generateKeyPairSync, sign } from "node:crypto";
import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveChromiumPath } from "./chromium";
import { type RunningServer, startProductionServer } from "./server";

describe("JWT mixed-key sets", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    page = await browser.newPage();
  });

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  it.each([undefined, "shared"])(
    "verifies ES256 with kid %s in a mixed JWKS",
    async (kid) => {
      const ec = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
      const header = Buffer.from(
        JSON.stringify({ alg: "ES256", kid }),
      ).toString("base64url");
      const payload = Buffer.from('{"sub":"browser-regression"}').toString(
        "base64url",
      );
      const input = `${header}.${payload}`;
      const signature = sign("sha256", Buffer.from(input), {
        key: ec.privateKey,
        dsaEncoding: "ieee-p1363",
      }).toString("base64url");
      const jwks = {
        keys: [
          { ...rsa.publicKey.export({ format: "jwk" }), kid: "shared" },
          { ...ec.publicKey.export({ format: "jwk" }), kid: "shared" },
        ],
      };

      await page.goto(`${server.baseUrl}/tools/encode/jwt-verify`, {
        waitUntil: "networkidle",
      });
      await page.locator("#jwt-verify-token").fill(`${input}.${signature}`);
      await page.locator("#jwt-verify-key").fill(JSON.stringify(jwks));
      await page.getByRole("button", { name: /^Verify/ }).click();
      await expect
        .poll(() => page.locator('[data-slot="card"]').textContent())
        .toContain("Signature verified (ES256");
    },
  );
});
