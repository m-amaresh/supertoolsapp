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
