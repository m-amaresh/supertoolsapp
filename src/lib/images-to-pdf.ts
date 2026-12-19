/**
 * Build a PDF from images, without a PDF library.
 *
 * The format needed is small: a catalog, a page tree, and per page a page
 * object, a one-line content stream and an image XObject. Writing it here
 * keeps the bundle free of pdf-lib and keeps every byte testable — the e2e
 * suite hands the output to the real qpdf, which checks it strictly.
 *
 * Images reach the writer in one of two encodings:
 *
 * - **JPEG, embedded as-is** (`DCTDecode`). No decoding and no quality loss;
 *   the PDF is barely larger than the photos. Only for plain baseline or
 *   progressive JPEGs in grey or RGB whose EXIF orientation is upright —
 *   a PDF reader ignores EXIF, so a phone photo taken sideways would come out
 *   sideways.
 *   Rotated and CMYK JPEGs are decoded and re-encoded as upright RGB JPEGs.
 * - **Raw pixels, deflated** (`FlateDecode`) for PNG, WebP, GIF and BMP. The
 *   browser applies orientation, then the RGB samples are flattened onto
 *   white and compressed losslessly.
 */

export type PageSize = "fit" | "a4" | "letter";

/** Points (1/72 inch) for the fixed sizes, portrait. */
const PAGE_SIZES: Record<Exclude<PageSize, "fit">, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

/** Margin on fixed-size pages, in points: half an inch. */
export const PAGE_MARGIN = 36;

/**
 * Pixels to points for "fit" pages. 96 px to the inch is what browsers and
 * most screenshot tools assume, so a 1920-px-wide screenshot becomes a page
 * 20 inches wide rather than 26.
 */
const POINTS_PER_PIXEL = 72 / 96;

/** PDF readers refuse pages over 200 inches on a side (ISO 32000 C.2). */
export const MAX_PAGE_POINTS = 14_400;

export const MAX_IMAGES = 200;

/**
 * Largest image, in pixels, the browser is asked to decode. A decoded bitmap
 * is four bytes a pixel before anything is scaled, so this caps that
 * allocation at 200 MB. Larger images are refused, not silently shrunk.
 */
export const MAX_IMAGE_PIXELS = 50_000_000;

/**
 * Most image data one PDF will hold while being assembled. The writer needs
 * the images and the finished file in memory at once.
 */
export const MAX_PREPARED_BYTES = 256 * 1024 * 1024;

export const ACCEPTED_IMAGE_TYPES =
  "image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.bmp";

// ─── JPEG inspection ─────────────────────────────────────────────────────────

export interface JpegInfo {
  width: number;
  height: number;
  /** 1 grey, 3 YCbCr/RGB, 4 CMYK/YCCK. */
  components: number;
  /** EXIF orientation 1–8; 1 (or absent) means upright. */
  orientation: number;
  /** Every scan has entropy-coded data, and an end-of-image marker follows. */
  complete: boolean;
  /**
   * At least one scan carries entropy-coded data. False for a file cut off
   * after its scan header, which Chromium nonetheless "decodes" as a flat
   * grey image — so such a file must be refused, not handed to the browser.
   */
  hasScanData: boolean;
}

/** Start-of-frame markers that carry the image size. Not DHT, JPG or DAC. */
const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

/**
 * Read the size, channel count and EXIF orientation from a JPEG's headers,
 * and whether the file is complete.
 *
 * Every segment up to the first scan is read, not just up to the frame
 * header: an EXIF block may legally follow SOF, and stopping early missed its
 * orientation. Completeness means a scan exists and an end-of-image marker
 * follows it — a JPEG cut off after its headers is otherwise indistinguishable
 * here from a good one, and embedding it as-is yields an undecodable page.
 *
 * Returns null for anything that is not a well-formed JPEG up to its first
 * scan; the caller then decodes it the slow way, which still works.
 */
