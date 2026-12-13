import { describe, expect, it } from "vitest";
import {
  buildFlattenArgs,
  describeFlatten,
  flattenedFileName,
} from "./pdf-flatten";

describe("pdf-flatten", () => {
  it("builds the exact argv the worker allows", () => {
    expect(buildFlattenArgs("in.pdf", "out.pdf")).toEqual([
      "--generate-appearances",
      "--flatten-annotations=all",
      "--",
      "in.pdf",
      "out.pdf",
    ]);
  });

  it("describes the result", () => {
    expect(describeFlatten(undefined)).toMatch(/had no form fields/);
    expect(describeFlatten({ fields: 0, generated: 0 })).toMatch(
      /had no form fields/,
    );
    expect(describeFlatten({ fields: 1, generated: 0 })).toBe(
      "Flattened 1 form field into the page.",
    );
    expect(describeFlatten({ fields: 4, generated: 2 })).toBe(
      "Flattened 4 form fields into the page. 2 filled fields had no saved appearance, so text and list fields were redrawn from their values in a plain font.",
    );
    expect(describeFlatten({ fields: 2, generated: 1 })).toMatch(
      /^Flattened 2 form fields into the page\. 1 filled field had no saved appearance, so/,
    );
  });

  it("names the output", () => {
    expect(flattenedFileName("form.pdf")).toBe("form-flattened.pdf");
  });
});
