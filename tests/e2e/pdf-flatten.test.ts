import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  makeCheckboxPairPdf,
  makeFieldsPdf,
  makeFormPdf,
  makeLargeFormPdf,
  makePdf,
} from "./make-pdf";
import { runQpdf } from "./pdf-helpers";
import { pdfToolPage, RUN_TIMEOUT } from "./pdf-tool-page";

/**
 * Drives the flattener to real results in Chromium, under the production
 * CSP, and checks the output bytes with the real qpdf.
 *
 * The engine needed help here: qpdf only draws a field that has an
 * appearance stream, and redraws every text and choice field once any is
 * missing one. Each form below is one the worker's preparation pass has to
 * draw correctly or refuse, naming the fields, rather than flatten wrongly.
 */

async function formOf(pdf: Uint8Array) {
  const run = await runQpdf({ "in.pdf": pdf }, [
    "--json",
    "--json-key=acroform",
    "--",
    "in.pdf",
  ]);
  return JSON.parse(run.output).acroform as {
    hasacroform: boolean;
    fields: unknown[];
  };
}

async function qdfText(pdf: Uint8Array): Promise<string> {
  const run = await runQpdf({ "in.pdf": pdf }, [
    "--qdf",
    "--object-streams=disable",
    "--",
    "in.pdf",
    "out.pdf",
  ]);
  if (!run.out) throw new Error(run.output);
  return Buffer.from(run.out).toString("latin1");
}

const tool = pdfToolPage();
const { open, liveText, waitForLive, setFile, lastPdf } = tool;