export function readJpegInfo(bytes: Uint8Array): JpegInfo | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  let orientation = 1;
  let frame: { width: number; height: number; components: number } | null =
    null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    // Stray padding between segments is outside the spec but common, and
    // every decoder skips it; so does this.
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    // Fill bytes and standalone markers carry no length.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xd9) return null; // end of image before any scan
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) return null;
    const segment = offset + 4;

    if (marker === 0xe1) {
      orientation =
        readExifOrientation(bytes, segment, length - 2) ?? orientation;
    } else if (SOF_MARKERS.has(marker) && frame === null) {
      if (length < 8) return null;
      const height = (bytes[segment + 1] << 8) | bytes[segment + 2];
      const width = (bytes[segment + 3] << 8) | bytes[segment + 4];
      const components = bytes[segment + 5];
      if (width === 0 || height === 0) return null;
      frame = { width, height, components };
    } else if (marker === 0xda) {
      if (frame === null) return null; // scan before any frame header
      return {
        ...frame,
        orientation,
        ...walkScans(bytes, offset + 2 + length),
      };
    }
    offset += 2 + length;
  }
  return null;
}

/**
 * Follow scan boundaries through EOI, skipping the payloads of segments
 * between scans (tables, comments) so an FF D9 inside one is not taken for
 * the end. `hasScanData` records whether any scan carried data, `complete`
 * whether every scan did and an end-of-image marker closed the file.
 */
function walkScans(
  bytes: Uint8Array,
  offset: number,
): { complete: boolean; hasScanData: boolean } {
  let hasScanData = false;
  let scanHasData = false;
  let inScan = true;
  let everyScanHasData = true;
  const incomplete = () => ({ complete: false, hasScanData });

  while (offset < bytes.length) {
    if (bytes[offset++] !== 0xff) {
      // Entropy-coded data inside a scan; stray padding between segments.
      if (inScan) {
        scanHasData = true;
        hasScanData = true;
      }
      continue;
    }
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (inScan && marker === 0x00) {
      scanHasData = true;
      hasScanData = true;
      continue;
    }
    if (inScan && marker >= 0xd0 && marker <= 0xd7) continue;
    if (inScan && !scanHasData) everyScanHasData = false;
    if (marker === 0xd9) return { complete: everyScanHasData, hasScanData };
    if (marker === undefined || marker === 0x00 || marker === 0xd8) {
      return incomplete();
    }
    if (marker === 0x01) continue;
    if (offset + 2 > bytes.length) return incomplete();
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return incomplete();
    offset += length;
    if (marker !== 0xdc) {
      // Define Number of Lines can interrupt a scan and then resume it.
      inScan = marker === 0xda;
      scanHasData = false;
    }
  }
  return incomplete();
}

/** Size of a PNG, GIF, BMP or WebP from its format header. */
export function readRasterSize(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  if (bytes.length < 10) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number, length: number) =>
    String.fromCharCode(...bytes.subarray(at, at + length));
  if (
    bytes.length >= 24 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    tag(12, 4) === "IHDR"
  ) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (tag(0, 6) === "GIF87a" || tag(0, 6) === "GIF89a") {
    return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  if (bytes.length >= 26 && tag(0, 2) === "BM") {
    const dibSize = view.getUint32(14, true);
    if (dibSize === 12) {
      return {
        width: view.getUint16(18, true),
        height: view.getUint16(20, true),
      };
    }
    if (dibSize >= 16) {
      return {
        width: view.getInt32(18, true),
        height: Math.abs(view.getInt32(22, true)),
      };
    }
  }
  if (bytes.length >= 25 && tag(0, 4) === "RIFF" && tag(8, 4) === "WEBP") {
    switch (tag(12, 4)) {
      case "VP8X":
        if (bytes.length < 30) return null;
        return {
          width: 1 + (view.getUint16(24, true) | (bytes[26] << 16)),
          height: 1 + (view.getUint16(27, true) | (bytes[29] << 16)),
        };
      case "VP8L": {
        if (bytes[20] !== 0x2f) return null;
        const size = view.getUint32(21, true);
        return {
          width: 1 + (size & 0x3fff),
          height: 1 + ((size >>> 14) & 0x3fff),
        };
      }
      case "VP8 ":
        if (
          bytes.length < 30 ||
          bytes[23] !== 0x9d ||
          bytes[24] !== 0x01 ||
          bytes[25] !== 0x2a
        )
          return null;
        return {
          width: view.getUint16(26, true) & 0x3fff,
          height: view.getUint16(28, true) & 0x3fff,
        };
    }
  }
  return null;
}

