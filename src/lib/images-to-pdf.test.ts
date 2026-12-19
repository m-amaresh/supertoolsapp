import { describe, expect, it } from "vitest";
import {
  buildImagePdf,
  canEmbedJpeg,
  imageResizeWidth,
  imagesPdfFileName,
  layoutPage,
  MAX_PAGE_POINTS,
  PAGE_MARGIN,
  planImage,
  readJpegInfo,
  readRasterSize,
  rgbaToRgbOnWhite,
} from "./images-to-pdf";

/**
 * A JPEG skeleton: SOI, optional APP1 Exif with orientation (before or after
 * the frame header), SOF0, SOS, a byte of scan data and, unless truncated, EOI.
 */
function jpegHeader(
  width: number,
  height: number,
  components: number,
  orientation?: number,
  littleEndian = false,
  { exifAfterFrame = false, truncated = false } = {},
): Uint8Array {
  const bytes: number[] = [0xff, 0xd8];
  const exif: number[] = [];
  if (orientation !== undefined) {
    const u16 = (v: number) =>
      littleEndian ? [v & 255, v >> 8] : [v >> 8, v & 255];
    const u32 = (v: number) =>
      littleEndian ? [v & 255, 0, 0, 0] : [0, 0, 0, v & 255];
    const tiff = [
      ...(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d]),
      ...u16(42),
      ...u32(8),
      ...u16(1),
      ...u16(0x0112),
      ...u16(3),
      ...u32(1),
      ...u16(orientation),
      0,
      0,
      ...u32(0),
    ];
    const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const length = payload.length + 2;
    exif.push(0xff, 0xe1, length >> 8, length & 255, ...payload);
  }
  if (!exifAfterFrame) bytes.push(...exif);
  bytes.push(
    0xff,
    0xc0,
    0,
    8 + components * 3,
    8,
    height >> 8,
    height & 255,
    width >> 8,
    width & 255,
    components,
  );
  for (let c = 0; c < components; c += 1) bytes.push(c + 1, 0x11, 0);
  if (exifAfterFrame) bytes.push(...exif);
  if (truncated) return new Uint8Array(bytes);
  bytes.push(0xff, 0xda, 0, 2, 0x12, 0xff, 0x00, 0x34, 0xff, 0xd9);
  return new Uint8Array(bytes);
}

