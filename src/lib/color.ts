export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface HSL {
  h: number;
  s: number;
  l: number;
}

interface OKLCH {
  l: number; // 0–1
  c: number; // 0–~0.4
  h: number; // 0–360
}

export interface ColorResult {
  hex: string;
  rgb: RGB;
  hsl: HSL;
  oklch: OKLCH;
  error: string | null;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): RGB | null {
  const cleaned = hex.replace(/^#/, "");
  if (!/^(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(cleaned)) return null;
  const full = cleaned.length === 3 ? cleaned.replace(/./g, "$&$&") : cleaned;
  const value = Number.parseInt(full, 16);
  return { r: value >> 16, g: (value >> 8) & 255, b: value & 255 };
}

// Convert RGB (0–255 per channel) to HSL (h: 0–360, s/l: 0–100).
export function rgbToHsl(r: number, g: number, b: number): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) {
      h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    } else if (max === gn) {
      h = ((bn - rn) / d + 2) / 6;
    } else {
      h = ((rn - gn) / d + 4) / 6;
    }
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

// Convert HSL (h: 0–360, s/l: 0–100) back to RGB (0–255 per channel).
function hslToRgb(h: number, s: number, l: number): RGB {
  const sn = s / 100;
  const ln = l / 100;
  const hn = h / 360;

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;

  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

// sRGB gamma transfer functions: linearize for math, delinearize for display.
function linearize(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function delinearize(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

// Convert sRGB to OKLCH via the OKLab intermediate.
// Pipeline: sRGB → linear RGB → XYZ → LMS (cube root) → OKLab → LCH polar.
function rgbToOklch(r: number, g: number, b: number): OKLCH {
  const lr = linearize(r / 255);
  const lg = linearize(g / 255);
  const lb = linearize(b / 255);

  const x = 0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = 0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb;

  const l_ = Math.cbrt(0.8189330101 * x + 0.3618667424 * y - 0.1288597137 * z);
  const m_ = Math.cbrt(0.0329845436 * x + 0.9293118715 * y + 0.0361456387 * z);
  const s_ = Math.cbrt(0.0482003018 * x + 0.2643662691 * y + 0.633851707 * z);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bk = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.sqrt(a * a + bk * bk);
  let H = (Math.atan2(bk, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return { l: L, c: C, h: H };
}

// Reverse of rgbToOklch: OKLCH polar → OKLab → LMS → XYZ → linear RGB → sRGB.
// Out-of-gamut values are clamped to 0–255.
function oklchToRgb(l: number, c: number, h: number): RGB {
  const hRad = (h * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const bk = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * bk;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * bk;
  const s_ = l - 0.0894841775 * a - 1.291485548 * bk;

  const lc = l_ ** 3;
  const mc = m_ ** 3;
  const sc = s_ ** 3;

  const lr = +4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc;
  const lg = -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc;
  const lb = -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc;

  return {
    r: Math.round(Math.max(0, Math.min(1, delinearize(lr))) * 255),
    g: Math.round(Math.max(0, Math.min(1, delinearize(lg))) * 255),
    b: Math.round(Math.max(0, Math.min(1, delinearize(lb))) * 255),
  };
}

function fromRgb({ r, g, b }: RGB): ColorResult {
  return {
    hex: rgbToHex(r, g, b),
    rgb: { r, g, b },
    hsl: rgbToHsl(r, g, b),
    oklch: rgbToOklch(r, g, b),
    error: null,
  };
}

// Accept a decimal only if the whole token is a number. The alpha channel
// is checked for syntax but ignored when computing opaque colour contrast.
const decimal = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const separator = `(?: *, *| )`;
const alpha = `(?: *[,/] *${decimal}%?)?`;
// Each channel is a number (0–255) or a percentage, decimals allowed.
const channel = `(${decimal})(%?)`;
const rgbPattern = new RegExp(
  String.raw`^rgba?\( *${channel}${separator}${channel}${separator}${channel}${alpha} *\)$`,
);
// Hue in degrees by default, or with a CSS angle unit; any angle, wrapped.
const hslPattern = new RegExp(
  String.raw`^hsla?\( *(-?${decimal})(deg|grad|rad|turn)?${separator}(${decimal})%?${separator}(${decimal})%?${alpha} *\)$`,
);
// #rgba and #rrggbbaa: the alpha digits are dropped, as rgba() alpha is.
const alphaHexPattern =
  /^#?([a-f0-9]{3})[a-f0-9]$|^#?([a-f0-9]{6})[a-f0-9]{2}$/i;

const DEGREES_PER: Record<string, number> = {
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
};
const oklchPattern = new RegExp(
  String.raw`^oklch\( *(${decimal})(%?)${separator}(${decimal})${separator}(${decimal})(?:deg)? *\)$`,
);

// Attempt to parse a color string in any supported format:
// hex (#rgb, #rrggbb), rgb(), hsl(), oklch(), or bare r,g,b.
// Returns all representations (hex, rgb, hsl, oklch) or an error.
export function parseColor(input: string): ColorResult {
  // Collapse whitespace once so malformed separators cannot trigger
  // backtracking across long runs of spaces in the channel patterns.
  const trimmed = input.trim().replace(/\s+/g, " ");
  const errorResult: ColorResult = {
    hex: "",
    rgb: { r: 0, g: 0, b: 0 },
    hsl: { h: 0, s: 0, l: 0 },
    oklch: { l: 0, c: 0, h: 0 },
    error: "Unrecognized color format",
  };

  if (!trimmed) {
    return { ...errorResult, error: null };
  }

  const alphaHex = trimmed.match(alphaHexPattern);
  const rgb = hexToRgb(alphaHex ? (alphaHex[1] ?? alphaHex[2]) : trimmed);
  if (rgb) return fromRgb(rgb);

  const rgbMatch = trimmed.match(rgbPattern);
  if (rgbMatch) {
    const channels = [1, 3, 5].map((i) => {
      const value = Number(rgbMatch[i]);
      if (rgbMatch[i + 1] === "%")
        return value <= 100 ? (value * 255) / 100 : null;
      return value <= 255 ? value : null;
    });
    if (channels.every((value) => value !== null)) {
      const [r, g, b] = channels.map((value) => Math.round(value as number));
      return fromRgb({ r, g, b });
    }
  }

  const bareMatch = trimmed.match(/^(\d{1,3}) *, *(\d{1,3}) *, *(\d{1,3})$/);
  if (bareMatch) {
    const [r, g, b] = bareMatch.slice(1).map(Number);
    if (r <= 255 && g <= 255 && b <= 255) return fromRgb({ r, g, b });
  }

  const hslMatch = trimmed.match(hslPattern);
  if (hslMatch) {
    const degrees = Number(hslMatch[1]) * DEGREES_PER[hslMatch[2] ?? "deg"];
    const h = ((degrees % 360) + 360) % 360;
    const s = Number(hslMatch[3]);
    const l = Number(hslMatch[4]);
    if (Number.isFinite(h) && s <= 100 && l <= 100) {
      return { ...fromRgb(hslToRgb(h, s, l)), hsl: { h, s, l } };
    }
  }

  const oklchMatch = trimmed.match(oklchPattern);
  if (oklchMatch) {
    let l = Number.parseFloat(oklchMatch[1]);
    const isPct = oklchMatch[2] === "%";
    // CSS leaves chroma unbounded; past ~0.4 nothing is displayable, so cap
    // at 0.5 rather than reject wide-gamut input. RGB is gamut-clamped below.
    const c = Math.min(Number.parseFloat(oklchMatch[3]), 0.5);
    const h = Number.parseFloat(oklchMatch[4]);
    if (isPct) l /= 100;
    if (l >= 0 && l <= 1 && c >= 0 && h >= 0 && h <= 360) {
      return { ...fromRgb(oklchToRgb(l, c, h)), oklch: { l, c, h } };
    }
  }

  return errorResult;
}

// Generate a palette of evenly spaced hues from a base color.
// For near-neutral colors (saturation < 5), uses a lightness ramp instead
// since hue rotation on grays produces visually identical swatches.
export function generatePalette(hex: string, count: number): string[] {
  const rgb = hexToRgb(hex);
  if (!rgb) return [];

  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);

  // Hue shifts are invisible for near-neutral colors; vary lightness instead.
  if (hsl.s < 5) {
    const colors: string[] = [];
    const step = 100 / (count + 1);
    for (let i = 1; i <= count; i++) {
      const l = Math.round(step * i);
      const newRgb = hslToRgb(hsl.h, hsl.s, l);
      colors.push(rgbToHex(newRgb.r, newRgb.g, newRgb.b));
    }
    return colors;
  }

  const colors: string[] = [];
  const step = 360 / count;

  for (let i = 0; i < count; i++) {
    const h = (hsl.h + Math.round(step * i)) % 360;
    const newRgb = hslToRgb(h, hsl.s, hsl.l);
    colors.push(rgbToHex(newRgb.r, newRgb.g, newRgb.b));
  }

  return colors;
}

// ── WCAG contrast ──

/**
 * WCAG relative luminance of an sRGB colour (0 for black, 1 for white). Uses
 * the sRGB threshold 0.04045, as WCAG 2.2's note on the formula allows; for
 * 8-bit channels it gives the same result as the older 0.03928.
 */
export function relativeLuminance({ r, g, b }: RGB): number {
  return (
    0.2126 * linearize(r / 255) +
    0.7152 * linearize(g / 255) +
    0.0722 * linearize(b / 255)
  );
}

/** WCAG contrast ratio, 1 (identical) to 21 (black on white). Order-free. */
export function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export interface WcagResult {
  /** 1.4.3, body text: 4.5:1 */
  aa: boolean;
  /** 1.4.3, large text (24px, or 18.66px bold): 3:1 */
  aaLarge: boolean;
  /** 1.4.6, body text: 7:1 */
  aaa: boolean;
  /** 1.4.6, large text: 4.5:1 */
  aaaLarge: boolean;
  /** 1.4.11, UI components and graphics: 3:1 */
  nonText: boolean;
}

/**
 * Pass/fail against the WCAG 2.2 thresholds. The ratio is compared unrounded:
 * WCAG gives no rounding, so 4.499:1 fails AA even though it displays close
 * to 4.5.
 */
export function wcagResult(ratio: number): WcagResult {
  return {
    aa: ratio >= 4.5,
    aaLarge: ratio >= 3,
    aaa: ratio >= 7,
    aaaLarge: ratio >= 4.5,
    nonText: ratio >= 3,
  };
}

/**
 * "4.49:1". Truncated, not rounded, so a failing ratio can never be shown as
 * the passing threshold (4.499 would round to 4.50).
 */
export function formatContrastRatio(ratio: number): string {
  const truncated = Math.floor(ratio * 100 + 1e-9) / 100;
  return `${truncated.toFixed(2)}:1`;
}