/** The orientation tag (0x0112) from an APP1 Exif segment, if present. */
function readExifOrientation(
  bytes: Uint8Array,
  start: number,
  length: number,
): number | null {
  // "Exif\0\0" then a TIFF header.
  if (
    length < 14 ||
    bytes[start] !== 0x45 ||
    bytes[start + 1] !== 0x78 ||
    bytes[start + 2] !== 0x69 ||
    bytes[start + 3] !== 0x66
  ) {
    return null;
  }
  const tiff = start + 6;
  const end = start + length;
  const little = bytes[tiff] === 0x49;
  const u16 = (at: number) =>
    little
      ? bytes[at] | (bytes[at + 1] << 8)
      : (bytes[at] << 8) | bytes[at + 1];
  const u32 = (at: number) =>
    little
      ? (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)) +
        bytes[at + 3] * 0x1000000
      : bytes[at] * 0x1000000 +
        ((bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]);

  const ifd = tiff + u32(tiff + 4);
  if (ifd + 2 > end) return null;
  const entries = u16(ifd);
  for (let i = 0; i < entries; i += 1) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > end) return null;
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8);
      return value >= 1 && value <= 8 ? value : null;
    }
  }
  return null;
}

/**
 * Whether a JPEG can go into the PDF byte for byte.
 *
 * CMYK is excluded because Adobe's encoder stores it inverted and says so in
 * a marker readers interpret inconsistently; decoding it in the browser gives
 * the colours the reader actually saw.
 */
export function canEmbedJpeg(info: JpegInfo | null): boolean {
  return (
    info?.complete === true &&
    (info.components === 1 || info.components === 3) &&
    info.orientation === 1
  );
}

/**
 * Largest canvas the raw path draws. Safari caps a canvas at about 16 MP and
 * fails silently — a blank page — past it, so bigger images are scaled down
 * to this first, and the reader is told.
 */
const MAX_CANVAS_PIXELS = 16_000_000;

/**
 * What a decoded bitmap may actually come to. The browser rounds the height
 * it infers from a requested width, so a bitmap aimed at the budget can land
 * a row over; 1% is that slack, and still under Safari's 16,777,216.
 */
export const CANVAS_PIXEL_CEILING = MAX_CANVAS_PIXELS * 1.01;

interface DecodePlan {
  kind: "jpeg" | "flate";
  width: number;
  height: number;
  reduced: boolean;
  probe: boolean;
}

export function unreadableImage(name: string): string {
  return `${name} could not be read as an image. It may be damaged or incomplete; JPG, PNG, WebP, GIF and BMP are supported.`;
}