describe("pdf flatten", () => {
  let page: Page;
  beforeAll(() => {
    page = tool.page;
  });

  const variants = [
    {
      label: "a filled field saved without an appearance",
      options: {},
      drawn: 1,
    },
    {
      label: "the same, with the form as its own object",
      options: { indirectForm: true },
      drawn: 1,
    },
    {
      label: "a field that already has an appearance",
      options: { appearance: true },
      drawn: 0,
    },
    {
      // The flag asks viewers to draw it; the field itself still has no
      // appearance, so qpdf draws it, and the summary says so.
      label: "a form that already asks for appearances",
      options: { needAppearances: true },
      drawn: 1,
    },
    {
      label: "a field whose appearance dictionary is empty",
      options: { appearance: "empty" as const },
      drawn: 1,
    },
    {
      label: "a field whose appearance points at a missing object",
      options: { appearance: "dangling" as const },
      drawn: 1,
    },
  ];

  for (const { label, options, drawn } of variants) {
    it(
      `draws the value into the page for ${label}`,
      async () => {
        await open("/tools/pdf/flatten");
        await setFile("form.pdf", makeFormPdf(options));
        await page.getByRole("button", { name: "Flatten PDF" }).click();
        await waitForLive(/ready to download/);
        expect(await liveText()).toMatch(
          /Flattened 1 form field into the page\./,
        );
        if (drawn > 0) {
          expect(await liveText()).toMatch(/1 filled field had no saved/);
        } else {
          expect(await liveText()).not.toMatch(/no saved appearance/);
        }

        const pdf = await lastPdf();
        const form = await formOf(pdf);
        expect(form.hasacroform).toBe(false);
        const text = await qdfText(pdf);
        expect(text).not.toMatch(/\/Widget/);
        // The value is now drawn by a form XObject the page content uses.
        expect(text).toMatch(/\(FIELDVALUE\) Tj/);
        expect(text).toMatch(/\/Fxo\d+ Do|\/\w+ Do/);
      },
      RUN_TIMEOUT,
    );
  }

  it(
    "flattens a form with thousands of fields",
    async () => {
      await open("/tools/pdf/flatten");
      await setFile("large.pdf", makeLargeFormPdf(2000));
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/Flattened 2,?000 form fields/);
      const text = await qdfText(await lastPdf());
      expect(text).not.toMatch(/\/Widget/);
      expect(text).toMatch(/\(V1999\) Tj/);
    },
    RUN_TIMEOUT,
  );

  it(
    "refuses a form it would leave editable",
    async () => {
      await open("/tools/pdf/flatten");
      // Unticked and saved without an appearance: qpdf leaves it a field.
      await setFile(
        "box.pdf",
        makeFieldsPdf(["/FT/Btn/T(box)/V/Off/AS/Off/Rect[20 50 40 70]"]),
      );
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/no saved appearance that can be drawn/);
      await expect(
        page.getByRole("link", { name: "Download" }).count(),
      ).resolves.toBe(0);
    },
    RUN_TIMEOUT,
  );

  /** Run a form and expect a refusal matching `pattern`, with no file. */
  async function expectRefused(pdf: Buffer, pattern: RegExp) {
    await open("/tools/pdf/flatten");
    await setFile("form.pdf", pdf);
    await page.getByRole("button", { name: "Flatten PDF" }).click();
    await waitForLive(/cannot be flattened without changing what it shows/);
    expect(await liveText()).toMatch(pattern);
    expect(await liveText()).not.toContain("SECRET1234");
    await expect(
      page.getByRole("link", { name: "Download" }).count(),
    ).resolves.toBe(0);
  }

  const ticked = "/FT/Btn/T(agree)/V/Yes/AS/Yes/Rect[20 50 40 70]";
  const refusals: [string, Buffer, RegExp][] = [
    [
      "a checkbox selected without a state",
      makeFieldsPdf(["/FT/Btn/T(agree)/V/Yes/AP<<>>/Rect[20 50 40 70]"]),
      /“agree” is a ticked box/,
    ],
    [
      "a checkbox whose state contradicts its value",
      makeFieldsPdf(["/FT/Btn/T(agree)/V/Yes/AS/Off/AP<<>>/Rect[20 50 40 70]"]),
      /“agree” is a ticked box/,
    ],
    [
      "a password another widget would force qpdf to redraw",
      makeFieldsPdf([
        "/FT/Tx/Ff 8192/T(pin)/V(SECRET1234)/Rect[20 100 180 130]/AP<</N 5 0 R>>",
        "/FT/Tx/T(other)/Rect[20 50 180 80]",
      ]),
      /“pin” would show a password/,
    ],
    [
      "multiline text",
      makeFieldsPdf([
        "/FT/Tx/Ff 4096/T(notes)/V(first\\rsecond)/Rect[20 50 180 140]",
      ]),
      /“notes” would squeeze multi-line text/,
    ],
    [
      "a list with export codes",
      makeFieldsPdf([
        "/FT/Ch/T(list)/Opt[[(a)(Alpha)][(b)(Beta)]]/V(b)/I[1]/Rect[20 50 180 140]",
      ]),
      /“list” would show a choice's internal code/,
    ],
    [
      "a combo box with export codes",
      makeFieldsPdf([
        "/FT/Ch/Ff 131072/T(combo)/Opt[[(a)(Alpha)][(b)(Beta)]]/V(b)/I[1]/Rect[20 50 180 140]",
      ]),
      /“combo” would show a choice's internal code/,
    ],
    [
      "a print-only annotation",
      makeFieldsPdf([], {
        annotations: ["/Subtype/Stamp/F 36/Rect[20 50 180 80]/AP<</N 5 0 R>>"],
      }),
      /print but not show on screen/,
    ],
    [
      "a ticked box saved without an appearance",
      makeFormPdf({ kind: "checkbox" }),
      /“name” is a ticked box/,
    ],
    [
      "a ticked box whose appearance dictionary is empty",
      makeFieldsPdf([`${ticked}/AP<<>>`]),
      /“agree” is a ticked box/,
    ],
    [
      "a ticked box whose appearance points at a missing object",
      makeFieldsPdf([`${ticked}/AP<</N<</Yes 99 0 R>>>>`]),
      /“agree” is a ticked box/,
    ],
    [
      "a ticked box whose appearance for its state is empty",
      makeFieldsPdf([`${ticked}/AP<</N<</Yes 7 0 R/Off 5 0 R>>>>`]),
      /“agree” is a ticked box/,
    ],
    [
      "a multi-select list with two items chosen",
      makeFormPdf({ kind: "multi-select" }),
      /“name” is a list with several items chosen/,
    ],
    [
      "Chinese text in a field without an appearance",
      makeFieldsPdf(["/FT/Tx/T(city)/V<FEFF4E2D6587>/Rect[20 50 180 80]"]),
      /“city” holds characters such as “中”/,
    ],
    [
      "Cyrillic text that another field's missing appearance would redraw",
      makeFieldsPdf([
        "/FT/Tx/T(greeting)/V<FEFF041F04400438043204350442>/Rect[20 100 180 130]/AP<</N 5 0 R>>",
        "/FT/Tx/T(empty)/Rect[20 50 180 80]",
      ]),
      /“greeting” holds characters such as “П”/,
    ],
    [
      "an accented letter in a font without WinAnsi encoding",
      makeFieldsPdf(["/FT/Tx/T(cafe)/V(caf\xe9)/Rect[20 50 180 80]"]),
      /“cafe” holds characters such as “é”/,
    ],
  ];
  for (const [label, pdf, pattern] of refusals) {
    it(`refuses ${label}`, () => expectRefused(pdf, pattern), RUN_TIMEOUT);
  }

  it(
    "flattens one checkbox field placed twice with different on-states",
    async () => {
      await open("/tools/pdf/flatten");
      await setFile("pair.pdf", makeCheckboxPairPdf());
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/ready to download/);
      const text = await qdfText(await lastPdf());
      expect(text).not.toMatch(/\/Widget/);
    },
    RUN_TIMEOUT,
  );

  it(
    "redraws a field whose appearance stream is empty",
    async () => {
      await open("/tools/pdf/flatten");
      await setFile(
        "form.pdf",
        makeFieldsPdf([
          "/FT/Tx/T(name)/V(FIELDVALUE)/Rect[20 50 180 80]/AP<</N 7 0 R>>",
        ]),
      );
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/1 filled field had no saved/);
      const text = await qdfText(await lastPdf());
      expect(text).not.toMatch(/\/Widget/);
      expect(text).toMatch(/\(FIELDVALUE\) Tj/);
    },
    RUN_TIMEOUT,
  );

  it(
    "draws Western European text when the form's font can show it",
    async () => {
      await open("/tools/pdf/flatten");
      await setFile(
        "form.pdf",
        makeFieldsPdf(
          ["/FT/Tx/T(cafe)/V<FEFF00630061006600E9>/Rect[20 50 180 80]"],
          {
            winAnsi: true,
          },
        ),
      );
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/ready to download/);
      const text = await qdfText(await lastPdf());
      // "café" in WinAnsi: é is 0xE9, written as hex or an octal escape.
      expect(text).toMatch(/<636166e9> Tj|\(caf\\351\) Tj/i);
      expect(text).not.toMatch(/\(caf\?\) Tj/);
    },
    RUN_TIMEOUT,
  );

  it(
    "reports a comment it had no appearance to draw",
    async () => {
      await open("/tools/pdf/flatten");
      await setFile(
        "notes.pdf",
        makeFieldsPdf([], {
          annotations: [
            "/Subtype/Text/Contents(COMMENT)/Rect[20 200 40 220]/F 4",
            "/Subtype/Text/Contents(HIDDEN)/Rect[60 200 80 220]/F 2",
            "/Subtype/Link/Rect[100 200 120 220]/A<</S/URI/URI(https://example.com)>>",
          ],
        }),
      );
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/ready to download/);
      // The hidden comment and the link are not counted.
      expect(await liveText()).toMatch(
        /1 comment or other annotation has no saved appearance to draw/,
      );
    },
    RUN_TIMEOUT,
  );

  it(
    "says so when a PDF has no form fields",
    async () => {
      await open("/tools/pdf/flatten");
      await setFile("plain.pdf", makePdf("F", 1));
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/had no form fields/);
    },
    RUN_TIMEOUT,
  );
});
