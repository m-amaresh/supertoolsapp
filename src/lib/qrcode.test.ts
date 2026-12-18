import { describe, expect, it } from "vitest";
import {
  generateQrPreview,
  qrErrorCorrectionOptions,
  qrPresets,
} from "./qrcode";

describe("qrcode", () => {
  it("generates a square SVG preview for a URL", async () => {
    const matrix = await generateQrPreview("https://example.com");
    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect(matrix.errorCorrection).toBe("M");
    expect(matrix.svg).not.toContain("example.com");
    expect(matrix.svg).toContain("<path");
  });

  it("respects the error correction level", async () => {
    const low = await generateQrPreview("hello", { errorCorrection: "L" });
    const high = await generateQrPreview("hello", { errorCorrection: "H" });
    expect(low.errorCorrection).toBe("L");
    expect(high.errorCorrection).toBe("H");
    expect(high.size).toBeGreaterThanOrEqual(low.size);
  });

  it("rejects empty input", async () => {
    await expect(generateQrPreview("")).rejects.toThrow(/required/i);
  });

  it("rejects oversized input", async () => {
    const huge = "a".repeat(3000);
    await expect(generateQrPreview(huge)).rejects.toThrow(/too large/i);
  });

  it("includes a four-module quiet zone around the entire image", async () => {
    const matrix = await generateQrPreview("hello");
    const { svg } = matrix;
    expect(svg).toContain("<svg");
    expect(svg).toContain("</svg>");
    const expectedSize = matrix.size + 8;
    expect(svg).toContain(`viewBox="0 0 ${expectedSize} ${expectedSize}"`);
  });

  it("gives the SVG a square intrinsic size, ten pixels per module", async () => {
    // Without width and height, Firefox draws a viewBox-only SVG at 300 × 150.
    const { svg, size } = await generateQrPreview("hello");
    const px = (size + 8) * 10;
    expect(svg).toMatch(new RegExp(`width="${px}"`));
    expect(svg).toMatch(new RegExp(`height="${px}"`));
  });

  it("ships sane preset and option lists", () => {
    expect(qrErrorCorrectionOptions).toHaveLength(4);
    expect(qrPresets.some((preset) => preset.name === "Wi-Fi")).toBe(true);
  });
});
