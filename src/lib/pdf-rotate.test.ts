import { describe, expect, it } from "vitest";
import {
  buildRotateArgs,
  describeDirection,
  describeRotation,
  resolveRotatePages,
  rotatedFileName,
  rotationDegrees,
} from "./pdf-rotate";

describe("pdf-rotate: page resolution", () => {
  it("takes every page for the all scope, ignoring the spec", () => {
    expect(resolveRotatePages("all", "junk", 3)).toEqual({
      ok: true,
      pages: [1, 2, 3],
    });
  });

  it("sorts and de-duplicates a range, since a page turns once", () => {
    expect(resolveRotatePages("range", "5,1-3,2", 6)).toEqual({
      ok: true,
      pages: [1, 2, 3, 5],
    });
  });

  it("understands the splitter's z, rN and exclusions", () => {
    expect(resolveRotatePages("range", "1-z,x2", 4)).toEqual({
      ok: true,
      pages: [1, 3, 4],
    });
    expect(resolveRotatePages("range", "r1", 4)).toEqual({
      ok: true,
      pages: [4],
    });
  });

  it("passes the parser's message through for a bad range", () => {
    const result = resolveRotatePages("range", "9", 4);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/4 pages/);
  });
});

describe("pdf-rotate: qpdf argument construction", () => {
  it("omits the page list when every page turns", () => {
    expect(buildRotateArgs("right", [1, 2, 3], 3, "in.pdf", "out.pdf")).toEqual(
      ["--rotate=+90", "--", "in.pdf", "out.pdf"],
    );
  });

  it("lists resolved pages otherwise", () => {
    expect(buildRotateArgs("half", [2, 5], 6, "i", "o")).toEqual([
      "--rotate=+180:2,5",
      "--",
      "i",
      "o",
    ]);
  });

  it("turns left with a negative angle", () => {
    expect(buildRotateArgs("left", [1], 2, "i", "o")[0]).toBe("--rotate=-90:1");
  });
});

describe("pdf-rotate: presentation", () => {
  it("maps directions to clockwise degrees", () => {
    expect(rotationDegrees("right")).toBe(90);
    expect(rotationDegrees("half")).toBe(180);
    expect(rotationDegrees("left")).toBe(270);
    expect(describeDirection("left")).toBe("90° counter-clockwise");
  });

  it("summarises the run", () => {
    expect(describeRotation("right", 3, 3)).toBe(
      "All 3 pages turned 90° clockwise.",
    );
    expect(describeRotation("half", 1, 1)).toBe("The page turned 180°.");
    expect(describeRotation("left", 1, 9)).toBe(
      "1 page turned 90° counter-clockwise.",
    );
  });

  it("names the output after the input", () => {
    expect(rotatedFileName("Scan.PDF")).toBe("Scan-rotated.pdf");
  });
});
