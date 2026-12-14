// Serve qpdf as a same-origin static asset: its worker needs a path-scoped
// 'wasm-unsafe-eval' CSP, and bundling its Emscripten glue would require Node
// built-in stubs. dev and build invoke this script explicitly because pnpm
// does not run pre/post scripts by default.

import { copyFileSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  STANDARD_FONT_WIDTHS,
  WIN_ANSI_EXTRA,
} = require("../src/lib/pdf-stamp-metrics.ts");
const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const gluePath = require.resolve("@neslinesli93/qpdf-wasm");
const sources = {
  "qpdf.js": gluePath,
  "qpdf.wasm": gluePath.replace(/qpdf\.js$/, "qpdf.wasm"),
};

const destinationDir = join(projectRoot, "public", "pdf");
mkdirSync(destinationDir, { recursive: true });

// Classic workers cannot import TypeScript. Share the stamp metrics with
// flatten without bundling qpdf or duplicating the tables.
writeFileSync(
  join(destinationDir, "qpdf-fonts.js"),
  `self.pdfFonts = ${JSON.stringify({ widths: STANDARD_FONT_WIDTHS, extra: WIN_ANSI_EXTRA })};\n`,
);

for (const [name, source] of Object.entries(sources)) {
  try {
    statSync(source);
  } catch {
    console.error(
      `[qpdf-wasm] Could not find ${source}. Run "pnpm install" and try again.`,
    );
    process.exit(1);
  }

  const destination = join(destinationDir, name);
  copyFileSync(source, destination);
  const { size } = statSync(destination);
  console.log(
    `[qpdf-wasm] Copied ${name} to public/pdf/ (${(size / 1024).toFixed(0)} KB)`,
  );
}
