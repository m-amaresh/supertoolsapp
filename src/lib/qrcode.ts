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

// Lazy-load the qrcode module so it's only fetched when this tool is opened.
let qrcodeModulePromise: Promise<typeof import("qrcode")> | null = null;

async function getQrcodeModule() {
  if (!qrcodeModulePromise) {
    qrcodeModulePromise = import("qrcode").catch((err) => {
      qrcodeModulePromise = null;
      throw err;
    });
  }
  return qrcodeModulePromise;
}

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

// Use the library's image renderer for both the preview and the SVG download.
// The SVG stays an image resource and is never inserted into the page as markup.
export async function generateQrPreview(
  input: string,
  options: QrRenderOptions = {},
): Promise<QrPreview> {
  const byteLength = validateInput(input);
  const qrcode = await getQrcodeModule();
  const errorCorrection = options.errorCorrection ?? "M";
  const settings = {
    errorCorrectionLevel: errorCorrection,
    margin: options.margin ?? 4,
  };
  const { modules } = qrcode.create(input, settings);
  // An explicit size, ten pixels per module: an SVG with only a viewBox has
  // no intrinsic size, so Firefox (and apps opening the download) would draw
  // it at 300 × 150 instead of square.
  const svg = await qrcode.toString(input, {
    ...settings,
    type: "svg",
    width: (modules.size + settings.margin * 2) * 10,
  });
  return { size: modules.size, svg, errorCorrection, byteLength };
}

export async function generateQrPngDataUrl(
  input: string,
  options: QrRenderOptions = {},
): Promise<string> {
  validateInput(input);
  const qrcode = await getQrcodeModule();
  return qrcode.toDataURL(input, {
    errorCorrectionLevel: options.errorCorrection ?? "M",
    margin: options.margin ?? 4,
    scale: options.scale ?? 12,
  });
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
