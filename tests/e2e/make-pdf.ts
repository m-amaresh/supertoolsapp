/**
 * Builds a real PDF in memory, for the tests that drive the actual qpdf engine.
 *
 * Generating one beats checking a binary into the repo: the page count and the
 * text on each page are visible in the calling test, so an assertion about
 * either can be read without opening a file in a viewer.
 *
 * Extracted from `pdf-merge.test.ts` when the encryption suite needed the same
 * builder. A second hand-written copy of an xref table is a second chance to
 * get the byte offsets subtly wrong, and a PDF that is merely *almost* valid
 * turns an engine failure into a fixture failure — which is the confusing kind.
 *
 * Unrelated to `fixtures.ts` next door, despite both once carrying the word:
 * that one holds the text typed into each tool's UI to drive it to a result.
 */

/** Minimal but valid PDF with a correct xref table, so qpdf reads it clean. */
export function makePdf(label: string, pageCount: number): Buffer {
  const objects: string[] = [];
  const pageNumbers: number[] = [];
  const streams: [number, number, string][] = [];

  let next = 3;
  for (let i = 0; i < pageCount; i += 1) {
    const contentNumber = next++;
    const pageNumber = next++;
    pageNumbers.push(pageNumber);
    streams.push([contentNumber, pageNumber, `${label}${i + 1}`]);
  }
  const fontNumber = next++;

  objects[1] = "<</Type/Catalog/Pages 2 0 R>>";
  objects[2] = `<</Type/Pages/Kids[${pageNumbers
    .map((n) => `${n} 0 R`)
    .join(" ")}]/Count ${pageCount}>>`;
  for (const [contentNumber, pageNumber, text] of streams) {
    const stream = `BT /F1 24 Tf 20 100 Td (${text}) Tj ET\n`;
    objects[contentNumber] =
      `<</Length ${stream.length}>>\nstream\n${stream}endstream`;
    objects[pageNumber] =
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents ${contentNumber} 0 R/Resources<</Font<</F1 ${fontNumber} 0 R>>>>>>`;
  }
  objects[fontNumber] = "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>";

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let i = 1; i < next; i += 1) {
    offsets[i] = body.length;
    body += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefStart = body.length;
  body += `xref\n0 ${next}\n0000000000 65535 f \n`;
  for (let i = 1; i < next; i += 1) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer<</Size ${next}/Root 1 0 R>>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(body, "latin1");
}

/**
 * A PDF with an Info dictionary — standard keys, a /ModDate (which qpdf's
 * --remove-info alone keeps) and a custom key — an XMP packet, and a page
 * already at 90.
 */
export function makeTaggedPdf(withAuxiliaryInfo = false): Uint8Array {
  // A real (if small) XMP packet, so pdf.js parses it as a reader would.
  const xmp =
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
    '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">' +
    "<dc:creator><rdf:Seq><rdf:li>Jane Doe</rdf:li></rdf:Seq></dc:creator>" +
    "<xmp:CreatorTool>Word</xmp:CreatorTool>" +
    "</rdf:Description></rdf:RDF></x:xmpmeta>";
  const objects = [
    "<</Type/Catalog/Pages 2 0 R/Metadata 6 0 R>>",
    "<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 300]/Rotate 90>>",
    "<</Author(Jane Doe)/Creator(Word)/Producer(Acrobat)/Title(Secret plan)/ModDate(D:20240315093000Z)/Department(Legal)>>",
    `<</Type/Metadata/Subtype/XML/Length ${xmp.length}>>\nstream\n${xmp}\nendstream`,
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  const auxiliary = withAuxiliaryInfo ? "/Auxiliary<</Info 3 0 R>>" : "";
  body += `trailer<<${auxiliary}/Size ${objects.length + 1}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, "latin1"));
}

/**
 * One page of Japanese text in a non-embedded font with the predefined
 * 90ms-RKSJ-H CMap. pdf.js cannot map its codes to glyphs without fetching
 * that CMap, and without it the text silently does not draw.
 */
