import { describe, expect, it } from "vitest";
import { MAX_CANVAS_PIXELS } from "./constants";
import {
  archiveFileName,
  imageFileName,
  MAX_CANVAS_SIDE,
  MAX_IMAGE_PAGES,
  pageCanvasSize,
  renderScale,
  resolveImagePages,
  setJpegDpi,
  setPngDpi,
} from "./pdf-to-image";

describe("pdf-to-image: render scale", () => {
  it("maps DPI onto PDF's 72 units per inch", () => {
    expect(renderScale(612, 792, 72)).toEqual({ scale: 1, reduced: false });
    expect(renderScale(612, 792, 300).scale).toBeCloseTo(300 / 72);
  });

  it("reduces a poster-sized page to stay inside canvas limits", () => {
    // A0 in points.
    const { scale, reduced } = renderScale(2384, 3370, 300);
    expect(reduced).toBe(true);
    expect(3370 * scale).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
    expect(2384 * 3370 * scale * scale).toBeLessThanOrEqual(
      MAX_CANVAS_PIXELS + 1,
    );
  });

  it("does not choke on a degenerate page box", () => {
    expect(renderScale(0, 0, 150)).toEqual({ scale: 150 / 72, reduced: false });
  });
});

describe("pdf-to-image: page selection", () => {
  it("takes every page for an empty spec", () => {
    expect(resolveImagePages("  ", 3)).toEqual({ ok: true, pages: [1, 2, 3] });
  });

  it("sorts and de-duplicates a range", () => {
    expect(resolveImagePages("3,1-2,1", 5)).toEqual({
      ok: true,
      pages: [1, 2, 3],
    });
  });

  it("refuses more pages than one run renders", () => {
    const result = resolveImagePages("", MAX_IMAGE_PAGES + 1);
    expect(result.ok).toBe(false);
    expect(resolveImagePages(`1-${MAX_IMAGE_PAGES}`, 500).ok).toBe(true);
  });
});

describe("pdf-to-image: naming", () => {
  it("pads page numbers to the width of the page count", () => {
    expect(imageFileName("report.pdf", 3, 120, "png")).toBe(
      "report-page-003.png",
    );
    expect(imageFileName("report.pdf", 3, 9, "jpeg")).toBe("report-page-3.jpg");
  });

  it("names the archive", () => {
    expect(archiveFileName("deck.PDF")).toBe("deck-images.zip");
  });
});

describe("pdf-to-image: physical resolution", () => {
  /** Smallest PNG shape that matters here: signature, IHDR, IEND. */
  const png = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48,
    0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 0x90, 0x77, 0x53, 0xde,
    0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);

  it("inserts a pHYs chunk after IHDR with a correct CRC", () => {
    const out = setPngDpi(png, 300);
    expect(out.length).toBe(png.length + 21);
    const view = new DataView(out.buffer);
    expect(String.fromCharCode(...out.subarray(37, 41))).toBe("pHYs");
    // 300 DPI = 11811 pixels per metre.
    expect(view.getUint32(41)).toBe(11811);
    expect(view.getUint32(45)).toBe(11811);
    expect(out[49]).toBe(1);
    // CRC-32 of "pHYs" + data, computed independently.
    expect(view.getUint32(50)).toBe(0x78a53f76);
    expect(Array.from(out.subarray(54))).toEqual(Array.from(png.subarray(33)));
  });

  it("replaces an existing pHYs without adding a second chunk", () => {
    const original = setPngDpi(png, 96);
    const out = setPngDpi(original, 300);
    expect(out).toEqual(setPngDpi(png, 300));
    expect(new DataView(original.buffer).getUint32(41)).toBe(3780);
    const other = new Uint8Array([1, 2, 3]);
    expect(setPngDpi(other, 300)).toBe(other);
  });

  it("sets JFIF density in dots per inch", () => {
    const jfif = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1,
      0, 1, 0, 0,
    ]);
    const out = setJpegDpi(jfif, 300);
    expect(out[13]).toBe(1);
    expect((out[14] << 8) | out[15]).toBe(300);
    expect((out[16] << 8) | out[17]).toBe(300);
    expect(jfif[13]).toBe(0); // the input is not modified
  });
  it("inserts JFIF into a JPEG without it and updates one after another segment", () => {
    const comment = [0xff, 0xfe, 0, 3, 0x61];
    const jpeg = new Uint8Array([0xff, 0xd8, ...comment, 0xff, 0xd9]);
    const out = setJpegDpi(jpeg, 150);
    expect(Array.from(out.subarray(13, 18))).toEqual([1, 0, 150, 0, 150]);
    expect(Array.from(out.subarray(20))).toEqual([...comment, 0xff, 0xd9]);

    const later = new Uint8Array([
      0xff,
      0xd8,
      ...comment,
      ...out.subarray(2, 20),
      0xff,
      0xd9,
    ]);
    const updated = setJpegDpi(later, 300);
    expect(updated.length).toBe(later.length);
    expect(Array.from(updated.subarray(18, 23))).toEqual([1, 1, 44, 1, 44]);
  });
});

it("rounds PDF viewport dimensions down without creating a zero-sized canvas", () => {
  expect(pageCanvasSize({ width: 1024.99, height: 0.2 })).toEqual({
    width: 1024,
    height: 1,
  });
  expect(pageCanvasSize({ width: 0, height: 200.5 })).toEqual({
    width: 1,
    height: 200,
  });
});
