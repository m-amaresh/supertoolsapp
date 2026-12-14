import { describe, expect, it } from "vitest";
import {
  buildFlattenArgs,
  describeFlatten,
  flattenedFileName,
  refuseUnflattened,
} from "./pdf-flatten";
import { flattenRefusalMessage } from "./pdf-flatten-issues";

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
    expect(describeFlatten({ fields: 0, generated: 0, remaining: 0 })).toMatch(
      /had no form fields/,
    );
    expect(describeFlatten({ fields: 1, generated: 0, remaining: 0 })).toBe(
      "Flattened 1 form field into the page.",
    );
    expect(describeFlatten({ fields: 4, generated: 2, remaining: 0 })).toBe(
      "Flattened 4 form fields into the page. 2 filled fields had no saved appearance, so text and list fields were redrawn from their values in a plain font.",
    );
    expect(describeFlatten({ fields: 2, generated: 1, remaining: 0 })).toMatch(
      /^Flattened 2 form fields into the page\. 1 filled field had no saved appearance, so/,
    );
  });

  it("names the output", () => {
    expect(flattenedFileName("form.pdf")).toBe("form-flattened.pdf");
  });

  it("refuses a run that left form fields behind", () => {
    const output = {
      ok: true as const,
      bytes: new Uint8Array([1]),
      warnings: [],
    };
    const clean = {
      ...output,
      info: { fields: 2, generated: 0, remaining: 0 },
    };
    expect(refuseUnflattened(clean)).toBe(clean);
    expect(refuseUnflattened(output)).toBe(output);
    const left = refuseUnflattened({
      ...output,
      info: { fields: 3, generated: 0, remaining: 2 },
    });
    expect(left).toMatchObject({
      ok: false,
      message: expect.stringMatching(/^2 form fields have no saved appearance/),
    });
    const failure = {
      ok: false as const,
      code: "damaged" as const,
      message: "x",
      detail: "",
    };
    expect(refuseUnflattened(failure)).toBe(failure);
  });

  it("refuses fields it would draw wrongly, naming them", () => {
    const message = flattenRefusalMessage([
      { name: "agree", reason: "button" },
      { name: "toppings", reason: "multi-select" },
      { name: "city", reason: "characters", character: "中" },
      { name: "street", reason: "characters", character: "é" },
      { name: "zip", reason: "characters", character: "Ж" },
      { name: "notes", reason: "characters", character: "ß" },
    ]);
    expect(message).toMatch(
      /^This PDF cannot be flattened without changing what it shows/,
    );
    expect(message).toContain("“agree” may lose its selection");
    expect(message).toContain("“toppings” is a list with several items chosen");
    // Three names, then a count.
    expect(message).toContain(
      "“city”, “street”, “zip” and 1 more hold characters such as “中”",
    );
  });

  it("counts unnamed fields and lists each named field once per reason", () => {
    const message = flattenRefusalMessage([
      { name: "", reason: "button" },
      { name: "", reason: "binary" },
      { name: "", reason: "binary" },
      { name: "", reason: "binary" },
      { name: "Name", reason: "multi-select" },
      { name: "Name", reason: "multi-select" },
      { name: "", reason: "clipping" },
    ]);
    expect(message).toContain(". An unnamed field may lose its selection.");
    expect(message).toContain("3 unnamed fields hold values");
    expect(message).toContain("Redrawing an unnamed field");
    expect(message.match(/“Name”/g)).toHaveLength(1);
    expect(message).toContain("“Name” is a list");
  });

  it("reports comments left as annotations", () => {
    expect(
      describeFlatten({
        fields: 1,
        generated: 0,
        remaining: 0,
        annotations: 2,
      }),
    ).toMatch(
      /^Flattened 1 form field into the page\. 2 comments or other annotations have no saved appearance to draw, so they were left as annotations/,
    );
    expect(
      describeFlatten({
        fields: 0,
        generated: 0,
        remaining: 0,
        annotations: 1,
      }),
    ).toMatch(/had no form fields.* 1 comment or other annotation has/);
  });
});
