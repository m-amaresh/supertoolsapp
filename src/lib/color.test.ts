import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  formatContrastRatio,
  generatePalette,
  hexToRgb,
  parseColor,
  relativeLuminance,
  rgbToHex,
  rgbToHsl,
  wcagResult,
} from "./color";

describe("color", () => {
  it("normalizes hex input", () => {
    expect(parseColor("#f60")).toMatchObject({
      hex: "#ff6600",
      rgb: { r: 255, g: 102, b: 0 },
      error: null,
    });
  });

  it("parses rgb input", () => {
    expect(parseColor("rgb(255, 102, 0)")).toMatchObject({
      hex: "#ff6600",
      rgb: { r: 255, g: 102, b: 0 },
      hsl: { h: 24, s: 100, l: 50 },
      error: null,
    });
  });

  it("parses hsl input", () => {
    expect(parseColor("hsl(24, 100%, 50%)")).toMatchObject({
      hex: "#ff6600",
      rgb: { r: 255, g: 102, b: 0 },
      hsl: { h: 24, s: 100, l: 50 },
      error: null,
    });
  });

  it("caps oklch chroma above 0.5 instead of rejecting it", () => {
    const result = parseColor("oklch(70% 0.6 30)");
    expect(result.error).toBeNull();
    expect(result.oklch).toEqual({ l: 0.7, c: 0.5, h: 30 });
  });

  it("parses oklch percentage input", () => {
    const result = parseColor("oklch(65% 0.2 30)");
    expect(result.error).toBeNull();
    expect(result.oklch).toEqual({ l: 0.65, c: 0.2, h: 30 });
    expect(result.hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("rejects invalid color input", () => {
    expect(parseColor("rgb(999, 0, 0)").error).toBe(
      "Unrecognized color format",
    );
    expect(parseColor("not-a-color").error).toBe("Unrecognized color format");
  });

  it("creates an evenly spaced palette for saturated colors", () => {
    expect(generatePalette("#ff0000", 4)).toEqual([
      "#ff0000",
      "#80ff00",
      "#00ffff",
      "#7f00ff",
    ]);
  });

  it("creates a lightness ramp for near-neutral colors", () => {
    const palette = generatePalette("#808080", 4);
    expect(palette).toEqual(["#333333", "#666666", "#999999", "#cccccc"]);
  });

  it("exposes stable primitive conversions", () => {
    expect(hexToRgb("#abcdef")).toEqual({ r: 171, g: 205, b: 239 });
    expect(rgbToHex(171, 205, 239)).toBe("#abcdef");
    expect(rgbToHsl(255, 102, 0)).toEqual({ h: 24, s: 100, l: 50 });
  });
});

describe("contrast", () => {
  const white = { r: 255, g: 255, b: 255 };
  const black = { r: 0, g: 0, b: 0 };

  it("computes relative luminance at the extremes", () => {
    expect(relativeLuminance(white)).toBeCloseTo(1, 10);
    expect(relativeLuminance(black)).toBe(0);
  });

  it("computes the WCAG ratio in either order", () => {
    expect(contrastRatio(black, white)).toBeCloseTo(21, 10);
    expect(contrastRatio(white, black)).toBeCloseTo(21, 10);
    expect(contrastRatio(white, white)).toBe(1);
  });

  it("matches known reference ratios", () => {
    // #767676 is the lightest grey that passes AA on white; #777777 fails.
    const pass = contrastRatio({ r: 0x76, g: 0x76, b: 0x76 }, white);
    const fail = contrastRatio({ r: 0x77, g: 0x77, b: 0x77 }, white);
    expect(pass).toBeCloseTo(4.54, 2);
    expect(fail).toBeCloseTo(4.48, 2);
    expect(wcagResult(pass).aa).toBe(true);
    expect(wcagResult(fail).aa).toBe(false);
    // Pure red on white is 3.998:1: it would round to 4.00, but shows 3.99.
    const red = contrastRatio({ r: 255, g: 0, b: 0 }, white);
    expect(red).toBeCloseTo(3.998, 3);
    expect(formatContrastRatio(red)).toBe("3.99:1");
  });

  it("applies every threshold inclusively", () => {
    expect(wcagResult(4.5)).toEqual({
      aa: true,
      aaLarge: true,
      aaa: false,
      aaaLarge: true,
      nonText: true,
    });
    expect(wcagResult(7)).toMatchObject({ aaa: true });
    expect(wcagResult(2.99)).toEqual({
      aa: false,
      aaLarge: false,
      aaa: false,
      aaaLarge: false,
      nonText: false,
    });
    expect(wcagResult(4.4999).aa).toBe(false);
  });

  it("truncates the displayed ratio so a fail never reads as a pass", () => {
    expect(formatContrastRatio(4.4999)).toBe("4.49:1");
    expect(formatContrastRatio(4.5)).toBe("4.50:1");
    expect(formatContrastRatio(21)).toBe("21.00:1");
    expect(formatContrastRatio(1)).toBe("1.00:1");
  });
});

it("rejects partially parsed channels and malformed alpha values", () => {
  expect(hexToRgb("0g0011")).toBeNull();
  for (const input of [
    "oklch(65.9.2% 0.2 30)",
    "rgba(1,2,3,.)",
    "hsla(20, 33%, 50%, 0..4)",
  ]) {
    expect(parseColor(input).error).toBeTruthy();
  }
  expect(parseColor("rgba(1,2,3,.75)").hex).toBe("#010203");
  expect(parseColor("hsl(24 100% 50% / 33%)").hex).toBe("#ff6600");
});

describe("parseColor: CSS forms copied from DevTools and design tools", () => {
  it.each([
    ["#ff000080", "#ff0000"],
    ["#f008", "#ff0000"],
    ["ff000080", "#ff0000"],
    ["rgb(100%, 0%, 0%)", "#ff0000"],
    ["rgb(100% 50% 0%)", "#ff8000"],
    ["rgb(255 127.6 0 / 50%)", "#ff8000"],
    ["hsl(120deg 50% 50%)", "#40bf40"],
    ["hsl(120.5, 50%, 50%)", "#40bf41"],
    ["hsl(0.3333turn 50% 50%)", "#40bf40"],
    ["hsl(-240 50% 50%)", "#40bf40"],
    ["hsla(120, 50%, 50%, 0.3)", "#40bf40"],
  ])("reads %s as %s (alpha is ignored)", (input, hex) => {
    const result = parseColor(input);
    expect(result.error).toBeNull();
    expect(result.hex).toBe(hex);
  });

  it.each([
    "rgb(101%, 0%, 0%)",
    "rgb(256 0 0)",
    "hsl(120 101% 50%)",
    "#ff00008",
    "hsl(120foo 50% 50%)",
  ])("still refuses %s", (input) => {
    expect(parseColor(input).error).toBe("Unrecognized color format");
  });
});
