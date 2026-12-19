# Architecture

This page records **why** SuperTools is built the way it is. The rules
themselves, as a checklist, are in the [Agent Guide](agent-guide.md); the
project map is in its [section 2](agent-guide.md#2-project-map) and the hooks
API in the [Technical Reference](technical-reference.md#shared-hooks).

## Core Decisions

- **Browser-first processing.** Every payload transformation runs on the
  client. That is the privacy position ([Privacy](privacy.md)) and it keeps
  tools fast and dependency-light: there is no backend to scale, secure or
  trust.
- **Logic below the page.** Tool logic lives in framework-independent modules
  in `src/lib`, tested directly; pages only hold state and render the shared
  scaffold. When a page grows logic, it moves down.
- **One registry.** Names, categories, order and icons live in
  `src/lib/tools.ts`, and the sidebar, directory, category hubs, sitemap,
  search, analytics allowlist, headings and structured data all derive from
  it, so they cannot disagree.
- **Defensive limits.** Heavy work has guardrails and says so. A tool degrades
  honestly instead of freezing the tab.
- **SEO by convention.** Metadata, keywords, FAQ copy, canonicals, sitemap
  dates and structured data are generated from shared helpers, never
  hand-authored per route ([Technical Reference](technical-reference.md#seo-and-indexing)).
- **Static pages, so the CSP allows inline scripts.** Every page is
  prerendered and served as a static file, which keeps the site fast and
  cheap to host. Next.js writes inline scripts into each page (React page
  data, its bootstrap, the theme and consent scripts), so `script-src` keeps
  `'unsafe-inline'`. A nonce-based CSP would remove it but makes every page
  render per request; the owner chose static pages (2026-12-19). Next's
  experimental SRI (`experimental.sri`) keeps pages static but hashes only
  script files: a trial build without `'unsafe-inline'` blocked 19 inline
  scripts and the tools stopped working (Next 16.5.1). The protection that
  matters is that no code injects raw HTML (`source-conventions.test.ts`);
  the rest of the policy stays strict (no inline handlers, scripts and
  connections from this origin and Google Analytics only, no framing).
  Revisit if Next can hash its own inline scripts for static pages.
- **Narrow scope.** No accounts, sync, backend processing or generic CMS
  ([Tool Catalog](tool-catalog.md#non-goals)). Keeping the scope narrow is
  part of how the app stays understandable.

## Tool UI Rules

The scaffold gives every tool the same slots — options bar, status stack, body, and within the body a header row per field and a run row. That is not enough on its own: the same slot came to mean different things on different pages, so learning one tool did not transfer to the next. These seven rules fix the meaning of each slot.

Every tool reads top to bottom in one order:

> options bar → input (header: label · Upload / Load sample / Clear / Paste) → run row → output (header: label · Swap / Download / Copy)

[`ToolFields`](../src/components/tool/ToolFields.tsx) makes that the easy path: `ToolFieldHeader` for each field's label row, `ToolAction` and `UploadAction` for the buttons in it, `InputActions` for the standard input set in a fixed order, `ToolActions` for the run row and `ToolEmptyState` for an output with nothing in it yet. There is no toolbar: a bar of buttons above the options did not say which field a button acted on.

Use `ToolValueRow` for a label, a copyable result and its Copy button. On phones the value gets the full width of the row. Color, CIDR and Number Base use this component.

These rules were chosen after a UI/UX audit of the tool pages, which found the same visual slot meaning different things on different pages. This section is the decision rather than the argument: when adding or changing a tool, follow it here.

Each rule notes where the codebase does not yet conform. Those lists are the remaining remediation work, not permission to add more.

### 1. When a tool computes

**A tool computes live unless the work is expensive, destructive, or needs a credential.**

- **Live tools have no action button.** Output updates as the user types, debounced.
- **Manual tools have exactly one filled `variant="default"` button**, labelled with the verb it performs, in a `ToolActions` row placed after the last field it reads and before the output. Where a mode turns a field into output — the signature in `rsa`'s and `jwt-verify`'s sign modes — the row moves above that field. `ml-kem-key-exchange` is a sequence: its one button advances the exchange (Generate Alice's Keys, Bob Encapsulates, Alice Decapsulates, New Exchange), so its run row sits above the timeline it builds, with `Run All Steps` and `Start Over` as ghost actions beside it.
- A button that recomputes what is already on screen is a lie about how the tool works. Do not add one.

Manual tools, each with a stated reason: `aes` and `rsa` (key derivation is expensive), `pdf-unlock` and `pdf-encrypt` (WASM plus a password) and `pdf-merge` and `pdf-split` (WASM over several files), `pdf-compress`, `pdf-rotate` and `pdf-metadata` (WASM over a whole document), `pdf-to-image` and `pdf-from-images` (render or encode every page), `pdf-organize`, `pdf-flatten`, `pdf-page-numbers` and `pdf-watermark` (WASM over a whole document), `pdf-to-text` and `pdf-compare` (read every page of one or two documents), `tls-cert` (parses a certificate chain on demand), `jwt-verify` (needs a secret or key), `ml-kem-encapsulation` (needs a key, and each encapsulation is random), `ml-kem-key-exchange` (each step is a move the user makes, and keys are random), `sign-verify` (needs a key, and SLH-DSA signing takes seconds), `x-wing` (needs a key, and each encapsulation is random), `acvp-validator` (reads and compares files of tens of megabytes), `password`, `uuid`, `lorem`, `ml-kem-keygen` and `ml-dsa-keygen` (generators — re-running is the point), `diff` (expensive on large inputs). Everything else is live. `totp` is live although it takes a secret: its code changes every period (30 or 60 seconds), so a Generate button would only add a click; the secret is still never stored or sent.

_Conforming._ No live tool carries a filled button that recomputes what is already on screen. `timestamp`'s `Use now` is a ghost input action that fills the input. `qrcode`'s `SVG` and `PNG` buttons export files rather than recomputing, and sit on the code's header once a code exists.

### 2. Where output goes

**Split when the tool turns one text into another; stacked when the output is a set of values.**

Split (`md:grid-cols-2` on `ToolBody`) suits one editor in, one editor out — `json`, `yaml`, `xml`, `csv`, `sql`, `json-to-ts`, `lines`, `diff`, `escape` and the paired encoders `base64`, `base32`, `base58`, `hex` and `url`. Stacked suits several results the user picks from — hashes, checksums, case conversion, CIDR details. Split layouts collapse to stacked below `md`.

In a split layout the output's header is always rendered, so it does not move when a result appears; an empty output is covered by `ToolEmptyState overlay` and its read-only field leaves the tab order (`tabIndex={output ? undefined : -1}`). Editors start at `min-h-40` on phones and grow with their content, so a one-line input leaves the output and its `Copy` on the first screen.

_Conforming._ Every tool listed above.

### 3. Where field actions go

**An action belongs in the label row of the field it acts on, and acts on that field only.** `Upload`, `Load sample`, `Clear` and `Paste` sit on the input; `Swap`, `Use as input`, `Download` and `Copy` sit on the output. `Clear` empties its own field and whatever was computed from it — never a neighbouring field such as a key or passphrase — and returns focus to the field. JWT sample loading replaces several inputs together and indicates its scope in the run row. A reset of several input fields says so in its label (`Clear both`) and sits in the run row, where its scope is plain. A generator's reset of its own output sits in the output's header instead, beside `Copy`, as UUID's `Clear` does; the ML-KEM key generator's `Clear both` sits on the public key's header and clears both keys. Paste goes through the same update as typing.

A `Copy` away from its field does not say what it will put on the clipboard. That is already ambiguous on pages with more than one copyable region — `cron`, `cidr` and `url-parser` each have several — and it is ambiguous by construction, not by accident.

_Conforming._ Every tool follows this; there is no toolbar left to drift back to. Where a tool has several copyable regions, each row owns its own `Copy` and the "copy all" sits in the results header — `hash` shows the pattern for both its digest and HMAC blocks. `tests/e2e/filled-state-desktop.test.ts` fails the build if two `Copy` buttons appear in one row.

### 4. When a result goes stale

**A result stays tied to the inputs that produced it.** A verdict — RSA's "signature valid" — is hidden as soon as any input changes. A result worth keeping — generated passwords, AES output, a signature, parsed certificates — stays copyable with a `ToolOutdatedNote` under its header, and keeps its own metadata (a password batch keeps the strength it was generated with). AES keeps the operation that produced its output. RSA keeps verification edits separate from the generated signature. During the hash debounce the last digest rows stay visible with an update notice and disabled copy buttons. Verification edits clear the live verdict as well as the visible one.

### 5. What a field is called

**A field's label states what it holds in the current mode; an output label names the type produced, not the operation.**

The pattern is `<what it holds> to <what happens to it>` — `Text to Encode`, `Base64 to Decode`. If a tool has a direction toggle, its labels change with it, including the options-bar label: in decode mode `Input Encoding` becomes `Output Encoding`, because the encoding then describes the result rather than the source.

The full convention is already correct in `base64`, `base32`, `hex` and `url`. Extend it; do not invent a second one.

_Conforming._ `escape`'s input and `csv`'s output — the only two labels genuinely fixed beside a direction toggle — now track the mode, and `yaml`, `aes`, `base58`, `rsa`, `hash` and `crc32` were rephrased onto the convention.

### 6. What an empty state says

**Two sentence shapes, one per interaction model, so the empty state teaches which kind of tool this is.**

- Live tools end with **"as you type"** — `Encoded output appears here as you type`.
- Manual tools name their button — `Click Generate to create UUIDs`.

"as you type" is the only place a live tool tells the user it is live. Never instruct a click that is not required.

_Conforming._ CSV and TSV use the same empty overlay as the other split tools. Empty outputs leave the tab order until a result is available.

### 7. Where settings live

**Mode, direction and format are settings, and settings live in the options bar.** Settings a user changes on most visits — the mode, a generator's length and count, a timezone — go in `ToolOptionsBar`'s `primary` slot, which stays visible on phones. Only settings people usually leave at their defaults fold behind "Options" there.

A mutually-exclusive choice is always a `SegmentedControl`, never two buttons — it gets `role="radio"` semantics and arrow-key navigation for free. Putting a mode toggle beside the action it modifies also produces the same word twice in one row, once as a setting and once as an action, distinguishable only by button styling.

_Conforming._ Every mode, direction and view toggle now sits in the options bar. The layout tests check that every control fits a 375px card with the options opened; `ToolbarGroup` wraps its label above its control rather than running past the card.

### Accessibility invariants

These are settled and enforced; do not regress them.

- Every tool renders a [`ToolLiveRegion`](../src/components/tool/ToolScaffold.tsx) announcing its result. Live tools debounce it with `useAnnouncement`; manual tools push to it with `useAnnouncer`, which alternates a zero-width space so repeating an identical result still announces. The form-based PDF tools (`pdf-unlock`, `pdf-encrypt`, `pdf-split`, `pdf-compress`, `pdf-rotate`, `pdf-to-image`, `pdf-from-images`, `pdf-metadata`, `pdf-organize`, `pdf-flatten`, `pdf-page-numbers`, `pdf-watermark`, `pdf-to-text`, `pdf-compare`) are the exception: each run moves through distinct states (working, failed, done), so they derive the message from run state, and their action submits a real `<form>`, so Enter runs it without `useRunShortcut`.
- A success `AlertBox` on a tool with a live region takes `role="presentation"`, or the outcome is announced twice.
- `ToolbarSelect` takes an `id` matched by the surrounding `ToolbarGroup`'s `htmlFor`, so the visible label is the accessible name. A select with neither `id` nor `ariaLabel` fails to type-check — that is deliberate.
- Sidebar category captions are not headings. The first heading on a tool page is its `<h1>`.
- Interactive targets are at least 24×24 CSS pixels, counting hit-area overlays. Measure the target, not the border box.
- `tests/e2e/toolbar-overflow.test.ts` checks controls against the card edge at 320, 375, 768, 1024 and 1280 px, with the folded options opened, across every available tool.
- Colour contrast and focus-ring contrast are measured, not assumed: `tests/e2e/contrast.test.ts` computes ratios against each element's composited background in both themes, and opens with a self-test that injects known-bad text — a checker matching nothing reports zero failures and looks like a pass.
- `tests/e2e/filled-state-*.test.ts` (split three ways so they run in parallel) drive each tool to a **real result** first, then assert: no duplicate `Copy` in a row, nothing wider than its container at 320, 360 and 375 px, a live-region mutation for a _second, different_ result, focus leaving the action button on manual tools, and no interactive target under 24×24 **including `tabIndex=-1`**. Presence checks are not enough — every one of those was green while the behaviour was broken.
- Anything asynchronous in a tool compares against an attempt counter before publishing. `pdf-unlock` shows the pattern: selection, password edits, Clear and unmount all invalidate the run in flight. Reading the clipboard is asynchronous too: `useGuardedPaste` (in `useClipboard.ts`) drops pasted text that arrives after any change to the field (even one that ends where it started, as typing then Clear does), after a newer paste or `cancel()`, or after unmount, so a slow Paste cannot restore a secret the user just cleared. Every Paste button uses it; `tests/e2e/paste-guard.test.ts` finds each one on the page, edits its field while the clipboard is still answering, and checks the late text is dropped. Reading a chosen file is asynchronous in the same way: the tools that take a file as well as text (`aes`, `base32`, `base64`, `crc32`, `hash`, `hex` and `tls-cert`) cancel pending clipboard work before validating a file and use `useAttempt` to track its read. Pressing Paste invalidates the previous read immediately, even if the browser is still waiting for clipboard permission. Edits, mode changes and Clear also abandon old reads.
- A manual tool's result takes focus only once its run has succeeded, and the result is whatever the run produced. The PDF tools that make a file focus its Download link (`pdf-page-numbers` and `pdf-watermark` through `ToolDownload`); `pdf-split` and `pdf-to-image` focus "Download all" when a run makes several files; `pdf-compress` focuses the notice that the copy was no smaller when there is nothing to download; `pdf-to-text` focuses the extracted text; `pdf-compare` focuses the comparison. `tests/e2e/pdf-result-focus.test.ts` drives each file-making tool to a result and checks where focus lands.
- Clear in a PDF tool removes the file and the control that had focus with it, so focus moves to the "choose a file" button `FileDropZone` shows in its place (`chooserRef`).

## Live conversions and limits

Debounced formatters and converters use [`useLiveResult`](technical-reference.md#useliveresult).
Changing a setting clears the previous result at once. While text edits
are pending, the previous output stays on screen so it does not blank on
every keystroke. Verdicts such as "Valid JSON" hide until the new result
arrives.
YAML validates during conversion. Selecting a direction keeps the input,
while **Use as input** replaces it with the result and reverses direction.

- The byte converters share `ByteTextEncoding` and the UTF-8, Latin-1 and
  hex paths in `bytes.ts`. UTF-8 preserves a leading byte order mark and
  reports malformed bytes. Standard Base64 must be canonically padded.
  Base64url is checked against its canonical spelling with or without
  padding, as RFC 4648 allows.
- Base58 work grows quadratically. The text tool accepts 4,096 bytes for
  encoding and 5,600 symbols for decoding, enough for the largest accepted
  input with a Base58Check checksum.
- CSV and TSV can expand sparse rows to the union of all columns. Before
  expansion, check the data cell count and repeated JSON header length.
  JSON and YAML also check nesting and expansion before sorting and printing.
  JSON formatting and CSV export use original numeric tokens to keep large
  IDs exact. YAML conversion uses BigInt for large integer IDs. Decimal
  values in YAML still use floating-point arithmetic.
- Text Diff checks both line counts and their product before allocating
  the comparison table. An empty input contributes zero lines. The PDF
  comparison uses the same algorithm with separate limits.
- Each regex search gets its own worker. It stops on replacement, completion
  or timeout. The worker reports an omitted match so the page can disclose
  partial results. Global matches use `matchAll` to advance zero-length
  Unicode matches correctly.
- QR codes come from `qr` (paulmillr, no dependencies), loaded only when
  the tool is used. Its SVG gets an explicit size (ten pixels per module)
  so every viewer draws it square. The preview and SVG download share one
  blob URL, revoked on replacement or unmount. The PNG is drawn from the
  same SVG on request (`qr/dom.js` `svgToPng`, twelve pixels per module).
  Unit tests decode the SVG the tool produces with `qr/decode.js`.

## WebAssembly and the PDF Tools

The PDF tools are the one place where a pure-TypeScript implementation was not
the right call. Removing PDF encryption correctly means parsing cross-reference
tables and streams, object streams, and every standard security handler (RC4
40/128, AES-128, AES-256); assembling pages from several documents means
rewriting object numbers, resources and page trees without breaking any of it.
[qpdf](https://qpdf.readthedocs.io/) has done all of it for twenty years, so it
is compiled to WebAssembly and driven directly.

`pdf-unlock`, `pdf-encrypt`, `pdf-merge` and `pdf-split` each own a worker in
`public/pdf/` and a module in `src/lib/`. The seven tools that are one qpdf
rewrite of one document — `pdf-compress`, `pdf-rotate`, `pdf-metadata`,
`pdf-organize`, `pdf-flatten`, `pdf-page-numbers` and `pdf-watermark` —
share a single worker, `qpdf-transform-worker.js`, with its protocol and
interpretation in [`src/lib/qpdf-transform.ts`](../src/lib/qpdf-transform.ts);
the worker checks each operation's whole flag list against exactly what that
tool's argument builder emits (for `organize`, down to rotations that name
distinct output pages in the builder's order), refuses sparse argument
arrays, and refuses unexpected request fields. The allowlist covers command
arguments and paths. For stamps the worker trusts the JSON update generated
by the application and checks only that it is an ArrayBuffer. It does not
validate individual PDF object edits. What
they share — the PDF header check, the size ceiling, the exit code rules, the
warning extraction, the not-a-PDF and not-encrypted detection — lives in
[`src/lib/qpdf.ts`](../src/lib/qpdf.ts), so the tools cannot drift into
separate conventions for the same engine behaviour. What differs is what an
error _means_ to the reader, and that stays in each tool's own module.

Page previews are a separate concern: they are drawn by
[pdf.js](https://mozilla.github.io/pdf.js/), imported only when a file is
picked, with its worker copied to `public/pdfjs/` by
[`scripts/copy-pdfjs-worker.mjs`](../scripts/copy-pdfjs-worker.mjs) so it stays
same-origin. The same script copies the data pdf.js fetches on demand — CJK
CMaps, standard font data, ICC profiles and the JPEG 2000 / JBIG2 decoders —
because without them it fails quietly, drawing text in those fonts as nothing.
pdf.js reads and renders pages. qpdf writes the rewritten PDFs, and Image to PDF builds new documents locally.

pdf.js must not be the one to decide whether a file may be used: it opens a
PDF protected only by an owner password, and can report unreadable
permissions as none. So the tools that preview, render or read a PDF —
rotate, PDF to image, metadata, organize, PDF to text, compare, page numbers
and watermark — pass the chosen file through
[`useCheckedPdf`](../src/hooks/useCheckedPdf.ts) first, which runs the
transform worker's `check` operation (`--show-encryption` and nothing else).
Only a file qpdf clears is handed to pdf.js.

Consequences worth knowing about:

- **Instantiating WebAssembly requires `'wasm-unsafe-eval'` in `script-src`.**
  A dedicated worker takes its CSP from the response headers of _its own script
  URL_, not from the page that created it. The worker is therefore served as a
  static file from `public/pdf/` so that relaxation can be scoped to that one
  directory in [`next.config.ts`](../next.config.ts). Every page in the app,
  including the PDF tool itself, keeps the strict policy, and no other worker
  gains the capability.
- **The engine is not bundled.** `qpdf.js` and `qpdf.wasm` are copied from
  `node_modules` into `public/pdf/` by
  [`scripts/copy-qpdf-wasm.mjs`](../scripts/copy-qpdf-wasm.mjs), which runs from
  `dev` and `build`. The same script writes `qpdf-fonts.js` from the
  standard font metrics in `src/lib/pdf-stamp-metrics.ts`. The classic
  worker loads it only for form redraws. All three assets are gitignored. This keeps a 1.3 MB binary out of the
  app bundle, means nothing about qpdf is downloaded until someone actually
  unlocks a file, and avoids stubbing the Node built-ins that the Emscripten
  glue references from an unreachable code path.
- **The worker stays thin.** It runs qpdf and reports raw exit codes and output.
  All interpretation — deciding that exit code 2 with `invalid password` means
  a wrong password rather than a damaged file — lives in
  [`src/lib/pdf-unlock.ts`](../src/lib/pdf-unlock.ts), where it is unit tested.
  The same split holds for every other qpdf tool. The workers are plain
  JavaScript in `public/`, so keeping logic out of them is deliberate.
- **Exit code 3 is success.** qpdf returns 3 when the operation completed but
  printed warnings, which real-world PDFs do routinely — a cross-reference
  table that disagrees with the object count, say. Every tool accepts 0 and 3;
  treating 3 as a failure rejects files that unlock perfectly well. The
  warnings are surfaced alongside the result rather than in place of it.
- **Compression is what qpdf can do, and no more.** `pdf-compress` packs
  objects into object streams, recompresses every stream at level 9 and, at
  Balanced and Strong, re-encodes large images, existing JPEGs included, with
  `--optimize-images`. It never downsamples or rasterises, so an image already
  saved at low JPEG quality barely shrinks; that
  would need a rendering engine such as Ghostscript (AGPL, and many times the
  size of qpdf). A run can also come out larger than its input, so the tool
  compares sizes and offers no download when nothing was saved.
- **`--remove-info` keeps `/ModDate`.** qpdf preserves the modification date
  of a non-empty Info dictionary by design. The worker reads the trailer as
  structured JSON from a scratch file and removes its top-level `/Info` entry
  through `--update-from-json`. This leaves any other references to the same
  object intact.
- **Two PDF tools do not use qpdf to produce output.** `pdf-to-image` renders pages with
  pdf.js onto a canvas and encodes them with `canvas.toBlob`, capping canvas
  size because an oversized canvas fails silently as a blank image.
  `pdf-from-images` writes the PDF itself in
  [`src/lib/images-to-pdf.ts`](../src/lib/images-to-pdf.ts): upright grey or
  RGB JPEGs are embedded byte for byte as `DCTDecode`, and anything else is
  decoded by the browser (which applies EXIF orientation) and either re-saved
  as JPEG or deflated with `CompressionStream`. The e2e suite runs the output
  through `qpdf --check`, since a hand-written xref table that is slightly
  wrong still opens in forgiving viewers.
- **This build of qpdf does not recover damaged files.** Native qpdf rebuilds
  a broken cross-reference table when it reads one; the bundled WebAssembly
  build stops at the first bad offset with exit 2 (verified with a wrong
  `startxref`, shifted object offsets and a missing xref table). Its recovery
  is triggered by catching its own parse exception, which this build does not
  do. That is why there is no "Repair PDF" tool: it would refuse exactly the
  files people bring to it. Revisit if the engine is rebuilt with exception
  handling.
- **Flattening checks the form before rewriting it.** The classic worker
  reads the AcroForm and the objects as JSON, including direct and indirect
  form dictionaries. This inspection stays alongside qpdf in the worker
  because a form can have thousands of widgets. The worker reports
  structured reasons to `src/lib/pdf-flatten-issues.ts` and stops before the
  rewrite when it detects an unsafe transformation. The engine tests in
  `tests/e2e/pdf-flatten.test.ts` exercise these decisions with real PDFs.
  - A normal appearance must reference a stream with a nonzero bounding box
    and no known zero length. Selected buttons need a matching drawable
    appearance. Radio groups can have unselected siblings. A compressed
    stream that decodes to nothing or a stream with wrong content can still
    pass these structural checks.
  - Widget-only children are grouped by the field that owns their value.
    Separate unnamed checkboxes stay independent. A button stored as a
    string is compared with its named appearance after decoding.
  - A missing text or choice appearance can trigger a form-wide redraw.
    The worker removes unusable appearances and sets `/NeedAppearances`
    through a JSON update when needed. Before any redraw, it checks filled
    fields for passwords, multiline text, choice labels that differ from
    export values, multiple selections, and characters the engine cannot
    render. It decodes binary strings using PDFDocEncoding or their Unicode
    byte order mark. For regenerated text it accepts ASCII and, with a
    WinAnsi font, Western European characters. The worker resolves indirect
    values, checks list options even without a selection, and checks the
    appearance's local font before falling back to form resources.
    Single-line clipping checks use the appearance box or widget rectangle,
    declared font widths or the 14 standard PDF fonts' metrics, and
    qpdf's 11-point automatic-size fallback. The engine test checks that
    a six-point field still gets eleven-point type.
    Estimated widths for unknown fonts can reject text that would fit.
    This check cannot guarantee identical rendering in all viewers.
  - The worker walks the page tree before and after flattening, including
    pages with missing or indirect types. It checks repeated nodes once
    so qpdf can repair duplicate pages. A NoView widget or an annotation
    with NoView and an appearance can become visible during flattening, so the worker refuses those runs
    unless the annotation is hidden. A remaining widget prevents download.
    The result counts visible annotations left editable, excluding links
    and popups. A link with a drawable appearance can lose its action.
- **Organizing uses `--pages .`, not `--empty`.** Starting from the input keeps
  its catalog (outlines, metadata, forms). `--rotate` page numbers in the same
  run refer to output pages, and a page listed twice becomes two page objects
  that can be rotated independently; all three were verified against the
  bundled engine.
- **Stamping adds content through a JSON update, not `--overlay`.** Page
  numbers and watermarks were first a stamp PDF overlaid with `--overlay`. The
  bundled engine (qpdf 12.2) turned out to wrap the _original_ page in a form
  clipped to its TrimBox (falling back to its CropBox) and centre that form in
  the MediaBox, so on a page whose boxes are not centred the original content
  moved or was cut away; it also scaled the overlay to the TrimBox. Verified
  against the engine at every rotation. Instead, the worker's `pages`
  operation returns qpdf objects without stream data. Requesting the optional
  page summary would expand shared content arrays once per page. A separate
  cancellable TypeScript worker runs [`pdf-stamp.ts`](../src/lib/pdf-stamp.ts)
  to traverse the tree, lay out stamps and serialize the update. It limits
  the JSON input to 32 MiB, the tree to 10,000 pages, the object table to
  200,000 entries and expanded content references to 250,000. It reads each
  page's visible box (CropBox clipped to MediaBox, inherited through the page
  tree), `/Rotate` and `/UserUnit`, preserves fractional page origins,
  lays out text in display coordinates and builds a JSON update that adds one form XObject per page, with standard Helvetica fonts
  and its own opacity, plus `q` … `Q` around the page's own content so a
  graphics state it leaves behind cannot move the stamp. The `stamp`
  operation applies it with `--update-from-json`; the page's own content
  streams are not touched, and the output is still written by qpdf. Text is
  limited to WinAnsiEncoding (Western European) and 120 characters; other
  characters are refused before the run, and a page number too wide for a
  page is refused naming the page.
- **Raw qpdf output is scrubbed before display.** `--show-encryption` prints the
  document's user password when the owner password is the one supplied, so
  `redactQpdfSecrets` strips it before any output reaches the UI.
