/**
 * Build and interpret page-rotation runs.
 *
 * qpdf's `--rotate=+90:pages` adds to each page's existing /Rotate rather
 * than replacing it (verified against the bundled qpdf 12.2.0: a page already
 * at 90 comes out at 180). That is what a reader means by "turn these pages",
 * and it is also what the thumbnails show, since pdf.js draws each page with
 * its current rotation already applied.
 */

import { parsePageRange } from "./pdf-split";
import {
  pdfStem,
  runTransform,
  TRANSFORM_INPUT_PATH,
  TRANSFORM_OUTPUT_PATH,
  type TransformResult,
  type TransformWording,
} from "./qpdf-transform";

export { formatBytes, MAX_PDF_BYTES } from "./qpdf";
export {
  validateTransformInput as validateRequest,
  validateTransformMetadata as validateRequestMetadata,
} from "./qpdf-transform";

export type RotateDirection = "right" | "half" | "left";

/** Degrees clockwise, as qpdf and CSS both take them. */
export function rotationDegrees(direction: RotateDirection): number {
  switch (direction) {
    case "right":
      return 90;
    case "half":
      return 180;
    case "left":
      return 270;
  }
}

/** The signed angle qpdf is given: a left turn is -90, not +270. */
function qpdfAngle(direction: RotateDirection): string {
  switch (direction) {
    case "right":
      return "+90";
    case "half":
      return "+180";
    case "left":
      return "-90";
  }
}

export function describeDirection(direction: RotateDirection): string {
  switch (direction) {
    case "right":
      return "90° clockwise";
    case "half":
      return "180°";
    case "left":
      return "90° counter-clockwise";
  }
}

export type RotateScope = "all" | "range";

/**
 * Resolve which pages turn.
 *
 * The range grammar is the splitter's, so `1-z,x3` and `r1` mean the same in
 * both tools. Order and repeats matter when extracting but not here — a page
 * is either turned or it is not — so the result is sorted and de-duplicated.
 */
export function resolveRotatePages(
  scope: RotateScope,
  spec: string,
  totalPages: number,
): { ok: true; pages: number[] } | { ok: false; message: string } {
  if (scope === "all") {
    return {
      ok: true,
      pages: Array.from({ length: totalPages }, (_, i) => i + 1),
    };
  }
  const parsed = parsePageRange(spec, totalPages);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const unique = [...new Set(parsed.pages)].sort((a, b) => a - b);
  return { ok: true, pages: unique };
}

/**
 * argv for a rotation run.
 *
 * Pages are passed as resolved numbers, so qpdf turns exactly the pages the
 * preview showed. When every page turns the list is left off, which keeps the
 * argument short on long documents.
 */
export function buildRotateArgs(
  direction: RotateDirection,
  pages: number[],
  totalPages: number,
  inputPath: string,
  outputPath: string,
): string[] {
  const angle = qpdfAngle(direction);
  const everyPage = pages.length === totalPages;
  const flag = everyPage
    ? `--rotate=${angle}`
    : `--rotate=${angle}:${pages.join(",")}`;
  return [flag, "--", inputPath, outputPath];
}

const WORDING: TransformWording = { verb: "rotate", noun: "Rotation" };

/** Run a rotation in a fresh worker. */
export function runRotate(
  direction: RotateDirection,
  pages: number[],
  totalPages: number,
  bytes: Uint8Array,
): { promise: Promise<TransformResult>; cancel: () => void } {
  return runTransform(
    "rotate",
    bytes,
    buildRotateArgs(
      direction,
      pages,
      totalPages,
      TRANSFORM_INPUT_PATH,
      TRANSFORM_OUTPUT_PATH,
    ),
    WORDING,
  );
}

/** `report.pdf` -> `report-rotated.pdf`. */
export function rotatedFileName(originalName: string): string {
  return `${pdfStem(originalName)}-rotated.pdf`;
}

/** "3 pages turned 90° clockwise." */
export function describeRotation(
  direction: RotateDirection,
  pageCount: number,
  totalPages: number,
): string {
  const which =
    pageCount === totalPages
      ? totalPages === 1
        ? "The page"
        : `All ${totalPages} pages`
      : `${pageCount} ${pageCount === 1 ? "page" : "pages"}`;
  return `${which} turned ${describeDirection(direction)}.`;
}
