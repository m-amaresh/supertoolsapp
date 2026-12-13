/**
 * Reorder, rotate, duplicate and delete pages: one qpdf rewrite.
 *
 * The run is `--rotate=…:<output pages> --pages . <order> --`. Verified
 * against the bundled qpdf: `--pages .` keeps the document's own catalog
 * (outlines, metadata, forms) instead of starting from an empty one; a page
 * may repeat, and each copy is its own page object; and `--rotate` page
 * numbers refer to *output* pages, applied on top of each page's existing
 * rotation — which is what the thumbnails show.
 */

import { moveItem } from "./pdf-merge";
import { MAX_PREVIEW_PAGES } from "./pdf-preview";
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

/**
 * Longest document the organizer opens. Every page is a thumbnail the reader
 * has to be able to see and move; past the preview cap that stops being
 * workable, and Split can cut a long document down first.
 */
export const MAX_ORGANIZE_PAGES = MAX_PREVIEW_PAGES;

export type QuarterTurn = 0 | 90 | 180 | 270;

export interface OrganizedPage {
  /** Stable across moves, so React keys and focus follow the page. */
  id: string;
  /** 1-based page number in the original document. */
  source: number;
  /** Clockwise turn to add to the page's current rotation. */
  rotation: QuarterTurn;
}

let nextId = 0;
function newId(): string {
  nextId += 1;
  return `p${nextId}`;
}

export function initialPages(pageCount: number): OrganizedPage[] {
  return Array.from({ length: pageCount }, (_, index) => ({
    id: newId(),
    source: index + 1,
    rotation: 0 as QuarterTurn,
  }));
}

export function movePage(
  pages: OrganizedPage[],
  from: number,
  to: number,
): OrganizedPage[] {
  return moveItem(pages, from, to);
}

/** Turn one page a quarter clockwise (+1) or counter-clockwise (-1). */
export function rotatePage(
  pages: OrganizedPage[],
  index: number,
  direction: 1 | -1,
): OrganizedPage[] {
  if (index < 0 || index >= pages.length) return pages;
  return pages.map((page, i) =>
    i === index
      ? {
          ...page,
          rotation: ((((page.rotation + direction * 90) % 360) + 360) %
            360) as QuarterTurn,
        }
      : page,
  );
}

/** Insert a copy straight after the page, keeping its rotation. */
export function duplicatePage(
  pages: OrganizedPage[],
  index: number,
): OrganizedPage[] {
  if (index < 0 || index >= pages.length) return pages;
  const copy = { ...pages[index], id: newId() };
  return [...pages.slice(0, index + 1), copy, ...pages.slice(index + 1)];
}

export function deletePage(
  pages: OrganizedPage[],
  index: number,
): OrganizedPage[] {
  if (index < 0 || index >= pages.length) return pages;
  return pages.filter((_, i) => i !== index);
}

/** True when saving would produce the same pages in the same order. */
export function isUnchanged(pages: OrganizedPage[], pageCount: number) {
  return (
    pages.length === pageCount &&
    pages.every(
      (page, index) => page.source === index + 1 && page.rotation === 0,
    )
  );
}

const QPDF_ANGLE: Record<Exclude<QuarterTurn, 0>, string> = {
  90: "+90",
  180: "+180",
  270: "-90",
};

/**
 * argv for an organize run: at most one `--rotate` per angle, naming the
 * output positions that turn, then the source page order.
 */
export function buildOrganizeArgs(
  pages: OrganizedPage[],
  inputPath: string,
  outputPath: string,
): string[] {
  if (pages.length === 0) throw new Error("Keep at least one page");
  const rotations: string[] = [];
  for (const angle of [90, 180, 270] as const) {
    const positions = pages
      .map((page, index) => (page.rotation === angle ? index + 1 : 0))
      .filter((position) => position > 0);
    if (positions.length > 0) {
      rotations.push(`--rotate=${QPDF_ANGLE[angle]}:${positions.join(",")}`);
    }
  }
  return [
    ...rotations,
    "--pages",
    ".",
    pages.map((page) => page.source).join(","),
    "--",
    "--",
    inputPath,
    outputPath,
  ];
}

const WORDING: TransformWording = { verb: "organize", noun: "Organizing" };

export function runOrganize(
  pages: OrganizedPage[],
  bytes: Uint8Array,
): { promise: Promise<TransformResult>; cancel: () => void } {
  return runTransform(
    "organize",
    bytes,
    buildOrganizeArgs(pages, TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH),
    WORDING,
  );
}

/** `report.pdf` -> `report-organized.pdf`. */
export function organizedFileName(originalName: string): string {
  return `${pdfStem(originalName)}-organized.pdf`;
}

/** "8 pages: 2 deleted, 1 duplicated, 3 rotated, order changed." */
export function describeOrganize(
  pages: OrganizedPage[],
  pageCount: number,
): string {
  const kept = new Set(pages.map((page) => page.source));
  const deleted = pageCount - kept.size;
  const duplicated = pages.length - kept.size;
  const rotated = pages.filter((page) => page.rotation !== 0).length;
  const firstSeen: number[] = [];
  for (const page of pages) {
    if (!firstSeen.includes(page.source)) firstSeen.push(page.source);
  }
  const reordered = firstSeen.some(
    (source, index) => index > 0 && source < firstSeen[index - 1],
  );
  const changes = [
    deleted > 0 && `${deleted} deleted`,
    duplicated > 0 && `${duplicated} duplicated`,
    rotated > 0 && `${rotated} rotated`,
    reordered && "order changed",
  ].filter(Boolean);
  const total = `${pages.length} ${pages.length === 1 ? "page" : "pages"}`;
  return changes.length > 0
    ? `${total}: ${changes.join(", ")}.`
    : `${total}, unchanged.`;
}
