export type QrErrorCorrection = "L" | "M" | "Q" | "H";

export interface QrRenderOptions {
  errorCorrection?: QrErrorCorrection;
  margin?: number;
  scale?: number;
}

export interface QrPreview {
  svg: string;
  size: number;
  errorCorrection: QrErrorCorrection;
  byteLength: number;
}

const MAX_INPUT_BYTES = 2953;

/** The four-module quiet zone the QR specification asks for. */
const DEFAULT_MARGIN = 4;

/** Ten pixels per module in the SVG's intrinsic size. */
const SVG_PIXELS_PER_MODULE = 10;

/** The library's names for the four error correction levels. */
const ECC_NAMES = {
  L: "low",
  M: "medium",
  Q: "quartile",
  H: "high",
} as const;

// Lazy-load the encoder, and the browser-only PNG renderer, so neither is
// fetched until the tool needs it. A failed load is retried next time.
function lazy<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    if (!pending) {
      pending = load().catch((err) => {
        pending = null;
        throw err;
      });
    }
    return pending;
  };
}

const loadEncoder = lazy(() => import("qr"));
const loadDom = lazy(() => import("qr/dom.js"));

function validateInput(input: string): number {
  if (!input) throw new Error("Input is required");
  // Reject huge pastes before allocating a second copy in UTF-8.
  if (input.length > MAX_INPUT_BYTES)
    throw new Error(
      "Input is too large for a single QR code (max 2,953 bytes).",
    );
  const byteLength = new TextEncoder().encode(input).byteLength;
  if (byteLength > MAX_INPUT_BYTES)
    throw new Error(
      `Input is too large for a single QR code (${byteLength} bytes, max 2,953).`,
    );
  return byteLength;
}

/**
 * The QR code as an SVG with a quiet zone of `margin` modules, sized ten
 * pixels per module. The library's SVG has only a viewBox, which has no
 * intrinsic size: Firefox (and apps opening the download) would draw it at
 * 300 × 150 instead of square.
 */
async function renderSvg(
  input: string,
  options: QrRenderOptions,
): Promise<QrPreview> {
  const byteLength = validateInput(input);
  const { encodeQR } = await loadEncoder();
  const errorCorrection = options.errorCorrection ?? "M";
  const margin = options.margin ?? DEFAULT_MARGIN;
  let svg: string;
  try {
    svg = encodeQR(input, "svg", {
      ecc: ECC_NAMES[errorCorrection],
      border: margin,
    });
  } catch (e) {
    // The library says only "Capacity overflow".
    if (e instanceof Error && /capacity/i.test(e.message)) {
      throw new Error(
        `Input is too large for a QR code at level ${errorCorrection} (${byteLength} bytes). Choose a lower error correction level or shorten the text.`,
      );
    }
    throw e;
  }
  const box = /^<svg viewBox="0 0 (\d+) \1"/.exec(svg);
  if (!box) throw new Error("The QR encoder returned an unexpected SVG.");
  const total = Number(box[1]);
  const pixels = total * SVG_PIXELS_PER_MODULE;
  // crispEdges keeps module edges sharp when the preview scales the image.
  // The library leaves light modules transparent; paint them white, or the
  // code is dark on dark (and unscannable) on a dark page or viewer.
  svg = svg
    .replace(
      "<svg ",
      `<svg width="${pixels}" height="${pixels}" shape-rendering="crispEdges" `,
    )
    .replace(
      /^(<svg[^>]*>)/,
      '$1<rect width="100%" height="100%" fill="white"/>',
    );
  return { svg, size: total - margin * 2, errorCorrection, byteLength };
}

// The SVG is an image resource for both the preview and the SVG download;
// it is never inserted into the page as markup.
export function generateQrPreview(
  input: string,
  options: QrRenderOptions = {},
): Promise<QrPreview> {
  return renderSvg(input, options);
}

/**
 * A PNG data URL of the same code, `scale` pixels per module. Drawn from
 * the SVG on a canvas, so it needs a browser.
 */
export async function generateQrPngDataUrl(
  input: string,
  options: QrRenderOptions = {},
): Promise<string> {
  const { svg, size } = await renderSvg(input, options);
  const margin = options.margin ?? DEFAULT_MARGIN;
  const pixels = (size + margin * 2) * (options.scale ?? 12);
  const { svgToPng } = await loadDom();
  return svgToPng(svg, pixels, pixels);
}

export const qrErrorCorrectionOptions: {
  value: QrErrorCorrection;
  label: string;
}[] = [
  { value: "L", label: "L · ~7% recovery" },
  { value: "M", label: "M · ~15% recovery (recommended)" },
  { value: "Q", label: "Q · ~25% recovery" },
  { value: "H", label: "H · ~30% recovery" },
];

export interface QrPreset {
  name: string;
  template: string;
  description: string;
}

export const qrPresets: QrPreset[] = [
  {
    name: "URL",
    template: "https://example.com",
    description: "Web link",
  },
  {
    name: "Wi-Fi",
    template: "WIFI:T:WPA;S:NetworkName;P:password;;",
    description: "Wi-Fi join string (most modern phones)",
  },
  {
    name: "Email",
    template: "mailto:hello@example.com?subject=Hi&body=Hello",
    description: "Pre-filled email compose",
  },
  {
    name: "SMS",
    template: "sms:+15551234567?body=Hello",
    description: "Pre-filled text message",
  },
  {
    name: "vCard",
    template:
      "BEGIN:VCARD\nVERSION:3.0\nFN:Jane Doe\nTEL:+15551234567\nEMAIL:jane@example.com\nEND:VCARD",
    description: "Contact card",
  },
];
