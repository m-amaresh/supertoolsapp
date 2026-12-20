import { describe, expect, it } from "vitest";
import {
  buildMetadataArgs,
  cleanedFileName,
  collectMetadataFields,
  describeRemoval,
  formatPdfDate,
} from "./pdf-metadata";

describe("pdf-metadata: qpdf arguments", () => {
  it("removes both the Info dictionary and the XMP packet", () => {
    expect(buildMetadataArgs("in.pdf", "out.pdf")).toEqual([
      "--remove-info",
      "--remove-metadata",
      "--",
      "in.pdf",
      "out.pdf",
    ]);
  });
});

describe("pdf-metadata: date formatting", () => {
  it("formats a full date with an offset", () => {
    expect(formatPdfDate("D:20240315093000+01'00'")).toBe(
      "2024-03-15 09:30:00 +01:00",
    );
  });

  it("handles UTC and partial dates", () => {
    expect(formatPdfDate("D:20240315093000Z")).toBe("2024-03-15 09:30:00 UTC");
    // A year alone stays a year: no invented month or day.
    expect(formatPdfDate("D:2024")).toBe("2024");
  });

  it("shows anything unparseable as written", () => {
    expect(formatPdfDate("last Tuesday")).toBe("last Tuesday");
  });
});

describe("pdf-metadata: field collection", () => {
  it("lists standard Info keys in order with friendly labels", () => {
    const fields = collectMetadataFields(
      {
        Producer: "Acrobat",
        Author: "Jane Doe",
        Title: "Plan",
        CreationDate: "D:20240101000000Z",
      },
      null,
    );
    expect(fields.map((f) => [f.label, f.value])).toEqual([
      ["Title", "Plan"],
      ["Author", "Jane Doe"],
      ["PDF producer", "Acrobat"],
      ["Created", "2024-01-01 00:00:00 UTC"],
    ]);
  });

  it("skips empty values and the keys pdf.js derives itself", () => {
    const fields = collectMetadataFields(
      { Title: "  ", PDFFormatVersion: "1.7", IsLinearized: false },
      null,
    );
    expect(fields).toEqual([]);
  });

  it("includes custom Info keys and XMP properties", () => {
    const fields = collectMetadataFields(
      { Custom: { Department: "Legal" } },
      { "dc:creator": ["Jane", "Joe"], "xmp:creatortool": "Word" },
    );
    expect(fields).toEqual([
      { source: "info", label: "Department", value: "Legal" },
      { source: "xmp", label: "dc:creator", value: "Jane, Joe" },
      { source: "xmp", label: "xmp:creatortool", value: "Word" },
    ]);
  });

  it("reads custom Info keys from the Map pdf.js 6 returns", () => {
    const fields = collectMetadataFields(
      { Custom: new Map([["Department", "Legal"]]) },
      null,
    );
    expect(fields).toEqual([
      { source: "info", label: "Department", value: "Legal" },
    ]);
  });

  it("lists a modification date on its own", () => {
    const fields = collectMetadataFields(
      { ModDate: "D:20240101000000Z" },
      null,
    );
    expect(fields.map((f) => f.label)).toEqual(["Modified"]);
  });

  it("clips very long values", () => {
    const [field] = collectMetadataFields({ Keywords: "k".repeat(500) }, null);
    expect(field.value.length).toBe(201);
    expect(field.value.endsWith("…")).toBe(true);
  });
});

describe("pdf-metadata: presentation", () => {
  it("describes what was removed", () => {
    expect(describeRemoval([])).toMatch(/No document metadata/);
    expect(
      describeRemoval([{ source: "info", label: "Title", value: "x" }]),
    ).toBe("Removed 1 metadata field.");
  });

  it("names the output after the input", () => {
    expect(cleanedFileName("report.pdf")).toBe("report-clean.pdf");
  });
});

describe("formatPdfDate keeps what the document says", () => {
  it.each([
    ["D:20240315093000+01'00'", "2024-03-15 09:30:00 +01:00"],
    ["D:20240315093000Z", "2024-03-15 09:30:00 UTC"],
    ["D:20240315093000Z00'00'", "2024-03-15 09:30:00 UTC"],
    ["D:20240315093000-05'", "2024-03-15 09:30:00 -05"],
    ["D:20240315", "2024-03-15"],
    ["D:2024031509", "2024-03-15 09h"],
    ["D:202403150930", "2024-03-15 09:30"],
    ["D:202403", "2024-03"],
    ["D:2024", "2024"],
    ["20240315093000", "2024-03-15 09:30:00"],
  ])("%s → %s", (raw, shown) => {
    expect(formatPdfDate(raw)).toBe(shown);
  });

  it.each([
    "D:20240101120000oops",
    "D:2024-01-01",
    "yesterday",
    "D:20240315093000+1",
  ])("shows %s as written when it does not parse completely", (raw) => {
    expect(formatPdfDate(raw)).toBe(raw);
  });
});