export function makeCjkPdf(): Buffer {
  // Shift-JIS for あいう.
  const content = "BT /F1 48 Tf 20 100 Td <82A082A282A4> Tj ET\n";
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${content.length}>>\nstream\n${content}endstream`,
    "<</Type/Font/Subtype/Type0/BaseFont/MS-Mincho/Encoding/90ms-RKSJ-H/DescendantFonts[6 0 R]>>",
    "<</Type/Font/Subtype/CIDFontType0/BaseFont/MS-Mincho/CIDSystemInfo<</Registry(Adobe)/Ordering(Japan1)/Supplement 2>>/FontDescriptor 7 0 R>>",
    "<</Type/FontDescriptor/FontName/MS-Mincho/Flags 4/FontBBox[0 -141 1000 859]/ItalicAngle 0/Ascent 859/Descent -141/CapHeight 700/StemV 80>>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

/** Write numbered objects (1-based) into a PDF with a correct xref table. */
function assemble(objects: string[]): Buffer {
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

const FIELD_KINDS = {
  text: (value: string) => `/FT/Tx/V(${value})/Rect[20 50 180 80]`,
  "multi-select": (value: string) =>
    `/FT/Ch/Ff 2097152/Opt[(${value})(OTHER)]/V[(${value})(OTHER)]/I[0 1]/Rect[20 50 180 110]`,
  checkbox: () => "/FT/Btn/V/Yes/AS/Yes/Rect[20 50 40 70]",
};

const APPEARANCES: Record<string, string> = {
  true: "/AP<</N 7 0 R>>",
  false: "",
  empty: "/AP<<>>",
  dangling: "/AP<</N 99 0 R>>",
};

/**
 * One page with one filled text field whose value is `value`.
 *
 * - `appearance`: the widget carries an /AP stream drawing the value, as a
 *   viewer writes when someone fills the form. Without it, the value exists
 *   only in /V — the case the flattener has to draw itself.
 * - `indirectForm`: the /AcroForm dictionary is its own object rather than
 *   inline in the catalog; the flattener's update must handle both.
 * - `needAppearances`: the form already asks viewers to draw fields.
 * - `appearance: "empty" | "dangling"`: an /AP that draws nothing, empty or
 *   pointing at an object the file does not have.
 * - `kind`: a multi-select list with two items chosen (its value is an
 *   array), or a ticked checkbox saved without any appearance.
 */
export function makeFormPdf({
  value = "FIELDVALUE",
  appearance = false,
  indirectForm = false,
  needAppearances = false,
  kind = "text",
}: {
  value?: string;
  appearance?: boolean | "empty" | "dangling";
  indirectForm?: boolean;
  needAppearances?: boolean;
  kind?: "text" | "multi-select" | "checkbox";
} = {}): Buffer {
  const page = "BT /F1 12 Tf 20 150 Td (Form page) Tj ET\n";
  const drawn = `/Tx BMC BT /Helv 12 Tf 2 8 Td (${value}) Tj ET EMC\n`;
  const form = `<<${needAppearances ? "/NeedAppearances true" : ""}/Fields[5 0 R]/DA(/Helv 12 Tf 0 g)/DR<</Font<</Helv 6 0 R>>>>>>`;
  const objects = [
    `<</Type/Catalog/Pages 2 0 R/AcroForm ${indirectForm ? "8 0 R" : form}>>`,
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Annots[5 0 R]/Resources<</Font<</F1 6 0 R>>>>>>",
    `<</Length ${page.length}>>\nstream\n${page}endstream`,
    `<</Type/Annot/Subtype/Widget${FIELD_KINDS[kind](value)}/T(name)/F 4/P 3 0 R/DA(/Helv 12 Tf 0 g)${APPEARANCES[String(appearance)]}>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    `<</Type/XObject/Subtype/Form/BBox[0 0 160 30]/Resources<</Font<</Helv 6 0 R>>>>/Length ${drawn.length}>>\nstream\n${drawn}endstream`,
    form,
  ];
  return assemble(objects);
}

