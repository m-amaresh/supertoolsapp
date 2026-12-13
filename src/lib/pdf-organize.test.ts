import { describe, expect, it } from "vitest";
import {
  buildOrganizeArgs,
  deletePage,
  describeOrganize,
  duplicatePage,
  initialPages,
  isUnchanged,
  movePage,
  organizedFileName,
  rotatePage,
} from "./pdf-organize";

const sources = (pages: { source: number }[]) => pages.map((p) => p.source);

describe("pdf-organize", () => {
  it("starts with every page in order, unrotated, with unique ids", () => {
    const pages = initialPages(3);
    expect(sources(pages)).toEqual([1, 2, 3]);
    expect(pages.every((p) => p.rotation === 0)).toBe(true);
    expect(new Set(pages.map((p) => p.id)).size).toBe(3);
    expect(isUnchanged(pages, 3)).toBe(true);
  });

  it("moves, duplicates and deletes pages", () => {
    let pages = initialPages(3);
    pages = movePage(pages, 2, 0);
    expect(sources(pages)).toEqual([3, 1, 2]);
    pages = duplicatePage(pages, 1);
    expect(sources(pages)).toEqual([3, 1, 1, 2]);
    expect(pages[1].id).not.toBe(pages[2].id);
    pages = deletePage(pages, 0);
    expect(sources(pages)).toEqual([1, 1, 2]);
    expect(isUnchanged(pages, 3)).toBe(false);
    // Out-of-range indexes change nothing.
    expect(deletePage(pages, 9)).toBe(pages);
    expect(duplicatePage(pages, -1)).toBe(pages);
  });

  it("rotates a page a quarter at a time in both directions", () => {
    let pages = initialPages(2);
    pages = rotatePage(pages, 0, 1);
    expect(pages[0].rotation).toBe(90);
    pages = rotatePage(pages, 0, -1);
    pages = rotatePage(pages, 0, -1);
    expect(pages[0].rotation).toBe(270);
    pages = rotatePage(pages, 0, 1);
    expect(pages[0].rotation).toBe(0);
    expect(pages[1].rotation).toBe(0);
  });

  it("builds the page order and one rotation per angle by output position", () => {
    let pages = initialPages(3);
    pages = movePage(pages, 2, 0); // 3,1,2
    pages = duplicatePage(pages, 2); // 3,1,2,2
    pages = rotatePage(pages, 3, 1); // output 4: +90
    pages = rotatePage(pages, 1, 1);
    pages = rotatePage(pages, 1, 1); // output 2: +180
    pages = rotatePage(pages, 0, -1); // output 1: -90
    expect(buildOrganizeArgs(pages, "in.pdf", "out.pdf")).toEqual([
      "--rotate=+90:4",
      "--rotate=+180:2",
      "--rotate=-90:1",
      "--pages",
      ".",
      "3,1,2,2",
      "--",
      "--",
      "in.pdf",
      "out.pdf",
    ]);
  });

  it("groups pages that share an angle and omits unused angles", () => {
    let pages = initialPages(4);
    pages = rotatePage(pages, 0, 1);
    pages = rotatePage(pages, 3, 1);
    expect(buildOrganizeArgs(pages, "in.pdf", "out.pdf").slice(0, 2)).toEqual([
      "--rotate=+90:1,4",
      "--pages",
    ]);
  });

  it("refuses to build an empty document", () => {
    expect(() => buildOrganizeArgs([], "in.pdf", "out.pdf")).toThrow(
      /at least one page/,
    );
  });

  it("describes what changed", () => {
    expect(describeOrganize(initialPages(3), 3)).toBe("3 pages, unchanged.");
    let pages = initialPages(4);
    pages = deletePage(pages, 3);
    pages = duplicatePage(pages, 0);
    pages = rotatePage(pages, 1, 1);
    pages = movePage(pages, 3, 0);
    expect(sources(pages)).toEqual([3, 1, 1, 2]);
    expect(describeOrganize(pages, 4)).toBe(
      "4 pages: 1 deleted, 1 duplicated, 1 rotated, order changed.",
    );
    expect(describeOrganize(deletePage(initialPages(2), 0), 2)).toBe(
      "1 page: 1 deleted.",
    );
  });

  it("names the output", () => {
    expect(organizedFileName("Report.PDF")).toBe("Report-organized.pdf");
  });
});
