import decodeQR from "qr/decode.js";
import { describe, expect, it } from "vitest";
import {
  generateQrPreview,
  type QrErrorCorrection,
  qrErrorCorrectionOptions,
  qrPresets,
} from "./qrcode";

/**
 * The dark modules of a QR SVG, read back from its path: a small filler
 * for the commands the encoder writes (M, m, L, l, H, h, V, v, Z), sampled
 * at each module's centre. This checks the file the tool hands out, not a
 * second encoding of the same text.
 */
function svgModules(svg: string): boolean[][] {
  const box = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  const d = /<path[^>]* d="([^"]+)"/.exec(svg);
  if (!box || !d) throw new Error("No viewBox or path in the SVG");
  const total = Number(box[1]);
  const polygons: [number, number][][] = [];
  let current: [number, number][] = [];
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  const tokens = d[1].match(/[MmLlHhVvZz]|-?\d*\.?\d+/g) ?? [];
  let command = "";
  for (let i = 0; i < tokens.length; ) {
    if (/[A-Za-z]/.test(tokens[i])) command = tokens[i++];
    const next = () => Number(tokens[i++]);
    switch (command) {
      case "M":
      case "m": {
        const nx = next();
        const ny = next();
        x = command === "M" ? nx : x + nx;
        y = command === "M" ? ny : y + ny;
        if (current.length) polygons.push(current);
        current = [[x, y]];
        startX = x;
        startY = y;
        command = command === "M" ? "L" : "l";
        break;
      }
      case "L":
      case "l": {
        const nx = next();
        const ny = next();
        x = command === "L" ? nx : x + nx;
        y = command === "L" ? ny : y + ny;
        current.push([x, y]);
        break;
      }
      case "H":
      case "h":
        x = command === "H" ? next() : x + next();
        current.push([x, y]);
        break;
      case "V":
      case "v":
        y = command === "V" ? next() : y + next();
        current.push([x, y]);
        break;
      case "Z":
      case "z":
        if (current.length) polygons.push(current);
        current = [];
        x = startX;
        y = startY;
        break;
      default:
        throw new Error(`Unexpected path command ${command}`);
    }
  }
  if (current.length) polygons.push(current);
  // Scanline fill through each row's centre, even-odd.
  return Array.from({ length: total }, (_, row) => {
    const py = row + 0.5;
    const crossings: number[] = [];
    for (const polygon of polygons) {
      for (let j = 0, k = polygon.length - 1; j < polygon.length; k = j++) {
        const [xj, yj] = polygon[j];
        const [xk, yk] = polygon[k];
        if (yj > py !== yk > py)
          crossings.push(((xk - xj) * (py - yj)) / (yk - yj) + xj);
      }
    }
    crossings.sort((a, b) => a - b);
    const line = new Array<boolean>(total).fill(false);
    for (let c = 0; c + 1 < crossings.length; c += 2) {
      for (let col = 0; col < total; col++) {
        const px = col + 0.5;
        if (px > crossings[c] && px < crossings[c + 1]) line[col] = true;
      }
    }
    return line;
  });
}

/** Rasterise modules to an RGBA image, four pixels per module. */
function toImage(modules: boolean[][]) {
  const scale = 4;
  const size = modules.length * scale;
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!modules[Math.floor(y / scale)][Math.floor(x / scale)]) continue;
      const at = (y * size + x) * 4;
      data[at] = data[at + 1] = data[at + 2] = 0;
    }
  }
  return { width: size, height: size, data };
}

const LEVELS: QrErrorCorrection[] = ["L", "M", "Q", "H"];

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
    const modules = svgModules(svg);
    for (let i = 0; i < expectedSize; i++) {
      for (const edge of [0, 1, 2, 3, expectedSize - 4, expectedSize - 1]) {
        expect(modules[edge][i]).toBe(false);
        expect(modules[i][edge]).toBe(false);
      }
    }
  });

  it("gives the SVG a square intrinsic size, ten pixels per module", async () => {
    // Without width and height, Firefox draws a viewBox-only SVG at 300 × 150.
    const { svg, size } = await generateQrPreview("hello");
    const px = (size + 8) * 10;
    expect(svg).toMatch(new RegExp(`width="${px}"`));
    expect(svg).toMatch(new RegExp(`height="${px}"`));
    expect(svg).toContain('shape-rendering="crispEdges"');
  });

  it("paints light modules white, not transparent", async () => {
    // Transparent light modules turn dark on a dark page or viewer, and the
    // code no longer scans.
    const { svg } = await generateQrPreview("hello");
    expect(svg).toMatch(
      /^<svg[^>]*><rect width="100%" height="100%" fill="white"\/><path /,
    );
  });

  it("is version 2 for an 18-byte value at level M, as the browser test expects", async () => {
    // tests/e2e/live-results.test.ts samples a 33 × 33 code for this text.
    const { size, svg } = await generateQrPreview("private-test-value");
    expect(size).toBe(25);
    expect(svg).toContain('viewBox="0 0 33 33"');
  });

  it.each(LEVELS)("scans back to the input at level %s", async (level) => {
    for (const input of [
      "https://example.com/path?q=1&r=two",
      "WIFI:T:WPA;S:Café net;P:pa55 wörd;;",
      "0123456789",
      "HELLO WORLD 42",
    ]) {
      const { svg } = await generateQrPreview(input, {
        errorCorrection: level,
      });
      expect(decodeQR(toImage(svgModules(svg)))).toBe(input);
    }
  });

  it.each(qrPresets.map((preset) => [preset.name, preset.template]))(
    "scans the %s preset back to its text",
    async (_name, template) => {
      const { svg } = await generateQrPreview(template);
      expect(decodeQR(toImage(svgModules(svg)))).toBe(template);
    },
  );

  it("holds the full 2,953 bytes at level L, and says when a level is too small", async () => {
    const max = "a".repeat(2953);
    const largest = await generateQrPreview(max, { errorCorrection: "L" });
    expect(largest.size).toBe(177);
    expect(largest.byteLength).toBe(2953);
    expect(decodeQR(toImage(svgModules(largest.svg)))).toBe(max);
    await expect(
      generateQrPreview(max, { errorCorrection: "H" }),
    ).rejects.toThrow(
      "Input is too large for a QR code at level H (2953 bytes). Choose a lower error correction level or shorten the text.",
    );
  });

  it("counts UTF-8 bytes, not characters", async () => {
    const euro = "€".repeat(984);
    const { byteLength } = await generateQrPreview(euro, {
      errorCorrection: "L",
    });
    expect(byteLength).toBe(2952);
    await expect(generateQrPreview("€".repeat(985))).rejects.toThrow(
      /too large/i,
    );
  });

  it("ships sane preset and option lists", () => {
    expect(qrErrorCorrectionOptions).toHaveLength(4);
    expect(qrPresets.some((preset) => preset.name === "Wi-Fi")).toBe(true);
  });
});