/** Pages that carry only vector shapes and no text, like a scan would. */
export function makeTextlessPdf(pageCount: number): Buffer {
  const content = "0 0 1 rg 20 20 160 160 re f\n";
  const kids = Array.from({ length: pageCount }, (_, i) => `${4 + i} 0 R`);
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    `<</Type/Pages/Kids[${kids.join(" ")}]/Count ${pageCount}>>`,
    `<</Length ${content.length}>>\nstream\n${content}endstream`,
    ...kids.map(
      () => "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 3 0 R>>",
    ),
  ];
  return assemble(objects);
}

/**
 * Three labelled pages of different shapes: portrait, landscape, and a
 * portrait page rotated 90° (so it is displayed landscape). Stamps must
 * follow each page's displayed size and orientation.
 */
export function makeMixedPdf(): Buffer {
  const label = (text: string) => {
    const content = `BT /F1 12 Tf 20 20 Td (${text}) Tj ET\n`;
    return `<</Length ${content.length}>>\nstream\n${content}endstream`;
  };
  return assemble([
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R 4 0 R 5 0 R]/Count 3>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 6 0 R/Resources<</Font<</F1 9 0 R>>>>>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 7 0 R/Resources<</Font<</F1 9 0 R>>>>>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Rotate 90/Contents 8 0 R/Resources<</Font<</F1 9 0 R>>>>>>",
    label("M1"),
    label("M2"),
    label("M3"),
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ]);
}

/**
 * Four pages whose visible box is not the MediaBox: a CropBox off centre,
 * and on two pages a TrimBox inside it, at rotations 0, 90, 180 and 270.
 * Each page draws "ORIG<n>" near the top right of its CropBox. Stamping
 * through qpdf's --overlay moved that text off the page; a correct stamp
 * leaves it where it was.
 */
export function makeBoxedPdf(): Buffer {
  const pages = [0, 90, 180, 270].map((rotate, index) => {
    const trim = index % 2 === 1 ? "/TrimBox[100 100 200 300]" : "";
    return `<</Type/Page/Parent 2 0 R/MediaBox[0 0 500 600]/CropBox[40 60 340 460]${trim}/Rotate ${rotate}/Contents ${7 + index} 0 R/Resources<</Font<</F1 11 0 R>>>>>>`;
  });
  const label = (text: string) => {
    const content = `BT /F1 12 Tf 280 420 Td (${text}) Tj ET\n`;
    return `<</Length ${content.length}>>\nstream\n${content}endstream`;
  };
  return assemble([
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R 4 0 R 5 0 R 6 0 R]/Count 4>>",
    ...pages,
    label("ORIG1"),
    label("ORIG2"),
    label("ORIG3"),
    label("ORIG4"),
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ]);
}

/** qpdf repairs a second occurrence of a page by copying it. */
export function makeRepeatedPagePdf(): Buffer {
  return assemble([
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R 3 0 R]/Count 2>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>",
  ]);
}

/** One page with `count` filled text fields, none with an appearance. */
export function makeLargeFormPdf(count: number): Buffer {
  const first = 5;
  const refs = Array.from({ length: count }, (_, i) => `${first + i} 0 R`);
  const widgets = Array.from(
    { length: count },
    (_, i) =>
      `<</Type/Annot/Subtype/Widget/FT/Tx/T(f${i})/V(V${i})/Rect[10 ${10 + (i % 50) * 15} 200 ${22 + (i % 50) * 15}]/F 4/P 3 0 R/DA(/Helv 8 Tf 0 g)>>`,
  );
  return assemble([
    `<</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[${refs.join(" ")}]/DA(/Helv 8 Tf 0 g)/DR<</Font<</Helv 4 0 R>>>>>>>>`,
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Annots[${refs.join(" ")}]>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ...widgets,
  ]);
}

/**
 * One page carrying the given widgets and annotations, written as dictionary
 * bodies, for flatten cases the single-field builder cannot express.
 *
 * Objects a body can point at: `5 0 R`, an appearance drawing (GOODVALUE)
 * with a box; `7 0 R`, a zero-length appearance stream that still has a
 * box. The form's font is `/Helv`, WinAnsi-encoded when `winAnsi` is set.
 * Every widget gets `/Type/Annot/Subtype/Widget`, a page link and the form's
 * /DA; annotations get `/Type/Annot` and the page link.
 */