describe("images-to-pdf: JPEG inspection", () => {
  it("reads size and components from the frame header", () => {
    expect(readJpegInfo(jpegHeader(640, 480, 3))).toEqual({
      width: 640,
      height: 480,
      components: 3,
      orientation: 1,
      complete: true,
      hasScanData: true,
    });
  });

  it("reads EXIF orientation in both byte orders", () => {
    expect(readJpegInfo(jpegHeader(10, 20, 3, 6))?.orientation).toBe(6);
    expect(readJpegInfo(jpegHeader(10, 20, 3, 8, true))?.orientation).toBe(8);
  });

  it("finds an orientation that follows the frame header", () => {
    const info = readJpegInfo(
      jpegHeader(30, 20, 3, 6, false, { exifAfterFrame: true }),
    );
    expect(info?.orientation).toBe(6);
    expect(canEmbedJpeg(info)).toBe(false);
  });

  it("does not embed a JPEG cut off after its headers", () => {
    expect(
      readJpegInfo(
        jpegHeader(30, 20, 3, undefined, false, { truncated: true }),
      ),
    ).toBeNull();
    // Scan present but no end-of-image marker.
    const header = jpegHeader(30, 20, 3);
    const cut = header.subarray(0, header.length - 2);
    const info = readJpegInfo(cut);
    expect(info?.complete).toBe(false);
    expect(canEmbedJpeg(info)).toBe(false);
  });

  it("rejects an empty scan even when EOI follows it", () => {
    const header = jpegHeader(30, 20, 3);
    const empty = new Uint8Array([...header.subarray(0, -6), 0xff, 0xd9]);
    const info = readJpegInfo(empty);
    expect(info?.complete).toBe(false);
    // No data at all: the page refuses this rather than let the browser
    // "decode" it as a grey rectangle.
    expect(info?.hasScanData).toBe(false);
  });

  it("tells a missing end marker apart from missing image data", () => {
    const header = jpegHeader(30, 20, 3);
    const info = readJpegInfo(header.subarray(0, header.length - 2));
    expect(info?.complete).toBe(false);
    // Data is there, so the browser may decode it; it just is not embedded
    // byte for byte.
    expect(info?.hasScanData).toBe(true);
    expect(canEmbedJpeg(info)).toBe(false);
  });

  it("skips stray padding between segments, as decoders do", () => {
    const header = jpegHeader(30, 20, 3);
    // Two zero bytes after SOI, before the frame header.
    const padded = new Uint8Array([
      ...header.subarray(0, 2),
      0,
      0,
      ...header.subarray(2),
    ]);
    expect(readJpegInfo(padded)).toMatchObject({
      width: 30,
      height: 20,
      complete: true,
    });
  });

  it("skips FF D9 inside a segment between scans", () => {
    const header = jpegHeader(30, 20, 3);
    const truncated = new Uint8Array([
      ...header.subarray(0, -2),
      0xff,
      0xfe,
      0,
      4,
      0xff,
      0xd9,
    ]);
    expect(readJpegInfo(truncated)?.complete).toBe(false);
    const progressive = new Uint8Array([
      ...truncated,
      0xff,
      0xda,
      0,
      2,
      0x31,
      0xff,
      0xd9,
    ]);
    expect(readJpegInfo(progressive)?.complete).toBe(true);
  });

  it("rejects things that are not JPEGs", () => {
    expect(readJpegInfo(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(
      readJpegInfo(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2])),
    ).toBeNull();
  });

  it("embeds only upright grey or RGB JPEGs as-is", () => {
    expect(canEmbedJpeg(readJpegInfo(jpegHeader(1, 1, 3)))).toBe(true);
    expect(canEmbedJpeg(readJpegInfo(jpegHeader(1, 1, 1)))).toBe(true);
    expect(canEmbedJpeg(readJpegInfo(jpegHeader(1, 1, 4)))).toBe(false);
    expect(canEmbedJpeg(readJpegInfo(jpegHeader(1, 1, 3, 6)))).toBe(false);
    expect(canEmbedJpeg(null)).toBe(false);
  });
});

describe("images-to-pdf: raster header inspection", () => {
  it("reads sizes from PNG, GIF, BMP and WebP headers", () => {
    const png = Uint8Array.of(
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      0,
      0,
      0,
      13,
      73,
      72,
      68,
      82,
      0,
      0,
      0,
      32,
      0,
      0,
      0,
      24,
    );
    const gif = Uint8Array.of(71, 73, 70, 56, 57, 97, 32, 0, 24, 0);
    const bmp = new Uint8Array(32);
    const bmpView = new DataView(bmp.buffer);
    bmp.set([0x42, 0x4d]);
    bmpView.setUint32(14, 40, true);
    bmpView.setInt32(18, 32, true);
    bmpView.setInt32(22, -24, true);
    const webp = new Uint8Array(30);
    webp.set(new TextEncoder().encode("RIFF    WEBPVP8X"));
    webp.set([31, 0, 0, 23, 0, 0], 24);
    for (const header of [png, gif, bmp, webp]) {
      expect(readRasterSize(header)).toEqual({ width: 32, height: 24 });
    }
    expect(readRasterSize(webp.subarray(0, 29))).toBeNull();
  });
});

describe("images-to-pdf: layout", () => {
  it("sizes a fit page to the image at 96 DPI", () => {
    expect(layoutPage(960, 480, "fit")).toEqual({
      pageWidth: 720,
      pageHeight: 360,
      x: 0,
      y: 0,
      width: 720,
      height: 360,
    });
  });

  it("caps a fit page at the PDF maximum, keeping proportions", () => {
    const layout = layoutPage(40_000, 20_000, "fit");
    expect(layout.pageWidth).toBeCloseTo(MAX_PAGE_POINTS);
    expect(layout.pageHeight).toBeCloseTo(MAX_PAGE_POINTS / 2);
  });

  it("turns a fixed page to match a landscape image and centres it", () => {
    const layout = layoutPage(4000, 3000, "a4");
    expect(layout.pageWidth).toBeGreaterThan(layout.pageHeight);
    // 4:3 is squarer than A4, so height is the side that binds.
    expect(layout.height).toBeCloseTo(layout.pageHeight - 2 * PAGE_MARGIN);
    expect(layout.width / layout.height).toBeCloseTo(4 / 3);
    expect(layout.x).toBeCloseTo((layout.pageWidth - layout.width) / 2);
  });

  it("never enlarges a small image on a fixed page", () => {
    const layout = layoutPage(96, 96, "letter");
    expect(layout.width).toBe(72);
    expect(layout.x).toBe((612 - 72) / 2);
  });
});

