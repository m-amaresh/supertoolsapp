import { readFile } from "node:fs/promises";
import decodeQR from "qr/decode.js";
import { describe, expect, it } from "vitest";
import { useFilledState } from "./filled-state-setup";

describe("live conversions", () => {
  const s = useFilledState("desktop");
  it.each([
    ["data/json", "json", '{"id":9007199254740993}'],
    ["data/yaml", "yaml", '{"a":1}'],
    ["data/xml", "xml", "<a/>"],
    ["data/csv", "csv-json", "a,b\n1,2"],
    ["data/sql", "sql", "select id from users"],
    ["text/lines", "lines", "one\ntwo"],
  ])(
    "%s drops the previous output before the next conversion",
    async (route, id, input) => {
      const page = s.page();
      await page.goto(`${s.baseUrl()}/tools/${route}`, {
        waitUntil: "networkidle",
      });
      const field = page.locator(`#${id}-input`);
      const output = page.locator(`#${id}-output`);
      await field.fill(input);
      await expect.poll(() => output.inputValue()).not.toBe("");
      if (id === "json")
        expect(await output.inputValue()).toContain("9007199254740993");
      await field.fill("");
      expect(await output.inputValue()).toBe("");
      expect(await output.getAttribute("tabindex")).toBe("-1");
      expect(await page.getByText("Valid JSON", { exact: true }).count()).toBe(
        0,
      );
      expect(
        await page
          .locator('[data-slot="card"]')
          .getByRole("button", { name: /^(Copy|Swap|Use as input)$/ })
          .count(),
      ).toBe(0);
    },
  );

  it.each([
    [
      "data/json",
      "json",
      "Use as input",
      '{"n":1}',
      '{"n":2}',
      '"n": 2',
      '"n": 1',
    ],
    ["data/yaml", "yaml", "Use as input", '{"n":1}', '{"n":2}', "n: 2", "n: 1"],
    [
      "data/csv",
      "csv-json",
      "Swap",
      "a\nfirst",
      "a\nsecond",
      "second",
      "first",
    ],
    [
      "data/sql",
      "sql",
      "Use as input",
      "select one",
      "select two",
      "two",
      "one",
    ],
    [
      "data/xml",
      "xml",
      "Use as input",
      "<first/>",
      "<second/>",
      "second",
      "first",
    ],
    [
      "text/lines",
      "lines",
      "Use as input",
      "first",
      "second",
      "second",
      "first",
    ],
  ])(
    "%s never puts the previous output over a newer edit",
    async (route, id, action, first, second, fresh, stale) => {
      const page = s.page();
      await page.goto(`${s.baseUrl()}/tools/${route}`, {
        waitUntil: "networkidle",
      });
      const field = page.locator(`#${id}-input`);
      const output = page.locator(`#${id}-output`);
      const card = page.locator('[data-slot="card"]');
      await field.fill(first);
      await expect.poll(() => output.inputValue()).not.toBe("");
      const button = card.getByRole("button", { name: action, exact: true });
      const copy = card.getByRole("button", { name: "Copy to clipboard" });
      expect(await button.isEnabled()).toBe(true);

      // Straight after the edit the output still shows the first input's
      // result: neither replacing the input with it nor copying it is offered.
      await field.fill(second);
      expect(await button.isDisabled()).toBe(true);
      expect(await copy.isDisabled()).toBe(true);

      // The click lands once the new result is in, so it uses that one.
      await button.click();
      await expect.poll(() => field.inputValue()).toContain(fresh);
      expect(await field.inputValue()).not.toContain(stale);
    },
  );

  it.each([
    ["text/case", "case", "hello world", "goodbye moon"],
    ["encode/asn1", "asn1", "020101", "020102"],
  ])(
    "%s offers no Copy of the previous result while an edit is pending",
    async (route, id, first, second) => {
      const page = s.page();
      await page.goto(`${s.baseUrl()}/tools/${route}`, {
        waitUntil: "networkidle",
      });
      const field = page.locator(`#${id}-input`);
      const copies = page
        .locator('[data-slot="card"]')
        .getByRole("button", { name: "Copy to clipboard" });
      const enabled = () =>
        copies.evaluateAll(
          (buttons) =>
            buttons.filter((b) => !(b as HTMLButtonElement).disabled).length,
        );
      await field.fill(first);
      await expect.poll(enabled).toBeGreaterThan(0);

      // Straight after the edit every result on screen is the first input's.
      await field.fill(second);
      expect(await enabled()).toBe(0);

      // Copy comes back once the new result is in.
      await expect.poll(enabled).toBeGreaterThan(0);
    },
  );

  it("says the SQL formatter failed to load, without dialect advice, and recovers", async () => {
    const page = s.page();
    await page.goto(`${s.baseUrl()}/tools/data/sql`, {
      waitUntil: "networkidle",
    });
    // The formatter loads on first use: refuse it, as an offline tab would.
    const chunks = "**/_next/static/chunks/**";
    await page.route(chunks, (route) => route.abort());
    try {
      await page.locator("#sql-input").fill("SELECT 1");
      const alert = page.getByText(/could not be loaded/);
      await expect.poll(() => alert.count()).toBe(1);
      const text = await page
        .locator('[data-slot="card"]')
        .getByRole("alert")
        .first()
        .textContent();
      expect(text).toBe(
        "The SQL formatter could not be loaded. Check your connection and try again.",
      );
    } finally {
      await page.unroute(chunks);
    }
    await page.locator("#sql-input").fill("select 2");
    await expect
      .poll(() => page.locator("#sql-output").inputValue())
      .toMatch(/SELECT\s+2/);
    expect(await page.getByText(/could not be loaded/).count()).toBe(0);
  });

  it("keeps the previous output while typing, hides the stale verdict and clears on a setting change", async () => {
    const page = s.page();
    await page.goto(`${s.baseUrl()}/tools/data/json`, {
      waitUntil: "networkidle",
    });
    const field = page.locator("#json-input");
    const output = page.locator("#json-output");
    await field.fill('{"a":1}');
    await expect.poll(() => output.inputValue()).toContain('"a": 1');
    const formatted = await output.inputValue();
    const valid = page.getByText("Valid JSON", { exact: true });

    // A keystroke must not blank the output while the next result is
    // pending, but the verdict belongs to the old input and goes at once.
    await field.press("End");
    await page.keyboard.type(" ");
    expect(await output.inputValue()).toBe(formatted);
    expect(await valid.count()).toBe(0);
    await valid.waitFor();

    // A setting change never shows the old output under the new mode.
    await page.getByRole("radio", { name: "Minify" }).click();
    expect(await output.inputValue()).not.toBe(formatted);
    await expect.poll(() => output.inputValue()).toBe('{"a":1}');
  });

  it("changes YAML direction without overwriting the current input", async () => {
    const page = s.page();
    await page.goto(`${s.baseUrl()}/tools/data/yaml`, {
      waitUntil: "networkidle",
    });
    await page.fill("#yaml-input", '{"name":"Ada"}');
    await expect
      .poll(() => page.inputValue("#yaml-output"))
      .toContain("name: Ada");
    await page.getByRole("radio", { name: "YAML → JSON" }).click();
    expect(await page.inputValue("#yaml-input")).toBe('{"name":"Ada"}');
    await page.getByText("Valid YAML", { exact: true }).waitFor();
    await page.fill("#yaml-input", "[");
    expect(await page.getByText("Valid YAML", { exact: true }).count()).toBe(0);
    await page.getByText("Conversion failed", { exact: true }).waitFor();
  });

  it("preserves whitespace in Base58 and letter case in decoded hex", async () => {
    const page = s.page();
    await page.goto(`${s.baseUrl()}/tools/encode/base58`, {
      waitUntil: "networkidle",
    });
    await page.fill("#base58-input", " ");
    await expect.poll(() => page.inputValue("#base58-output")).toBe("Z");
    await page.goto(`${s.baseUrl()}/tools/encode/hex`, {
      waitUntil: "networkidle",
    });
    await page.getByRole("radio", { name: "Decode", exact: true }).click();
    await page.fill("#hex-input", "6142");
    expect(await page.inputValue("#hex-output")).toBe("aB");
    expect(
      await page.getByRole("checkbox", { name: "Uppercase" }).count(),
    ).toBe(0);
  });

  it("shows malformed hex in the checksum tool", async () => {
    const page = s.page();
    await page.goto(`${s.baseUrl()}/tools/encode/crc32`, {
      waitUntil: "networkidle",
    });
    await page.locator("#crc32-input-encoding").click();
    await page.getByRole("option", { name: "Hex", exact: true }).click();
    await page.fill("#crc32-input", "abc");
    await page.getByText(/Hex input length must be even/).waitFor();
    await page.fill("#crc32-input", "00");
    expect(await page.inputValue("#crc32-output")).toBe("D202EF8D");
  });

  it("discards a replaced regex search and counts Unicode zero-width matches", async () => {
    const page = s.page();
    await page.goto(`${s.baseUrl()}/tools/text/regex`, {
      waitUntil: "networkidle",
    });
    await page.getByRole("checkbox", { name: "Unicode (u)" }).click();
    await page.fill("#regex-test-string", "😀a");
    await page.fill("#regex-pattern", "a");
    await page.fill("#regex-pattern", "(?=.)");
    await page.getByText("2 matches found", { exact: true }).first().waitFor();
    expect(await page.getByText("idx 2", { exact: true }).count()).toBe(1);
    await page.fill("#regex-pattern", "");
    expect(await page.getByText("idx 2", { exact: true }).count()).toBe(0);
  });

  it("keeps a manual hostname edit when an earlier parse is pending", async () => {
    const page = s.page();
    await page.goto(`${s.baseUrl()}/tools/encode/url-parser`, {
      waitUntil: "networkidle",
    });
    await page.fill("#url-parser-input", "https://example.com/old");
    await page.fill("#url-hostname", "edited.example");
    // Wait beyond the input parser's 300 ms debounce.
    await page.waitForTimeout(450);
    expect(await page.inputValue("#url-hostname")).toBe("edited.example");
    expect(await page.inputValue("#url-parser-output")).toContain(
      "edited.example",
    );
  });

  it("requires a usable character in each selected password group", async () => {
    const page = s.page();
    await page.goto(`${s.baseUrl()}/tools/ids/password`, {
      waitUntil: "networkidle",
    });
    const generate = page.getByRole("button", { name: /^Generate\b/ }).first();
    await page.fill("#password-exclude-chars", "0123456789");
    await page.getByText(/You excluded every character/).waitFor();
    expect(await generate.isDisabled()).toBe(true);
    await page.fill("#password-exclude-chars", "012345678");
    expect(await generate.isEnabled()).toBe(true);
  });

  it("fits a local QR preview on a narrow phone and exports both formats", async () => {
    const page = s.page();
    const requests: string[] = [];
    page.on("request", (req) =>
      requests.push(`${req.url()} ${req.postData() ?? ""}`),
    );
    await page.setViewportSize({ width: 320, height: 720 });
    try {
      await page.goto(`${s.baseUrl()}/tools/ids/qrcode`, {
        waitUntil: "networkidle",
      });
      await page.fill("#qr-input", "private-test-value");
      const image = page.getByRole("img", { name: "Generated QR code" });
      await image.waitFor();
      const src = await image.getAttribute("src");
      expect(src).toMatch(/^blob:/);
      const bounds = await image.evaluate(async (el: HTMLImageElement) => {
        await el.decode();
        const rect = el.getBoundingClientRect();
        // Sample the top-left finder pattern at ten pixels per module.
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 330;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Missing 2D canvas");
        context.drawImage(el, 0, 0, 330, 330);
        const finder = [0, 6, 7].map(
          (x) => context.getImageData((4 + x) * 10 + 5, 45, 1, 1).data[0],
        );
        return {
          finder,
          width: rect.width,
          height: rect.height,
          right: rect.right,
        };
      });
      expect(bounds.finder).toEqual([0, 0, 255]);
      expect(bounds.width).toBeGreaterThan(150);
      expect(bounds.width).toBe(bounds.height);
      expect(bounds.right).toBeLessThan(320);
      for (const format of ["SVG", "PNG"]) {
        const [file] = await Promise.all([
          page.waitForEvent("download"),
          page.getByRole("button", { name: format, exact: true }).click(),
        ]);
        expect(file.suggestedFilename()).toBe(`qrcode.${format.toLowerCase()}`);
        const bytes = await readFile(await file.path());
        if (format === "SVG") {
          expect(bytes.toString()).toContain('viewBox="0 0 33 33"');
        } else {
          expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
          // The PNG itself scans back to the input: 33 modules at twelve
          // pixels each, light modules opaque white.
          const pixels = await page.evaluate(async (base64) => {
            const img = new Image();
            img.src = `data:image/png;base64,${base64}`;
            await img.decode();
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Missing 2D canvas");
            context.drawImage(img, 0, 0);
            const { data } = context.getImageData(
              0,
              0,
              canvas.width,
              canvas.height,
            );
            return { width: canvas.width, data: Array.from(data) };
          }, bytes.toString("base64"));
          expect(pixels.width).toBe(33 * 12);
          expect(pixels.data[3]).toBe(255);
          expect(
            decodeQR({
              width: pixels.width,
              height: pixels.width,
              data: Uint8Array.from(pixels.data),
            }),
          ).toBe("private-test-value");
        }
      }
      await page.getByRole("button", { name: "Clear", exact: true }).click();
      await image.waitFor({ state: "detached" });
      expect(
        requests.some((request) => request.includes("private-test-value")),
      ).toBe(false);
      expect(
        await page.evaluate(
          async (url) =>
            fetch(String(url)).then(
              () => true,
              () => false,
            ),
          src,
        ),
      ).toBe(false);
    } finally {
      await page.setViewportSize({ width: 1280, height: 1000 });
    }
  });
});