export function makeFieldsPdf(
  widgets: string[],
  {
    annotations = [],
    winAnsi = false,
    extraObjects = [],
    pageType = "/Type/Page",
    appearanceFont = "6 0 R",
    fontSize = 12,
    baseFont = "Helvetica",
    needAppearances = false,
  }: {
    annotations?: string[];
    winAnsi?: boolean;
    extraObjects?: string[];
    pageType?: string;
    appearanceFont?: string;
    fontSize?: number;
    baseFont?: string;
    needAppearances?: boolean;
  } = {},
): Buffer {
  const page = "BT /F1 12 Tf 20 250 Td (Form page) Tj ET\n";
  const good = "/Tx BMC BT /Helv 12 Tf 2 8 Td (GOODVALUE) Tj ET EMC\n";
  const first = 8;
  const widgetRefs = widgets.map((_, i) => `${first + i} 0 R`);
  const annotationRefs = annotations.map(
    (_, i) => `${first + widgets.length + i} 0 R`,
  );
  const font = `<</Type/Font/Subtype/Type1/BaseFont/${baseFont}${winAnsi ? "/Encoding/WinAnsiEncoding" : ""}>>`;
  return assemble([
    `<</Type/Catalog/Pages 2 0 R/AcroForm<<${needAppearances ? "/NeedAppearances true" : ""}/Fields[${widgetRefs.join(" ")}]/DA(/Helv 12 Tf 0 g)/DR<</Font<</Helv 6 0 R>>>>>>>>`,
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    `<<${pageType}/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Annots[${[...widgetRefs, ...annotationRefs].join(" ")}]/Resources<</Font<</F1 6 0 R>>>>>>`,
    `<</Length ${page.length}>>\nstream\n${page}endstream`,
    `<</Type/XObject/Subtype/Form/BBox[0 0 160 30]/Resources<</Font<</Helv ${appearanceFont}>>>>/Length ${good.length}>>\nstream\n${good}endstream`,
    font,
    "<</Type/XObject/Subtype/Form/BBox[0 0 160 30]/Length 0>>\nstream\n\nendstream",
    ...widgets.map(
      (body) =>
        `<</Type/Annot/Subtype/Widget/P 3 0 R/F 4/DA(/Helv ${fontSize} Tf 0 g)${body}>>`,
    ),
    ...annotations.map((body) => `<</Type/Annot/P 3 0 R${body}>>`),
    ...extraObjects,
  ]);
}

/**
 * One checkbox field, "opt", placed twice with different on-states (/Opt1
 * and /Opt2), as Acrobat saves a pair of boxes that share a name. /Opt1 is
 * ticked, so the second widget is legitimately Off.
 */
export function makeCheckboxPairPdf(radio = false): Buffer {
  const repeatedType = radio ? "/FT/Btn" : "";
  const states = (on: string) => `/AP<</N<</${on} 5 0 R/Off 5 0 R>>>>`;
  return assemble([
    "<</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[7 0 R]/DA(/Helv 12 Tf 0 g)/DR<</Font<</Helv 6 0 R>>>>>>>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Annots[8 0 R 9 0 R]>>",
    "<</Length 0>>\nstream\n\nendstream",
    "<</Type/XObject/Subtype/Form/BBox[0 0 20 20]/Length 10>>\nstream\n0 0 1 rg f\nendstream",
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    `<</T(opt)/FT/Btn${radio ? "/Ff 32768" : ""}/V/Opt1/Kids[8 0 R 9 0 R]>>`,
    `<</Type/Annot/Subtype/Widget${repeatedType}/Parent 7 0 R/AS/Opt1/Rect[20 50 40 70]/P 3 0 R/F 4${states("Opt1")}>>`,
    `<</Type/Annot/Subtype/Widget${repeatedType}/Parent 7 0 R/AS/Off/Rect[60 50 80 70]/P 3 0 R/F 4${states("Opt2")}>>`,
  ]);
}