/** Supply the entire file for JPEGs, just the first 32 bytes for other formats. */
export function planImage(
  name: string,
  bytes: Uint8Array,
): { kind: "embed"; image: PdfImage } | DecodePlan {
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const info = isJpeg ? readJpegInfo(bytes) : null;
  // A JPEG without an end marker is refused. Whether it lost only that
  // marker or half its picture cannot be told without decoding the entropy
  // data, and decoders "recover" a cut-off scan by painting the rest grey —
  // a successful-looking PDF with part of the photo missing. One with no
  // image data at all, which Chromium decodes as a flat grey picture, is
  // refused for the same reason.
  if (isJpeg && !info?.hasScanData) throw new Error(unreadableImage(name));
  if (isJpeg && !info?.complete) {
    throw new Error(
      `${name} looks cut off — it ends before its image data does, so part of the picture may be missing. Download or export it again and add the new copy.`,
    );
  }

  if (info && canEmbedJpeg(info)) {
    return {
      image: {
        kind: "jpeg",
        bytes,
        width: info.width,
        height: info.height,
        components: info.components as 1 | 3,
      },
      kind: "embed",
    };
  }

  // EXIF orientations 5–8 transpose the decoded dimensions.
  const natural = info
    ? info.orientation >= 5
      ? { width: info.height, height: info.width }
      : info
    : readRasterSize(bytes);
  if (!natural || natural.width <= 0 || natural.height <= 0) {
    throw new Error(unreadableImage(name));
  }
  const pixels = natural.width * natural.height;
  if (pixels > MAX_IMAGE_PIXELS) {
    throw new Error(
      `${name} is ${natural.width} × ${natural.height} pixels, more than the ${MAX_IMAGE_PIXELS / 1_000_000} megapixels this tool will decode in a browser tab. Scale it down first.`,
    );
  }

  // Past the canvas limit, have the browser decode straight to a smaller
  // bitmap, giving only the width so the decoded aspect ratio is kept. That
  // width has to be the *oriented* width: PNG and WebP may carry an EXIF
  // rotation their header size does not reflect, and sizing a quarter-turned
  // image by its stored width allocates a bitmap several times the budget
  // before anything can check it. So for those formats a 64-pixel-wide probe
  // decode, which the browser orients the same way, says which way up the
  // image comes out. A JPEG's orientation is already known from its header.
  const reduced = pixels > MAX_CANVAS_PIXELS;
  return {
    kind: info ? "jpeg" : "flate",
    width: natural.width,
    height: natural.height,
    reduced,
    probe: reduced && !info && natural.width !== natural.height,
  };
}

export function imageResizeWidth(
  plan: DecodePlan,
  probeLandscape?: boolean,
): number {
  const { width, height } = plan;
  const transposed =
    probeLandscape !== undefined && probeLandscape !== width > height;
  const shrink = Math.sqrt(MAX_CANVAS_PIXELS / (width * height));
  return Math.max(1, Math.floor((transposed ? height : width) * shrink));
}

// ─── Layout ──────────────────────────────────────────────────────────────────

