import { describe, expect, it } from "vitest";
import {
  archiveFileName,
  imageFileName,
  MAX_CANVAS_PIXELS,
  MAX_CANVAS_SIDE,
  MAX_IMAGE_PAGES,
  renderScale,
  resolveImagePages,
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