describe("images-to-pdf: writer", () => {
  const latin1 = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

  it("writes one page per image with a valid cross-reference table", () => {
    const image = {
      kind: "flate" as const,
      bytes: new Uint8Array([1, 2, 3]),
      width: 1,
      height: 1,
    };
    const pdf = buildImagePdf([
      { image, layout: layoutPage(1, 1, "fit") },
      { image, layout: layoutPage(1, 1, "a4") },
    ]);
    const text = latin1(pdf);
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text).toContain("/Count 2");

    // Every xref offset must point at the object it names.
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    const entries = text
      .slice(xrefAt)
      .split("\n")
      .slice(3, 3 + 8);
    entries.forEach((line, index) => {
      const offset = Number(line.slice(0, 10));
      expect(text.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true);
    });
  });

  it("uses DCTDecode and DeviceGray for a grey JPEG", () => {
    const pdf = buildImagePdf([
      {
        image: {
          kind: "jpeg",
          bytes: new Uint8Array([0xff, 0xd8]),
          width: 2,
          height: 3,
          components: 1,
        },
        layout: layoutPage(2, 3, "fit"),
      },
    ]);
    const text = latin1(pdf);
    expect(text).toContain("/Filter /DCTDecode");
    expect(text).toContain("/ColorSpace /DeviceGray");
    expect(text).toContain("/Length 2 >>");
  });

  it("refuses an empty document", () => {
    expect(() => buildImagePdf([])).toThrow();
  });
});

describe("images-to-pdf: helpers", () => {
  it("flattens transparency onto white", () => {
    const rgba = new Uint8ClampedArray([
      255,
      0,
      0,
      255, // opaque red
      0,
      0,
      0,
      0, // fully transparent
      0,
      0,
      0,
      128, // half-transparent black
    ]);
    expect(Array.from(rgbaToRgbOnWhite(rgba))).toEqual([
      255, 0, 0, 255, 255, 255, 127, 127, 127,
    ]);
  });

  it("names the PDF after a single image, neutrally for several", () => {
    expect(imagesPdfFileName(["holiday.JPG"])).toBe("holiday.pdf");
    expect(imagesPdfFileName(["a.png", "b.png"])).toBe("images.pdf");
  });
});

describe("image preparation", () => {
  it("embeds upright JPEGs directly and sizes rotated JPEGs after orientation", () => {
    const bytes = jpegHeader(8000, 4000, 3);
    expect(planImage("test.jpg", bytes)).toMatchObject({
      kind: "embed",
      image: { kind: "jpeg", bytes, width: 8000, height: 4000, components: 3 },
    });
    const rotated = planImage("test.jpg", jpegHeader(8000, 4000, 3, 6));
    if (rotated.kind === "embed") throw new Error("Rotation requires decoding");
    expect(rotated).toMatchObject({
      kind: "jpeg",
      width: 4000,
      height: 8000,
      probe: false,
      reduced: true,
    });
    expect(imageResizeWidth(rotated)).toBe(2828);
  });

  it("uses a probe for large non-square rasters and keeps smaller images lossless", () => {
    const header = Uint8Array.of(71, 73, 70, 56, 57, 97, 64, 31, 160, 15);
    const plan = planImage("test.gif", header);
    if (plan.kind === "embed") throw new Error("GIF requires decoding");
    expect(plan).toMatchObject({ kind: "flate", probe: true, reduced: true });
    expect(imageResizeWidth(plan, true)).toBe(5656);
    expect(imageResizeWidth(plan, false)).toBe(2828);
    header[7] = 0;
    expect(planImage("small.gif", header)).toMatchObject({
      kind: "flate",
      probe: false,
      reduced: false,
    });
  });

  it("rejects unreadable or oversized images before decoding", () => {
    expect(() => planImage("bad.jpg", Uint8Array.of(255, 216))).toThrow(
      /could not be read/,
    );
    expect(() => planImage("big.jpg", jpegHeader(8000, 8000, 4))).toThrow(
      /megapixels/,
    );
  });
});