export interface PageLayout {
  pageWidth: number;
  pageHeight: number;
  /** Where the image is drawn, in points from the bottom-left corner. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Place an image on its page.
 *
 * "fit" makes the page the image's own size. A fixed size turns to match the
 * image — a landscape photo gets a landscape page — and the image is scaled
 * to fit inside the margin, centred, never enlarged past its natural size at
 * 96 DPI, so a small icon is not blown up to fill an A4 sheet.
 */
export function layoutPage(
  pixelWidth: number,
  pixelHeight: number,
  size: PageSize,
): PageLayout {
  const naturalWidth = pixelWidth * POINTS_PER_PIXEL;
  const naturalHeight = pixelHeight * POINTS_PER_PIXEL;

  if (size === "fit") {
    const shrink = Math.min(
      1,
      MAX_PAGE_POINTS / naturalWidth,
      MAX_PAGE_POINTS / naturalHeight,
    );
    const width = naturalWidth * shrink;
    const height = naturalHeight * shrink;
    return { pageWidth: width, pageHeight: height, x: 0, y: 0, width, height };
  }

  const [short, long] = PAGE_SIZES[size];
  const landscape = pixelWidth > pixelHeight;
  const pageWidth = landscape ? long : short;
  const pageHeight = landscape ? short : long;
  const boxWidth = pageWidth - 2 * PAGE_MARGIN;
  const boxHeight = pageHeight - 2 * PAGE_MARGIN;
  const scale = Math.min(1, boxWidth / naturalWidth, boxHeight / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  return {
    pageWidth,
    pageHeight,
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  };
}

// ─── Writing ─────────────────────────────────────────────────────────────────

export type PdfImage =
  | {
      kind: "jpeg";
      bytes: Uint8Array;
      width: number;
      height: number;
      components: 1 | 3;
    }
  | {
      kind: "flate";
      /** zlib-wrapped deflate of 8-bit RGB samples, row by row. */
      bytes: Uint8Array;
      width: number;
      height: number;
    };

/** Numbers in content streams: no exponent, at most two decimals. */
function num(value: number): string {
  // Shortest form: 22.5, not 22.50. Page sizes stay far below 1e21, where
  // String() would switch to exponent notation.
  return String(Math.round(value * 100) / 100);
}

const encoder = new TextEncoder();

/**
 * Assemble the document.
 *
 * Objects are numbered 1 catalog, 2 page tree, then three per page: page,
 * content stream, image. The cross-reference table records each object's byte
 * offset, which is why everything is collected as byte chunks and counted
 * rather than built as one string — the image data is binary.
 */
export function buildImagePdf(
  pages: { image: PdfImage; layout: PageLayout }[],
): Uint8Array {
  if (pages.length === 0) throw new Error("No images to put in the PDF.");

  const chunks: Uint8Array[] = [];
  let length = 0;
  const offsets: number[] = [];

  const write = (part: Uint8Array | string) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (number: number, parts: (Uint8Array | string)[]) => {
    offsets[number] = length;
    write(`${number} 0 obj\n`);
    for (const part of parts) write(part);
    write("\nendobj\n");
  };

  // A binary comment after the header tells transfer tools the file is binary.
  write("%PDF-1.4\n");
  write(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageNumbers = pages.map((_, index) => 3 + index * 3);
  object(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  object(2, [
    `<< /Type /Pages /Kids [${pageNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  ]);

  pages.forEach(({ image, layout }, index) => {
    const pageNumber = pageNumbers[index];
    const contentNumber = pageNumber + 1;
    const imageNumber = pageNumber + 2;

    object(pageNumber, [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(layout.pageWidth)} ${num(layout.pageHeight)}] /Resources << /XObject << /Im0 ${imageNumber} 0 R >> >> /Contents ${contentNumber} 0 R >>`,
    ]);

    const content = `q ${num(layout.width)} 0 0 ${num(layout.height)} ${num(layout.x)} ${num(layout.y)} cm /Im0 Do Q\n`;
    object(contentNumber, [
      `<< /Length ${content.length} >>\nstream\n`,
      content,
      "endstream",
    ]);

    const colorSpace =
      image.kind === "jpeg" && image.components === 1
        ? "/DeviceGray"
        : "/DeviceRGB";
    const filter = image.kind === "jpeg" ? "/DCTDecode" : "/FlateDecode";
    object(imageNumber, [
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter ${filter} /Length ${image.bytes.length} >>\nstream\n`,
      image.bytes,
      "\nendstream",
    ]);
  });

  const objectCount = 2 + pages.length * 3;
  const xref = length;
  let table = `xref\n0 ${objectCount + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= objectCount; n += 1) {
    table += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  }
  write(table);
  write(
    `trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );

  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** Flatten RGBA canvas pixels onto white, keeping RGB. */
export function rgbaToRgbOnWhite(rgba: Uint8ClampedArray): Uint8Array {
  const pixels = rgba.length / 4;
  const rgb = new Uint8Array(pixels * 3);
  for (let i = 0; i < pixels; i += 1) {
    const alpha = rgba[i * 4 + 3];
    for (let c = 0; c < 3; c += 1) {
      const value = rgba[i * 4 + c];
      // Composite over white: out = value·a + 255·(1 − a).
      rgb[i * 3 + c] =
        alpha === 255
          ? value
          : Math.round((value * alpha + 255 * (255 - alpha)) / 255);
    }
  }
  return rgb;
}

/**
 * `holiday.jpg` -> `holiday.pdf`. Several images get a neutral name: calling
 * the result after whichever happened to be first would misdescribe it.
 */
export function imagesPdfFileName(names: string[]): string {
  if (names.length !== 1) return "images.pdf";
  const stem = names[0].trim().replace(/\.[a-z0-9]{1,5}$/i, "");
  return `${stem.length > 0 ? stem : "image"}.pdf`;
}
