import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  makeCheckboxPairPdf,
  makeFieldsPdf,
  makeFormPdf,
  makeLargeFormPdf,
  makePdf,
  makeRepeatedPagePdf,
} from "./make-pdf";
import { runQpdf, visibleText } from "./pdf-helpers";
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
        // A Tj can hold the whole string while the appearance clips it.
        // The fixture has a 160 x 30 widget at (20,50) on a 200pt page.
        const [display] = await visibleText(pdf);
        const value = display.items.find((item) => item.str === "FIELDVALUE");
        if (!value) throw new Error("Flattened field is missing");
        expect(value.visible).toBe(true);
        expect(value.x).toBeGreaterThanOrEqual(20);
        expect(value.x + value.advance).toBeLessThanOrEqual(180);
        expect(value.y).toBeGreaterThan(120);
        expect(value.y).toBeLessThan(150);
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

  async function flatten(pdf: Buffer) {
    await open("/tools/pdf/flatten");
    await setFile("test.pdf", pdf);
    await page.getByRole("button", { name: "Flatten PDF" }).click();
    await waitForLive(
      /ready to download|cannot be flattened|could not flatten/,
    );
    expect(await liveText()).toMatch(/ready to download/);
    return lastPdf();
  }

  it("lets qpdf repair a repeated page without a form", async () => {
    expect(
      await visibleText(await flatten(makeRepeatedPagePdf())),
    ).toHaveLength(2);
  });
  it("accepts radio widgets that repeat their parent field type", async () => {
    const text = await qdfText(await flatten(makeCheckboxPairPdf(true)));
    expect(text).not.toContain("/Widget");
    expect(text.match(/\/Fxo\d+ Do/g)).toHaveLength(2);
  });
  it("keeps saved appearances even when signature and text values dangle", async () => {
    const pdf = await flatten(
      makeFieldsPdf([
        "/FT/Sig/T(sig)/V 99 0 R/Rect[20 50 180 80]/AP<</N 5 0 R>>",
        "/FT/Tx/T(text)/V 98 0 R/Rect[20 100 180 130]/AP<</N 5 0 R>>",
      ]),
    );
    const [display] = await visibleText(pdf);
    expect(
      display.items.filter((item) => item.str === "GOODVALUE" && item.visible),
    ).toHaveLength(2);
  });

  for (const baseFont of [
    "Times-Roman",
    "Times-BoldItalic",
    "Helvetica-Bold",
    "Courier-Oblique",
    "Courier-BoldOblique",
  ]) {
    it(`fits 12 characters in 100 points with ${baseFont}`, async () => {
      const pdf = await flatten(
        makeFieldsPdf(["/FT/Tx/T(code)/V(123456789012)/Rect[20 50 120 80]"], {
          fontSize: 10,
          baseFont,
        }),
      );
      const [display] = await visibleText(pdf);
      const digits = display.items.find((item) => item.str === "123456789012");
      if (!digits) throw new Error("Missing digits");
      expect(digits.x + digits.advance).toBeLessThanOrEqual(120);
    });
  }
  it("checks qpdf's actual auto-size fallback before applying the height guard", async () => {
    const input = makeFieldsPdf(["/FT/Tx/T(short)/V(A)/Rect[20 50 180 56]"], {
      fontSize: 0,
      needAppearances: true,
    });
    const run = await runQpdf({ "in.pdf": input }, [
      "--generate-appearances",
      "--flatten-annotations=all",
      "--",
      "in.pdf",
      "out.pdf",
    ]);
    if (!run.out) throw new Error(run.output);
    expect(await qdfText(run.out)).toMatch(/\/Helv 11 Tf[^\n]*\n1 -1\.4 Td/);
  });
  const ticked = "/FT/Btn/T(agree)/V/Yes/AS/Yes/Rect[20 50 40 70]";
  const off = "/FT/Btn/V/Off/AS/Off/Rect[20 10 180 40]/AP<</N<</Off 5 0 R>>>>";
  const on = "/FT/Btn/V/Yes/AS/Yes/Rect[20 50 180 80]/AP<</N<</Yes 5 0 R>>>>";
  for (const [label, widgets, extra = []] of [
    ["an empty value on an unchecked box", [off.replace("/V/Off", "/V()")]],
    ["independent unnamed checkboxes", [off, on]],
    [
      "a referenced button state",
      [on.replace("/AS/Yes", "/AS 9 0 R")],
      ["/Yes"],
    ],
    ["a string-valued selection", [on.replace("/V/Yes", "/V(Yes)")]],
  ] as const) {
    it(
      label,
      async () => {
        await open("/tools/pdf/flatten");
        await setFile(
          "buttons.pdf",
          makeFieldsPdf([...widgets], { extraObjects: [...extra] }),
        );
        await page.getByRole("button", { name: "Flatten PDF" }).click();
        await waitForLive(/ready to download|cannot be flattened/);
        expect(await liveText()).toMatch(/ready to download/);
        const text = await qdfText(await lastPdf());
        expect(text).not.toContain("/Widget");
        expect(text.match(/\/Fxo\d+ Do/g)).toHaveLength(widgets.length);
      },
      RUN_TIMEOUT,
    );
  }
  const refusals: [string, Buffer, RegExp][] = [
    [
      "a nonnumeric field rectangle",
      makeFieldsPdf(["/FT/Tx/T(bad)/V(A)/Rect[20 null 180 80]"]),
      /“bad” would risk cutting off/,
    ],
    [
      "an auto-sized field shorter than qpdf's text",
      makeFieldsPdf(["/FT/Tx/T(short)/V(A)/Rect[20 50 180 56]"], {
        fontSize: 0,
      }),
      /“short” would risk cutting off/,
    ],
    [
      "an unnamed field whose missing tick another field cannot supply",
      makeFieldsPdf([on, "/FT/Btn/V/Yes/AS/Off/Rect[20 10 180 40]"]),
      /An unnamed field may lose its selection/,
    ],
    [
      "a hidden annotation on an indirectly typed page",
      makeFieldsPdf([], {
        annotations: ["/Subtype/Stamp/F 32/Rect[20 50 180 80]/AP<</N 5 0 R>>"],
        pageType: "/Type 9 0 R",
        extraObjects: ["/Page"],
      }),
      /hidden from screen view/,
    ],
    [
      "an indirect unsupported value",
      makeFieldsPdf(["/FT/Tx/T(city)/V 9 0 R/Rect[20 50 180 80]"], {
        extraObjects: ["(caf\xe9)"],
      }),
      /“city” holds characters/,
    ],
    [
      "an indirect multi-selection",
      makeFieldsPdf(
        [
          "/FT/Ch/T(items)/Ff 2097152/Opt[(A)(B)]/V 9 0 R/I[0 1]/Rect[20 50 180 80]",
        ],
        { extraObjects: ["[(A)(B)]"] },
      ),
      /“items” is a list with several/,
    ],
    [
      "an unselected list with unsupported options",
      makeFieldsPdf([
        "/FT/Ch/T(options)/Opt[(Test)(caf\xe9)]/Rect[20 50 180 140]",
      ]),
      /“options” holds characters/,
    ],
    [
      "an appearance that overrides the form font",
      makeFieldsPdf(
        [
          "/FT/Tx/T(local)/V(caf\xe9)/Rect[20 50 180 80]/AP<</N 5 0 R>>",
          "/FT/Tx/T(blank)/Rect[20 10 180 40]",
        ],
        {
          winAnsi: true,
          appearanceFont: "10 0 R",
          extraObjects: ["<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"],
        },
      ),
      /“local” holds characters/,
    ],
    [
      "auto-sized text wider than its appearance",
      makeFieldsPdf(
        [
          "/FT/Tx/T(email)/V(John.Smith@longcompanyname.com)/Rect[20 50 180 80]",
        ],
        { fontSize: 0 },
      ),
      /“email” would risk cutting off/,
    ],
    [
      "a checkbox selected without a state",
      makeFieldsPdf(["/FT/Btn/T(agree)/V/Yes/AP<<>>/Rect[20 50 40 70]"]),
      /“agree” may lose its selection/,
    ],
    [
      "a checkbox whose state contradicts its value",
      makeFieldsPdf(["/FT/Btn/T(agree)/V/Yes/AS/Off/AP<<>>/Rect[20 50 40 70]"]),
      /“agree” may lose its selection/,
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
      /hidden from screen view/,
    ],
    [
      "a ticked box saved without an appearance",
      makeFormPdf({ kind: "checkbox" }),
      /“name” may lose its selection/,
    ],
    [
      "a ticked box whose appearance dictionary is empty",
      makeFieldsPdf([`${ticked}/AP<<>>`]),
      /“agree” may lose its selection/,
    ],
    [
      "a ticked box whose appearance points at a missing object",
      makeFieldsPdf([`${ticked}/AP<</N<</Yes 99 0 R>>>>`]),
      /“agree” may lose its selection/,
    ],
    [
      "a ticked box whose appearance for its state is empty",
      makeFieldsPdf([`${ticked}/AP<</N<</Yes 7 0 R/Off 5 0 R>>>>`]),
      /“agree” may lose its selection/,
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
    "uses a local WinAnsi font even when the form default is standard",
    async () => {
      await open("/tools/pdf/flatten");
      await setFile(
        "local.pdf",
        makeFieldsPdf(
          [
            "/FT/Tx/T(local)/V(caf\xe9)/Rect[20 50 180 80]/AP<</N 5 0 R>>",
            "/FT/Tx/T(blank)/Rect[20 10 180 40]",
          ],
          {
            appearanceFont: "10 0 R",
            extraObjects: [
              "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>",
            ],
          },
        ),
      );
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/ready to download|cannot be flattened/);
      expect(await liveText()).toMatch(/ready to download/);
      const [display] = await visibleText(await lastPdf());
      expect(
        display.items.some((item) => item.str === "café" && item.visible),
      ).toBe(true);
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
