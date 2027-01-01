# Architecture

Why SuperTools is built the way it is, how its shared pieces work, and the
per-tool lists behind its rules. The rules themselves are in the
[Agent Guide](agent-guide.md), the project map in its
[section 2](agent-guide.md#2-project-map), and commands and toolchain in
[Getting Started](getting-started.md).

- [Core Decisions](#core-decisions)
- [Tool UI Rules](#tool-ui-rules), with the
  [accessibility reasons](#accessibility-reasons-and-exceptions)
- [Shared Hooks](#shared-hooks)
- [Live Conversions and Limits](#live-conversions-and-limits)
- [SEO and Indexing](#seo-and-indexing)
- [Testing Strategy](#testing-strategy)
- [WebAssembly and the PDF Tools](#webassembly-and-the-pdf-tools)

## Core Decisions

- **Browser-first processing.** Every payload transformation runs on the
  client. That is the privacy position ([Privacy](privacy.md)) and it keeps
  tools fast and dependency-light: there is no backend to scale, secure or
  trust.
- **Logic below the page.** Tool logic lives in framework-independent modules
  in `src/lib`, tested directly; pages only hold state and render the shared
  scaffold.
- **One registry.** The sidebar, directory, category hubs, sitemap, search,
  analytics paths, headings and structured data all derive from
  `src/lib/tools.ts`, so they cannot disagree.
- **Defensive limits.** Heavy work has guardrails and says so. A tool degrades
  honestly instead of freezing the tab.
- **SEO by convention.** Metadata, keywords, FAQ copy, canonicals, sitemap
  dates and structured data come from shared helpers, never hand-authored per
  route ([SEO and Indexing](#seo-and-indexing)).
- **Static pages, so the CSP allows inline scripts.** Every page is
  prerendered and served as a static file, which keeps the site fast and
  cheap to host. Next.js writes inline scripts into each page (React page
  data, its bootstrap, the theme script), so `script-src` keeps
  `'unsafe-inline'`. A nonce-based CSP would remove it but makes every page
  render per request; the owner chose static pages (2026-12-19). Next's
  experimental SRI (`experimental.sri`) keeps pages static but hashes only
  script files: a trial build without `'unsafe-inline'` blocked 19 inline
  scripts and the tools stopped working (Next 16.5.1). The protection that
  matters is that no code injects raw HTML (`source-conventions.test.ts`);
  the rest of the policy stays strict (no inline handlers, scripts and
  connections from this origin only, no framing).
  Revisit if Next can hash its own inline scripts for static pages.
- **Narrow scope.** No accounts, sync, backend processing or generic CMS
  ([Tool Catalog](tool-catalog.md#non-goals)). Keeping the scope narrow is
  part of how the app stays understandable.

## Tool UI Rules

The scaffold gives every tool the same slots: options bar, status stack,
body, and within the body a header row per field and a run row. The seven
rules in the Agent Guide's [§4.2](agent-guide.md#42-the-seven-ui-rules) fix
what each slot means, so learning one tool transfers to the next. This
section has their reasons and the per-tool lists. Every tool conforms to all
seven; if a rule changes before every tool is migrated, the tools left
behind are listed under it.

[`ToolFields`](../src/components/tool/ToolFields.tsx) makes the reading order
the easy path: `ToolFieldHeader` for each label row, `ToolAction` and
`UploadAction` for its buttons, `InputActions` for the standard input set in
a fixed order, `ToolActions` for the run row and `ToolEmptyState` for an
empty output. `ToolValueRow` holds a label, a copyable value and its Copy
button, giving the value the full row width on phones (Color, CIDR, Number
Base). There is no toolbar: a bar of buttons above the options did not say
which field a button acted on.

### 1. When a tool computes

A button that recomputes what is already on screen is a lie about how the
tool works, so live is the default.

Manual tools, each with its reason: `aes` and `rsa` (key derivation is
expensive), `pdf-unlock` and `pdf-encrypt` (WASM plus a password),
`pdf-merge` and `pdf-split` (WASM over several files), `pdf-compress`,
`pdf-rotate`, `pdf-metadata`, `pdf-organize`, `pdf-flatten`,
`pdf-page-numbers` and `pdf-watermark` (WASM over a whole document),
`pdf-to-image` and `pdf-from-images` (render or encode every page),
`pdf-to-text` and `pdf-compare` (read every page of one or two documents),
`tls-cert` (parses a certificate chain on demand), `dns` (each lookup is a
request to a third-party resolver, sent only when asked), `jwt-verify` (needs a
secret or key), `ml-kem-encapsulation` and `x-wing` (need a key, and each
encapsulation is random), `ml-kem-key-exchange` (each step is a move the
user makes, and keys are random), `sign-verify` (needs a key, and SLH-DSA
signing takes seconds), `acvp-validator` (reads and compares files of tens
of megabytes), `password`, `uuid`, `lorem`, `ml-kem-keygen` and
`ml-dsa-keygen` (generators: re-running is the point), `diff` (expensive on
large inputs). Everything else is live.

Exceptions and edge cases:

- `totp` is live although it takes a secret: its code changes every period
  (30 or 60 seconds), so a Generate button would only add a click. The
  secret is still never stored or sent.
- Where a mode turns a field into output (the signature in `rsa`'s and
  `jwt-verify`'s sign modes), the run row moves above that field.
- `ml-kem-key-exchange` is a sequence: its one button advances the exchange
  (Generate Alice's Keys, Bob Encapsulates, Alice Decapsulates, New
  Exchange), so its run row sits above the timeline it builds, with
  `Run All Steps` and `Start Over` as ghost actions beside it.
- Not recomputing: `timestamp`'s `Use now` is a ghost input action that fills
  the input, and `qrcode`'s `SVG` and `PNG` buttons export files from the
  code's header once a code exists.

### 2. Where output goes

Split suits one editor in, one editor out: `json`, `yaml`, `xml`, `csv`,
`sql`, `json-to-ts`, `lines`, `diff`, `escape` and the paired encoders
`base64`, `base32`, `base58`, `hex` and `url`. Stacked suits several results
the user picks from: hashes, checksums, case conversion, CIDR details.

The output header always renders in a split layout so it does not move when a
result appears. Editors start small on phones and grow with their content, so
a one-line input leaves the output and its `Copy` on the first screen.

### 3. Where field actions go

A `Copy` away from its field does not say what it will put on the clipboard.
That is already ambiguous on pages with several copyable regions (`cron`,
`cidr` and `url-parser`), so every action sits on the field it acts on, and
`hash` shows the per-row pattern for both its digest and HMAC blocks.
`filled-state-desktop.test.ts` fails the build if two `Copy` buttons share a
row.

Scoped actions in the run row: JWT Verify's `Load sample token and key`, JWT
Sign's `Load all sample inputs`. Output-header resets: UUID's `Clear`; the
ML-KEM key generator's `Clear both` sits on the public key's header and
clears both keys.

### 4. When a result goes stale

A result stays tied to the inputs that produced it. RSA's "signature valid"
hides as soon as any input changes; generated passwords, AES output, a
signature and parsed certificates stay copyable under an outdated note. A
password batch keeps the strength it was generated with, AES keeps the
operation that produced its output, and RSA keeps verification edits
separate from the generated signature. During the hash debounce the last
digest rows stay visible with an update notice and disabled Copy buttons.

### 5. What a field is called

A label states what the field holds in the current mode. With a direction
toggle, the options-bar label changes too: in decode mode `Input Encoding`
becomes `Output Encoding`, because the encoding then describes the result.
`base64`, `base32`, `hex` and `url` carry the full convention; extend it
rather than inventing a second one.

### 6. What an empty state says

"as you type" is the only place a live tool tells the user it is live, and
naming the button is how a manual tool says it waits. The two sentence
shapes teach which kind of tool this is.

### 7. Where settings live

A mutually exclusive choice as a `SegmentedControl` gets `role="radio"`
semantics and arrow-key navigation for free. A mode toggle beside the action
it modifies would put the same word twice in one row, once as a setting and
once as an action, told apart only by styling. The layout tests check that
every control fits a 375 px card with the options open; `ToolbarGroup` wraps
its label above its control rather than running past the card.

### Accessibility: reasons and exceptions

The rules are in the Agent Guide's
[§6](agent-guide.md#6-accessibility).

- **A live region only speaks when its text changes.** Two different results
  often share a summary ("12 lines"), so `useAnnouncement` and `useAnnouncer`
  alternate a zero-width space to make a repeat announce.
- **Form-based PDF tools derive the announcement from run state.**
  `pdf-unlock`, `pdf-encrypt`, `pdf-split`, `pdf-compress`, `pdf-rotate`,
  `pdf-to-image`, `pdf-from-images`, `pdf-metadata`, `pdf-organize`,
  `pdf-flatten`, `pdf-page-numbers`, `pdf-watermark`, `pdf-to-text` and
  `pdf-compare` move through distinct states (working, failed, done) and
  submit a real `<form>`, so Enter runs them without `useRunShortcut`.
- **A success `AlertBox` beside a live region takes `role="presentation"`**,
  or the outcome is announced twice.
- **Measure, don't assume.** `contrast.test.ts` computes ratios against each
  element's composited background in both themes and opens with a self-test
  that injects known-bad text, because a checker matching nothing reports
  zero failures. `filled-state-*.test.ts` drive each tool to a real result
  before checking layout, announcements, focus and targets: every one of
  those checks was green on an empty page while the filled page was broken.
- **Asynchronous work must not outlive its inputs.** A slow Paste resolving
  after Clear would restore a secret the user just removed, so every Paste
  goes through `useGuardedPaste`, and file reads in the text tools (`aes`,
  `base32`, `base64`, `crc32`, `hash`, `hex`, `tls-cert`) through
  `useAttempt`. `paste-sweep.test.ts` edits each field while the clipboard is
  still answering and checks the late text is dropped; `paste-guard.test.ts`
  covers uploads and settings racing a paste.
- **Focus moves to what the run produced, and only on success.** A PDF tool
  that makes one file focuses its `ToolDownload` link; `pdf-split` and
  `pdf-to-image` focus "Download all" when a run makes several files;
  `pdf-compress` focuses the notice that the copy was no smaller;
  `pdf-to-text` the extracted text; `pdf-compare` the comparison.
  `pdf-result-focus.test.ts` checks each. Clear removes the focused control
  with the file, so focus moves to the drop zone's chooser.

## Shared Hooks

All in [`src/hooks/`](../src/hooks/).

### `useToolState`

The common input/output/error trio and a standard clear handler. A tool with
several primary inputs or more complex validation uses its own state.

### `useLiveResult`

Takes a memoized `compute` callback and options, and returns
`{ value, pending }`.

- Include every input and setting in the callback's dependencies.
- Pass `null` instead of the callback when there is nothing to compute
  (empty or oversized input). The result then clears at once, so Clear
  removes Copy and Swap immediately.
- `key` names the settings the callback uses (`${mode}|${indent}`). A result
  shows only under the key it was computed with, so a mode change never shows
  the previous output under the new labels.
- While edits are pending, the previous result for the same key stays on
  screen, so the output does not blank on every keystroke; `pending` is true
  until the new answer arrives. Hide verdicts such as "Valid JSON", and
  disable `Use as input`, `Swap` and `Copy`, while `pending` is true, so the
  previous input's result never replaces a newer edit or reaches the
  clipboard as if it were current.
- `delayMs` (default 300) waits for edits to pause; zero suits fast or
  asynchronous work. Late answers are discarded.
- `onError` turns a thrown error or rejected promise into a result; define it
  at module scope. Text conversions use `textFailure(fallback)` and the shared
  `TextResult` type. Without `onError`, a failure clears the result and goes
  to `reportError`.

Use a disposable worker when the computation itself needs cancellation.

### `useCodecTool`

The state of a paired encoder/decoder (Base64, Base32, Hex, URL). The page
memoizes `convert(text, mode)` with the settings it reads, and optionally
`encodeFile(file)` with the settings that change file output. The hook
returns the input, direction, output, error, guarded `paste`, `swap`, `clear`
and `uploadFile`.

- Text output is derived as you type; conversion errors become the error.
- A file result stays until an edit, Paste, direction change, Swap or Clear,
  or until a setting changes `encodeFile`. Each of those abandons a read in
  progress. A file over `maxUploadBytes` is refused without disturbing a read
  already accepted.

### `useClipboard`

Copy feedback: `copied` and `failed`, each for a few seconds, and `reset`.
`CopyButton` resets when its text changes, so "Copied" never sits beside a
value that was not copied, and a refused write says so (visibly and to screen
readers) with how to copy by hand.

`useGuardedPaste(value, apply, onStart?)` handles Paste for one field and
returns `{ paste, pasteError, cancel }`. Reading the clipboard can wait on a
permission prompt; without the guard, a paste resolving after Clear writes
the cleared text back.

- `paste` passes the text to `apply` (the field's normal update) only if
  `value` has not changed since Paste was pressed (a revision counts every
  change, so typing and clearing back to the same text still counts), no
  newer paste or `cancel()` came since, and the tool is still mounted. A late
  refusal is dropped the same way.
- `onStart` runs synchronously when Paste is pressed, before the clipboard is
  read: use it to cancel a pending file read or sample generation.
- Call `cancel` when the field's source changes without its text changing,
  such as a file being chosen, even if the file then fails validation.
- Apply a new value, or clear a completed verdict, only when the read
  succeeds. Mode changes made while waiting still apply.
- `paste` keeps its identity and uses the latest `onStart` and `apply`. A
  tool with two pasteable fields calls the hook once per field.

### `useAttempt`

An attempt counter for asynchronous work that must not outlive its inputs,
such as reading a chosen file. `begin()` returns a token, `isCurrent(token)`
says whether the attempt may still publish, and `invalidate()` abandons the
attempt in flight; unmounting invalidates too. The file-capable text tools
invalidate on every edit, Paste, mode change and Clear, and check
`isCurrent` after every `await` of a file read, including in its `catch` and
`finally`.

### `useAnnouncement` and `useAnnouncer`

The sentence a tool feeds to `ToolLiveRegion`. `useAnnouncement(message,
delayMs, token)` is for live tools, debounced so typing does not produce a
stream of interruptions. `useAnnouncer()` is for manual tools and returns
`[message, announce]`. A summary describing a size or count is identical for
two different results, so `useAnnouncement` takes a `token` identifying the
result itself, and `useAnnouncer` does the same for a repeated action
(generating five UUIDs twice).

### `usePdfDocument`

Opens a PDF with pdf.js (imported only once a file is picked), holds it
while pages are drawn, and destroys it when the file changes or the component
unmounts. A load finishing after a newer file was picked is discarded rather
than tearing down the newer document. Used by the page previews, the viewer
dialog and the merger's cover thumbnails.

### `usePdfResult`

The run state every single-download PDF tool shares: working, error and
result, and the lifetime of the result's blob URL.

- `reset()` drops the result and stops a run in flight; call it on every
  input change.
- `begin()` starts a run and returns a handle whose `fail`, `succeed`,
  `finish` and `setCancel` do nothing once an edit, Clear, another run or
  unmount has superseded it, so a page never compares attempt numbers.
- `succeed(blob, describe)` makes the URL, publishes the result and focuses
  the Download link (`resultRef`). `finish(result)` ends a run with a result
  that offers no file (`url: null`), leaving focus to the page: Compress uses
  it when the output is no smaller.
- `setCancel` takes whatever stops the engine (a run's `cancel`, or a
  worker's `terminate`).
- The URL is revoked when replaced, on reset and on unmount.

Used by Rotate, Metadata, Flatten, Organize, Compress, Merge, Protect and
Unlock, and by `usePdfStamp` for the stamping tools. Image to PDF keeps its
own run state: image decoding cannot be cancelled, so a new run waits for
the previous one, and it reports progress image by image. Pair it with
`ToolDownload` for the result row. `PdfFileField` (the "PDF to …" header with
Replace and Clear, the drop zone and the chosen file) is the field of every
single-PDF tool, including Split, PDF to Image and PDF to Text, which make
several files or text.

### `useWorkerRun`

One Web Worker per request. `start(create, request, transfer, handlers)` ends
any earlier worker, creates a fresh one (a throwing constructor, a load or a
send failure reaches `onFailure`), sends the request and routes its messages
to `onMessage`; return `"continue"` from it for a progress message. An answer
from a replaced or cancelled worker goes to `onStale` instead, where key
generators zero the private key it carries. `cancel()` and unmount end the
worker. Pass the worker as a factory,
`() => new Worker(new URL("./x.worker.ts", import.meta.url))`, so the bundler
still sees its URL. Busy state, messages and focus stay in the page. Used by
ML-DSA keygen, the ACVP validator and Sign & Verify.

### `useWipeOnPageHide`

`useWipeOnPageHide(onLeave)` runs the latest `onLeave` on `pagehide`, inside
`flushSync`, so a page the browser keeps for Back (where unmount never runs)
is frozen without the secrets `onLeave` zeroes and drops. `onLeave` also stops
work in flight (a run, a file read, a paste), so a late answer cannot bring a
secret back. Used by TOTP, Hash, JWT Verify & Sign, JWT Decoder, AES, RSA,
ASN.1 Decoder, TLS Certificate Decoder, URL Parser, PDF Protect and Unlock,
Password Generator, QR Code and the six post-quantum pages. `useAnnouncement`
clears its message only after the next render, so a live tool passes `""` to its
`ToolLiveRegion` once the result is gone. `source-conventions.test.ts` fails a page that has a password
field or state named for a secret and does not call the hook; a page that holds
one under a general name is listed there. That check is a reminder: it cannot
tell whether `onLeave` clears everything. `secret-wipe.test.ts` checks what
each page shows, its blob URLs and zeroed bytes, but not hidden React state.

### `useRunShortcut` and `useFocusResult`

For manual tools only.

- `useRunShortcut(run, enabled)` binds ⌘/Ctrl+Enter. `enabled` matches
  whatever disables the visible button: a shortcut that runs an action the
  UI presents as unavailable is a bug.
- `useFocusResult()` returns `[ref, requestFocus]`. Attach `ref` to whatever
  _is_ the result in the current mode, which is not always one element: RSA's
  is the signature box when signing and the verdict when verifying. The
  request stands until a target renders, so requesting it at the top of a
  handler would focus whichever target exists, even after a failure; hence
  success path only.

## Live Conversions and Limits

Debounced formatters and converters use [`useLiveResult`](#useliveresult).
Changing a setting clears the previous result at once. YAML validates during
conversion. Selecting a direction keeps the input, while **Use as input**
replaces it with the result and reverses direction.

- The byte converters share `ByteTextEncoding` and the UTF-8, Latin-1 and
  hex paths in `bytes.ts`. UTF-8 preserves a leading byte order mark and
  reports malformed bytes. Standard Base64 must be canonically padded.
  Base64url is checked against its canonical spelling with or without
  padding, as RFC 4648 allows.
- Base58 work grows quadratically. The text tool keeps to the caps
  `@scure/base` sets: 2,048 bytes for encoding, a Base58Check checksum
  included, and 4,096 symbols for decoding.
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

## SEO and Indexing

The pieces: [`site.ts`](../src/lib/site.ts) (site URL, repository link,
author entity), [`tools.ts`](../src/lib/tools.ts) (names, descriptions,
categories), [`seo.ts`](../src/lib/seo.ts) (metadata builders),
[`tool-seo.ts`](../src/lib/tool-seo.ts) (keywords, FAQ and how-to copy),
[`last-modified.ts`](../src/lib/last-modified.ts) (sitemap dates),
[`sitemap.ts`](../src/app/sitemap.ts) and [`robots.ts`](../src/app/robots.ts).

- **`NEXT_PUBLIC_SITE_URL` is required for deployments.** On Vercel or in CI,
  `getSiteUrl()` throws if it is unset, so the build fails rather than
  shipping localhost canonicals. Locally it falls back to
  `http://localhost:3100`.
- **Tool names live in one place.** A tool page's `<h1>`, FAQ heading and
  `WebApplication` name all come from `toolName(href)`, which throws for an
  unknown route.
- **`lastmod` tracks real content changes** (when to bump: Agent Guide
  [§3.7](agent-guide.md#37-sitemap-date)). Google only trusts it while it
  does. Every non-tool sitemap page needs its own entry, and a missing one
  throws; a unit test checks every sitemap URL has a valid date that is not
  in the future.
- **Site-wide links use `prefetch={false}`.** The sidebar, footer, home grid,
  category pages and related-tools block link to every tool from every page.
  With prefetching on, each page view triggered dozens of `?_rsc=` requests
  that crawlers followed and counted against the crawl budget.
- **Related tools spread links across a category.** Each tool page
  recommends the same-category tools that follow it in sidebar order,
  wrapping round, then featured tools from other categories
  ([`related-tools.ts`](../src/lib/related-tools.ts)). Taking siblings from
  the top of the category meant every page in a large category linked to the
  same first six tools. A unit test fails if any tool with a sibling is left
  unlinked; a tool alone in its category (the CIDR calculator) is only
  recommended if it is featured.
- **Structured data names one author.** The Organization lists Amaresh
  Mohapatra as `founder` and every tool's `WebApplication` names the same
  person as `author`, both from `authorSchema`. Its `@id` is the one
  amaresh.me gives the same person.
- **The 404 page has no canonical** (`canonical: null`), so it cannot point
  search engines at the home page as a duplicate.

## Testing Strategy

Most regression coverage lives next to the pure logic in
[`src/lib`](../src/lib): it is fast, not coupled to page markup, and protects
the logic that regresses most silently. A bug in parsing, conversion,
validation or flag handling starts with a small regression test there.

Browser tests in [`tests/e2e`](../tests/e2e) cover what unit tests cannot:
control clipping at 320 to 1280 px, colour contrast in both themes,
live-region announcements, focus, reduced motion, and the
PDF tools end to end, including the page-selection parser against real qpdf
output. They drive Chromium, Firefox or WebKit (`E2E_BROWSER`) through
`playwright-core` against the production build; `tests/e2e/browser.ts` holds
the per-engine differences.

`tests/e2e/js-budget.test.ts` holds every prerendered page's initial
JavaScript (module scripts, gzipped; modern browsers skip the `noModule`
polyfill chunk) under 310 KB. Parsers, engines and archives load on first use
(`yaml`, `sql-formatter`, `jszip`, qpdf, pdf.js), so a page over budget has
usually imported one eagerly. Measured on 2026-12-19, the shared baseline is
about 200 KB: React DOM (73 KB), the Next.js runtime (46 KB), the tool
registry for the sidebar (27 KB), Font Awesome with the Radix primitives, and
a consent manager that has since been removed.

## WebAssembly and the PDF Tools

The PDF tools are the one place where a pure-TypeScript implementation was
not the right call. Removing PDF encryption correctly means parsing
cross-reference tables and streams, object streams, and every standard
security handler (RC4 40/128, AES-128, AES-256); assembling pages from
several documents means rewriting object numbers, resources and page trees
without breaking any of it. [qpdf](https://qpdf.readthedocs.io/) has done all
of it for twenty years, so it is compiled to WebAssembly and driven directly.

`pdf-unlock`, `pdf-encrypt`, `pdf-merge` and `pdf-split` each own a worker in
`public/pdf/` and a module in `src/lib/`. The seven tools that are one qpdf
rewrite of one document (`pdf-compress`, `pdf-rotate`, `pdf-metadata`,
`pdf-organize`, `pdf-flatten`, `pdf-page-numbers` and `pdf-watermark`) share
`qpdf-transform-worker.js`, with its protocol and interpretation in
[`qpdf-transform.ts`](../src/lib/qpdf-transform.ts). The worker checks each
operation's whole flag list against exactly what that tool's argument builder
emits (for `organize`, down to rotations that name distinct output pages in
the builder's order), and refuses sparse argument arrays and unexpected
request fields. The allowlist covers command arguments and paths; for stamps
the worker trusts the JSON update the application generated and checks only
that it is an ArrayBuffer, not the individual PDF object edits. What the
tools share (the PDF header check, the size ceiling, the exit code rules,
warning extraction, not-a-PDF and not-encrypted detection) lives in
[`qpdf.ts`](../src/lib/qpdf.ts), so they cannot drift into separate
conventions for the same engine behaviour. What an error _means_ to the
reader stays in each tool's own module.

Page previews are drawn by [pdf.js](https://mozilla.github.io/pdf.js/),
imported only when a file is picked. Its worker is copied to `public/pdfjs/`
by [`scripts/copy-pdfjs-worker.mjs`](../scripts/copy-pdfjs-worker.mjs) so it
stays same-origin, along with the data it fetches on demand (CJK CMaps,
standard font data, ICC profiles, the JPEG 2000 and JBIG2 decoders), without
which it fails quietly and draws text in those fonts as nothing.

pdf.js must not decide whether a file may be used: it opens a PDF protected
only by an owner password, and can report unreadable permissions as none. So
the tools that preview, render or read a PDF (rotate, PDF to image, metadata,
organize, PDF to text, compare, page numbers and watermark) pass the file
through [`useCheckedPdf`](../src/hooks/useCheckedPdf.ts) first, which runs
the transform worker's `check` operation (`--show-encryption` and nothing
else). Only a file qpdf clears reaches pdf.js. Merge and Split are the two
exceptions; qpdf still decides what may be used:

- **Merge** checks per-file and total byte limits (`previewableFiles`) before
  pdf.js opens covers or the viewer. At merge time qpdf refuses files that
  need a password; files that open freely with restrictions can be merged,
  and the tool reports the restrictions removed from the output.
- **Split** checks size and scans the first and last 8 KB for encryption
  hints. On a hint, its qpdf count worker must clear the file before
  preview; otherwise pdf.js supplies the page count. If rendering fails for
  another reason, qpdf counts the pages without a preview. Split refuses
  protected files.

Consequences worth knowing about:

- **Instantiating WebAssembly requires `'wasm-unsafe-eval'` in `script-src`.**
  A dedicated worker takes its CSP from the response headers of _its own
  script URL_, not from the page that created it. The worker is therefore
  served as a static file from `public/pdf/` so that relaxation can be scoped
  to that one directory in [`next.config.ts`](../next.config.ts). Every page,
  the PDF tools included, keeps the strict policy, and no other worker gains
  the capability.
- **The engine is not bundled.** `qpdf.js` and `qpdf.wasm` are copied from
  `node_modules` into `public/pdf/` by
  [`scripts/copy-qpdf-wasm.mjs`](../scripts/copy-qpdf-wasm.mjs), which runs
  from `dev` and `build`. The same script writes `qpdf-fonts.js` from the
  standard font metrics in `src/lib/pdf-stamp-metrics.ts`, which the classic
  worker loads only for form redraws. All three assets are gitignored. This
  keeps a 1.3 MB binary out of the app bundle, downloads nothing about qpdf
  until someone uses a PDF tool, and avoids stubbing the Node built-ins the
  Emscripten glue references from an unreachable code path.
- **The worker stays thin.** It runs qpdf and reports raw exit codes and
  output. All interpretation (deciding that exit code 2 with
  `invalid password` means a wrong password rather than a damaged file) lives
  in [`pdf-unlock.ts`](../src/lib/pdf-unlock.ts) and its peers, where it is
  unit tested. The workers are plain JavaScript in `public/`, so keeping logic
  out of them is deliberate.
- **Exit code 3 is success.** qpdf returns 3 when the operation completed but
  printed warnings, which real-world PDFs do routinely (a cross-reference
  table that disagrees with the object count, say). Treating 3 as a failure
  rejects files that work perfectly well, so every tool accepts 0 and 3 and
  shows the warnings alongside the result.
- **Compression is what qpdf can do, and no more.** `pdf-compress` packs
  objects into object streams, recompresses every stream at level 9 and, at
  Balanced and Strong, re-encodes large images, existing JPEGs included, with
  `--optimize-images`. It never downsamples or rasterises, so an image already
  saved at low JPEG quality barely shrinks; that would need a rendering engine
  such as Ghostscript (AGPL, and many times the size of qpdf). A run can also
  come out larger than its input, so the tool compares sizes and offers no
  download when nothing was saved.
- **`--remove-info` keeps `/ModDate`.** qpdf preserves the modification date
  of a non-empty Info dictionary by design. The worker reads the trailer as
  structured JSON from a scratch file and removes its top-level `/Info` entry
  through `--update-from-json`, leaving any other references to the same
  object intact.
- **Two PDF tools do not use qpdf to produce output.** `pdf-to-image` renders
  pages with pdf.js onto a canvas and encodes them with `canvas.toBlob`,
  capping canvas size because an oversized canvas fails silently as a blank
  image. `pdf-from-images` writes the PDF itself in
  [`images-to-pdf.ts`](../src/lib/images-to-pdf.ts): upright grey or RGB
  JPEGs are embedded byte for byte as `DCTDecode`, and anything else is
  decoded by the browser (which applies EXIF orientation) and either re-saved
  as JPEG or deflated with `CompressionStream`. The canvas work for both sits
  in thin browser modules (`images-to-pdf-browser.ts`,
  `pdf-to-image-browser.ts`); the decisions are unit-tested in the libraries.
  The browser tests run the output through `qpdf --check`, since a
  hand-written xref table that is slightly wrong still opens in forgiving
  viewers.
- **This build of qpdf does not recover damaged files.** Native qpdf rebuilds
  a broken cross-reference table when it reads one; the bundled WebAssembly
  build stops at the first bad offset with exit 2 (verified with a wrong
  `startxref`, shifted object offsets and a missing xref table), because its
  recovery is triggered by catching its own parse exception, which this build
  does not do. That is why there is no "Repair PDF" tool: it would refuse
  exactly the files people bring to it. Revisit if the engine is rebuilt with
  exception handling.
- **Flattening checks the form before rewriting it.** The classic worker
  reads the AcroForm and the objects as JSON, including direct and indirect
  form dictionaries. The inspection stays beside qpdf in the worker because a
  form can have thousands of widgets. The worker reports structured reasons
  to `src/lib/pdf-flatten-issues.ts` and stops before the rewrite when it
  detects an unsafe transformation. `tests/e2e/pdf-flatten.test.ts` exercises
  these decisions with real PDFs.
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
    declared font widths or the 14 standard PDF fonts' metrics, and qpdf's
    11-point automatic-size fallback; the engine test checks that a
    six-point field still gets eleven-point type. Estimated widths for
    unknown fonts can reject text that would fit, and the check cannot
    guarantee identical rendering in all viewers.
  - The worker walks the page tree before and after flattening, including
    pages with missing or indirect types, and checks repeated nodes once so
    qpdf can repair duplicate pages. A NoView widget, or an annotation with
    NoView and an appearance, can become visible during flattening, so the
    worker refuses those runs unless the annotation is hidden. A remaining
    widget prevents download. The result counts visible annotations left
    editable, excluding links and popups. A link with a drawable appearance
    can lose its action.
- **Organizing uses `--pages .`, not `--empty`.** Starting from the input
  keeps its catalog (outlines, metadata, forms). `--rotate` page numbers in
  the same run refer to output pages, and a page listed twice becomes two page
  objects that can be rotated independently; all three were verified against
  the bundled engine.
- **Stamping adds content through a JSON update, not `--overlay`.** Page
  numbers and watermarks were first a stamp PDF overlaid with `--overlay`.
  The bundled engine (qpdf 12.2) turned out to wrap the _original_ page in a
  form clipped to its TrimBox (falling back to its CropBox) and centre that
  form in the MediaBox, so on a page whose boxes are not centred the original
  content moved or was cut away; it also scaled the overlay to the TrimBox
  (verified against the engine at every rotation). Instead, the worker's `pages` operation returns qpdf objects without stream
  data (the optional page summary would expand shared content arrays once per
  page). A separate cancellable TypeScript worker runs
  [`pdf-stamp.ts`](../src/lib/pdf-stamp.ts) to traverse the tree, lay out
  stamps and serialize the update. It limits the JSON input to 32 MiB, the
  tree to 10,000 pages, the object table to 200,000 entries and expanded
  content references to 250,000. It reads each page's visible box (CropBox
  clipped to MediaBox, inherited through the page tree), `/Rotate` and
  `/UserUnit`, preserves fractional page origins, lays out text in display
  coordinates, and adds one form XObject per page with standard Helvetica
  fonts and its own opacity, plus `q` … `Q` around the page's own content so
  a graphics state it leaves behind cannot move the stamp. The `stamp`
  operation applies it with `--update-from-json`; the page's own content
  streams are not touched, and qpdf still writes the output. Text is limited
  to WinAnsiEncoding (Western European) and 120 characters; other characters
  are refused before the run, and a page number too wide for a page is
  refused naming the page.
- **Raw qpdf output is scrubbed before display.** `--show-encryption` prints
  the document's user password when the owner password is the one supplied,
  so `redactQpdfSecrets` strips it before any output reaches the UI.
