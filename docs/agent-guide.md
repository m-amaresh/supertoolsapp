# Agent Guide: Building and Changing SuperTools

**Who this is for:** any agent (or person) adding a tool, refactoring, or
improving the site. **Read it before you write code.** It is binding: the
rules here are decisions already made, not suggestions. A tool's _logic_ is
its own; the site's _architecture, layout, interaction model, SEO wiring,
privacy model and quality bar_ are shared and do not change per tool.

The other docs explain the reasoning in depth. This one tells you what to do
and in what order. Where they overlap, they must agree; if you find a
mismatch, fix the doc and the code together, never work around it.

- [getting-started.md](getting-started.md) — setup, commands, stack, environment variables, CI
- [architecture.md](architecture.md) — core decisions, the seven Tool UI Rules and the PDF/WASM design, in full
- [technical-reference.md](technical-reference.md) — hooks API, SEO details, testing strategy
- [privacy.md](privacy.md) — what may and may not leave the browser, consent and GA4
- [tool-catalog.md](tool-catalog.md) — the route inventory and non-goals
- [../CONTRIBUTING.md](../CONTRIBUTING.md) — PR expectations

---

## 1. Ground rules

1. **Payloads never leave the browser.** Every transformation of user input
   runs client-side. No API route, server action, remote fetch or third-party
   CDN may touch user content. A new network dependency needs an explicit
   product decision from the owner, not an agent's judgement.
2. **Logic lives in `src/lib/`, pages orchestrate.** Parsing, encoding,
   crypto, validation, formatting and argument building are pure functions in
   `src/lib/<tool>.ts` with a `src/lib/<tool>.test.ts` beside them. A page
   holds state, calls `src/lib`, and renders the shared scaffold.
3. **One scaffold, one reading order.** Every tool is built from
   `ToolScaffold`, `ToolFields`, `Toolbar` and `InputActions`. No one-off
   layouts, no toolbars of buttons, no new layout primitives without a
   reason that applies to more than one tool.
4. **The registry is the single source of truth.** A tool's name, sidebar
   label, category, order, icon and description come from
   [`src/lib/tools.ts`](../src/lib/tools.ts). Never hardcode a tool name in a
   page heading, FAQ heading or structured data — use `toolName(href)`.
5. **Honest behaviour.** Clear limits, clear errors, no silent truncation, no
   claims (privacy, security, crypto strength, compression) the code does not
   deliver. When a tool has caveats, say so in a `ToolFootnote` and the FAQ.
6. **Measured, not assumed.** Accessibility, contrast, layout at 375 px and
   announcements are checked by e2e tests against a production build. A green
   unit suite says nothing about the page.
7. **Peers, not copies.** SuperTools and amaresh.me share core plumbing
   (metadata helper, brand-image renderer, robots, Biome config,
   analytics/consent, author schema `@id`). Keep that core in step; never copy
   design or UI between them.
8. **Read the Next.js docs in `node_modules/next/dist/docs/`** before using a
   framework API (see [AGENTS.md](../AGENTS.md)). This is Next 16 with
   breaking changes; do not rely on memory.

---

## 2. Project map

```text
src/app/                         Routes. Tool pages at /tools/<folder>/<slug>/
  tools/<folder>/<slug>/layout.tsx   Server: metadata, breadcrumbs, FAQ + JSON-LD
  tools/<folder>/<slug>/page.tsx     "use client": the tool UI
  tools/category/[slug]/page.tsx     Category hubs, generated from the registry
  sitemap.ts, robots.ts              Generated from the registry + last-modified
  opengraph-image.tsx, icon.tsx,     Brand images drawn in code (lib/brand-image.tsx)
  apple-icon.tsx, logo.png/route.tsx
src/components/
  tool/ToolScaffold.tsx          ToolPage, ToolHeader, ToolCard, ToolOptionsBar,
                                 ToolStatusStack, ToolBody, ToolSplitBody, ToolPane,
                                 ToolLiveRegion, ToolFootnote, ToolHint, ToolMeta …
  tool/ToolFields.tsx            ToolFieldHeader, ToolAction, UploadAction,
                                 ToolActions, ToolEmptyState, ToolOutdatedNote, ToolValueRow,
                                 ToolDownload, RevealToggle
  tool/PdfFileField.tsx          The file field every single-PDF tool starts with
  tool/InputActions.tsx          The standard Paste/Clear (+ Upload, Load sample) set
  Toolbar.tsx                    ToolbarGroup, ToolbarSelect, ToolbarCheckbox,
                                 SegmentedControl
  AlertBox.tsx, CopyButton.tsx   Status messages; the one Copy button
  ui/                            shadcn/ui primitives (do not restyle per tool)
src/hooks/                       useToolState, useClipboard, useAnnouncement/
                                 useAnnouncer, useRunShortcut/useFocusResult,
                                 useLiveResult, useCodecTool,
                                 usePdfDocument, useCheckedPdf, usePdfResult,
                                 useWorkerRun, useWipeOnPageHide
src/lib/                         Pure logic + tests; registry, SEO, search, analytics
public/pdf/                      qpdf workers (plain JS, thin); engine copied at build
public/pdfjs/                    pdf.js worker + data, copied at build
tests/e2e/                       Browser tests against `pnpm build` output
```

A route's folder is historical and need not match its category (Lorem lives in
`/tools/text/`, the crypto tools in `/tools/encode/`). **Do not move existing
routes** — URLs are indexed. New tools go in the folder that matches their
category's natural name; if none fits, pick the closest existing folder and
say why in the PR.

---

## 3. Adding a new tool — the full checklist

Work through every step. Skipping one usually leaves a test red or an SEO
surface silently missing.

### 3.0 Scope: new tools only, the core is locked

The existing tools and the shared layer were reviewed line by line and are
locked. A change that adds tools touches **only** these files:

| What                       | Where                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| The tool's logic and tests | `src/lib/<tool>.ts`, `src/lib/<tool>.test.ts`, its test vectors in `src/lib/__fixtures__/` |
| The tool's routes          | `src/app/tools/<folder>/<slug>/layout.tsx`, `page.tsx` (and a worker beside it, if any)    |
| One entry in each list     | `tools.ts`, `tool-search.ts` (`ALIASES`) and its test, `tool-seo.ts`, `ToolIcon.tsx`       |
| Dates                      | `last-modified.ts`: the category hub that lists the tool                                   |
| Browser tests              | `tests/e2e/fixtures.ts`, plus a dedicated `tests/e2e/<tool>.test.ts` when §3.8 requires it |
| Docs                       | `tool-catalog.md`, `architecture.md` rule lists, `privacy.md` if relevant, README count    |

Everything else is the **locked core**: the scaffold and field components,
`ui/` primitives, hooks, shared `src/lib` modules (`bytes`, `json`,
`random`, `constants`, `utils`, `seo`, analytics and consent), `globals.css`,
`next.config.ts`, other tools' files and the existing tests. If a new tool
seems to need a core change, **stop and ask the owner first**. An approved
core change is its own commit, with its own tests, before the tool that
uses it. Never weaken or delete an existing test to make a new tool pass.

Two unit tests hold every tool to this guide, so a missed step fails before
review:

- [`tool-conformance.test.ts`](../src/lib/tool-conformance.test.ts) checks
  each registered tool: route files, `buildToolMetadata`, breadcrumbs and
  FAQ for its own path, the scaffold with `toolName` and a live region,
  keywords, aliases, 3–5 how-to steps, and a browser fixture.
- [`source-conventions.test.ts`](../src/lib/source-conventions.test.ts)
  checks every source file: no raw HTML, `Math.random`, logging or network
  requests; Font Awesome icons imported per icon and no inline SVG; the
  four text sizes; theme colours only; inline styles only for runtime
  values; no new stylesheets or handwritten classes. The hand-written PDF
  workers in `public/pdf/` are held to the network and raw-HTML rules, and
  may load only `/pdf/qpdf.js` and `/pdf/qpdf-fonts.js`.

Fix the code, not the check. Adding an allowlist entry is a core change.

### 3.1 Decide before coding

- **Does it belong?** It must solve a recurring developer task, run fully in
  the browser, and fit the shared UI. See "What Counts as a Good Tool" in
  [tool-catalog.md](tool-catalog.md). Adding tools to inflate the catalog is
  a non-goal.
- **Live or manual?** (Rule 1 in architecture.md.) Live by default. Manual
  only if the work is expensive, destructive, needs a credential/secret, or is
  a generator. Write the reason down; it goes in the architecture doc's list.
- **Split or stacked?** (Rule 2.) Split (`ToolSplitBody` + two `ToolPane`s)
  when one text becomes another text. Stacked when the output is a set of
  values the user picks from.
- **Which category?** One of the nine `SidebarToolCategory` values. Adding a
  category is an architecture change (new hub page, sitemap entry, lastmod,
  search) — ask first.
- **What are the limits?** Input size cap, file size cap, count ranges, and
  what the user sees when they are exceeded.

### 3.2 Logic: `src/lib/<tool>.ts` + `src/lib/<tool>.test.ts`

- Pure, framework-free TypeScript: no React, no DOM unless it is inherently a
  browser API (Web Crypto, `CompressionStream`, canvas) — and then keep the
  DOM-touching part as thin as possible.
- Return structured results and typed errors; the page decides wording only
  where the meaning is UI-specific.
- Validate before expensive work. Use `MAX_INPUT_SIZE` from
  [`constants.ts`](../src/lib/constants.ts) for text; put new shared values in
  `constants.ts`, not inline in several files.
- Prefer platform APIs and existing dependencies. A new npm dependency needs
  a reason (correctness or size) stated in the PR; never one that phones home.
- Tests: cover the happy path, every documented edge case, every error path,
  and any spec quirk (RFC vectors, known-answer tests). Bugs found later get a
  regression test here first.

### 3.3 Registry: [`src/lib/tools.ts`](../src/lib/tools.ts)

Add one `ToolDefinition` in its category block:

| Field             | Rule                                                                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`            | The query people search ("JSON Formatter & Validator"). This is the `<h1>`.                                                                           |
| `description`     | One short line, sentence case, no full stop. Shown in sidebar cards and JSON-LD.                                                                      |
| `href`            | `/tools/<folder>/<slug>`, kebab-case slug.                                                                                                            |
| `available`       | `true` only when the page is complete; `false` hides it from sitemap, search, nav.                                                                    |
| `featured`        | Whether it appears in featured lists.                                                                                                                 |
| `sidebarCategory` | One of the nine categories.                                                                                                                           |
| `sidebarLabel`    | Short label for the sidebar ("JSON", "Password Remover").                                                                                             |
| `sidebarOrder`    | Next integer in that category; do not reshuffle others without reason.                                                                                |
| `icon`            | A `ToolIconKey`. A new key also needs an entry in `iconByKey` in `ToolIcon.tsx`, imported per-icon from `@fortawesome/free-solid-svg-icons/<faName>`. |

The sidebar, home directory, category hubs, sitemap, related tools, search
index, analytics allowlist (`tool_id`) and `publicPaths()` all derive from
this entry — do not register the tool anywhere else by hand.

### 3.4 Search aliases: [`src/lib/tool-search.ts`](../src/lib/tool-search.ts)

Add an `ALIASES` entry with the task words people type (algorithm names,
verbs, other names for the job). Add a test case in `tool-search.test.ts` for
any query that must find it.

### 3.5 SEO copy: [`src/lib/tool-seo.ts`](../src/lib/tool-seo.ts)

- `TOOL_INTENT_KEYWORDS[href]`: about four search-intent phrases.
- `TOOL_FAQ_BY_PATH[href]`: `about` (what it is, what it is for, that it runs
  locally), `howToUse` (3–5 imperative steps matching the actual UI labels),
  and `items` (real questions: limits, security caveats, format details).
  Headings are generated from the registry name — do not write them here.
- Copy must be true of the implementation. If the tool cannot do something
  people expect (e.g. compression never downsamples), say it.

### 3.6 Route files

`src/app/tools/<folder>/<slug>/layout.tsx` — copy an existing one exactly:

```tsx
import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "<Search-shaped title> | SuperTools",
  description:
    "<~150 chars: what it does, that it is free and runs client-side>",
  path: "/tools/<folder>/<slug>",
  // keywords: [...] — optional extras beyond TOOL_INTENT_KEYWORDS
});

export default function ToolLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/<folder>/<slug>" />
      {children}
      <ToolSeoFaqServer path="/tools/<folder>/<slug>" />
    </>
  );
}
```

Never build metadata by hand: `buildToolMetadata` → `createPageMetadata`
gives canonical, robots/googlebot directives, Open Graph and Twitter cards
with the versioned OG image. Non-tool pages use `createPageMetadata` directly.

`page.tsx` — `"use client"`, default export, built from the scaffold (§4).

### 3.7 Sitemap date

Tool pages share `TOOL_PAGES_LAST_MODIFIED` in
[`last-modified.ts`](../src/lib/last-modified.ts). A tool whose page later
changes visibly (copy, FAQ, behaviour, or what it produces, such as a new
image encoder) gets its own entry in `PAGE_LAST_MODIFIED`, dated the day of
that change. A new tool also changes its category hub, which lists it: bump
that category's date in `PAGE_LAST_MODIFIED` (and `/` if the home page content
changes). Dates are `YYYY-MM-DD`, never in the future.

### 3.8 Browser tests: [`tests/e2e/fixtures.ts`](../tests/e2e/fixtures.ts)

Add a `ToolFixture` that drives the tool to a **real result**: `fill`, a
different `refill` producing a same-shaped result, `action` (button name) for
manual tools, `prefill`/`selector` where needed. A tool with several modes
gets one fixture per mode worth guarding, each naming its radio in `mode`;
a result kept hidden until Reveal names the button that takes focus in
`focusTarget`. If it genuinely cannot be
driven generically, set `cannotDrive` with the reason **and** write a
dedicated test. `toolbar-overflow.test.ts` picks up the route from the
registry automatically.

Tools with a worker, a file pipeline or async runs need their own e2e test
(see the `pdf-*.test.ts` files for the pattern, including engine
cross-checks).

### 3.9 Docs

In the same change:

- [tool-catalog.md](tool-catalog.md): add the route under its category and
  update the tool count.
- [architecture.md](architecture.md): if manual, add it to Rule 1's list with
  its reason; if split, add it to Rule 2's list; if it adds an exception to any
  rule, document the exception.
- [privacy.md](privacy.md) if it handles files, secrets or a new kind of data.
- The tool count in the [README](../README.md).

### 3.10 Validate

```bash
pnpm lint && pnpm test:run && pnpm typecheck && pnpm build
pnpm test:e2e tests/e2e/<tool>.test.ts tests/e2e/filled-state-*.test.ts \
  tests/e2e/toolbar-overflow.test.ts -t "ml-kem|ML-KEM"
```

The first four always run and must pass. Locally, run only the browser
tests the change affects: the tool's dedicated file (if it has one) and the
shared filled-state and toolbar suites, filtered by `-t` to a pattern that
matches both the tool's route (the shared suites name tests by route) and
its dedicated file's test names (`-t` filters every file listed). The
example is the ML-KEM key generator's. That takes seconds; the whole suite
takes over ten minutes.
`test:e2e` needs the build from the step before it.

Locally the affected tests run in Chromium; add `E2E_BROWSER=firefox` or
`webkit` when a change touches browser APIs, layout or input handling that
engines treat differently. Launch browsers through `tests/e2e/browser.ts`
(`launchBrowser`, `CLIPBOARD_PERMISSIONS`, `contextOptions`), never
`chromium.launch` directly.

Run the full `pnpm test:e2e` when the change reaches shared code (scaffold,
field components, hooks, `globals.css`, the registry's shape, layout or
navigation), or when asked. CI runs the full suite on every push to
`preview` that touches code, tests or build config (docs-only pushes skip
it), so it must be green there before the change is done. Say in the
report which browser tests ran locally and which were left to CI.

---

## 4. Tool page anatomy

Every tool reads top to bottom in this order and no other:

> header → **options bar** → status stack → **input** (header: label · Upload / single-field Load sample / Clear / Paste) → **run row** (manual tools and multi-field actions) → **output** (header: label · Swap / Use as input / Download / Copy) → live region → footnote

```tsx
<ToolPage>
  <ToolHeader title={toolName("/tools/x/y")} description="…" />
  <ToolCard>
    <ToolOptionsBar primary={/* mode / most-used settings */}>
      {/* settings usually left at defaults — fold behind "Options" on phones */}
    </ToolOptionsBar>
    <ToolStatusStack>{/* AlertBox: paste error, limit warnings, errors */}</ToolStatusStack>
    <ToolBody /* or ToolSplitBody with two ToolPane */>
      <section>
        <ToolFieldHeader label="Text to Encode" htmlFor="x-input">
          <InputActions onPaste={…} onClear={hasContent ? clear : undefined} />
        </ToolFieldHeader>
        <Textarea id="x-input" … />
      </section>
      {/* manual tools: <ToolActions hint={<RunShortcutHint />}><Button>Verb</Button></ToolActions> */}
      <section>
        <ToolFieldHeader label="Base64" htmlFor="x-output"><CopyButton text={output} /></ToolFieldHeader>
        {/* output field, or <ToolEmptyState icon={…}>… as you type</ToolEmptyState> */}
      </section>
    </ToolBody>
    <ToolLiveRegion message={announcement} />
  </ToolCard>
  <ToolFootnote>Limits and caveats.</ToolFootnote>
</ToolPage>
```

Reference implementations to copy from:

| Pattern                                   | Look at                                    |
| ----------------------------------------- | ------------------------------------------ |
| Live, stacked, text + file upload         | `src/app/tools/encode/crc32/page.tsx`      |
| Live, split, paired encoder               | `src/app/tools/encode/base64/page.tsx`     |
| Live, split, formatter                    | `src/app/tools/data/json/page.tsx`         |
| Manual generator, outdated note, shortcut | `src/app/tools/ids/uuid/page.tsx`          |
| Manual with secret, verdict going stale   | `src/app/tools/encode/rsa/page.tsx`        |
| Several copyable regions                  | `src/app/tools/encode/hash/page.tsx`       |
| Worker + attempt counter + form submit    | `src/app/tools/pdf/unlock/page.tsx`        |
| Web Worker for untrusted-pattern work     | `src/app/tools/text/regex/regex.worker.ts` |

### 4.1 The seven UI rules (summary — full text in architecture.md)

1. **When it computes.** Live unless expensive/destructive/credentialed or a
   generator. Live tools have **no** action button. Manual tools have exactly
   one filled `variant="default"` button, labelled with its verb, in a
   `ToolActions` row after the last field it reads and before the output.
   Never add a button that recomputes what is already on screen.
2. **Where output goes.** Split for text→text (collapses to stacked below
   `md`); stacked for sets of values. In split layouts the output header
   always renders; an empty output uses `ToolEmptyState overlay` and its
   read-only field gets `tabIndex={output ? undefined : -1}`. Editors use
   `min-h-40` on phones and grow with content (`field-sizing-content`).
3. **Where field actions go.** In the label row of the field they act on, and
   on that field only. `Clear` empties its own field and what was computed
   from it — never a key, passphrase or other neighbour — and returns focus to
   the field. A reset of several inputs says so (`Clear both`) and sits in
   the run row; a generator's reset of its own output sits in that output's
   header, beside `Copy`. A sample that fills several fields belongs in that row too. JWT
   Verify labels this action `Load sample token and key` and JWT Sign uses
   `Load all sample inputs`. Paste goes through the same update path as typing. Several copyable
   regions → each row owns its own `Copy`; "copy all" sits in the results
   header. Never two `Copy` buttons in one row.
4. **Stale results.** A verdict (signature valid) disappears when any input
   changes. A result worth keeping (generated values, ciphertext, signatures,
   parsed certs) stays copyable with a `ToolOutdatedNote` and keeps its own
   metadata.
5. **Labels.** `<what it holds> to <what happens>` — `Text to Encode`,
   `Base64 to Decode`. Output labels name the type produced. Labels — including
   options-bar labels — change with a direction toggle.
6. **Empty states.** Live: ends with **"as you type"**. Manual: names the
   button — "Click Generate to create UUIDs". Never instruct an unnecessary
   click.
7. **Settings.** Mode, direction and format live in `ToolOptionsBar`.
   Frequently changed settings go in `primary` (visible on phones). Any
   mutually exclusive choice is a `SegmentedControl`, never two buttons.

### 4.2 State, async and announcements

- `useToolState` for the plain input/output/error trio; custom state when a
  tool has several primary inputs.
- `useGuardedPaste(value, apply)` for Paste, so a late clipboard read never
  overwrites an edit or a Clear; surface `pasteError` with the standard
  "Clipboard access denied — use Ctrl+V / Cmd+V to paste directly." alert.
  A field that also takes a file calls `cancel()` before file validation.
  A rejected replacement leaves an accepted file read in progress.
  Track the read with `useAttempt` and invalidate it on edits, mode changes,
  Clear and the optional third `onStart` callback of `useGuardedPaste`.
  That callback runs when Paste is pressed, before awaiting the clipboard.
- **Live tools:** compute with `useMemo` or `useLiveResult` for debounced work.
  A paired encoder/decoder with optional file upload uses `useCodecTool`.
  Announce with `useAnnouncement(message, delayMs, token)`, where `token`
  identifies the result itself so a same-sentence new result still announces.
- **Manual tools:** `useAnnouncer()` → call `announce` on success;
  `useRunShortcut(run, enabled)` with `enabled` matching the button's
  disabled state; `useFocusResult()` and call `requestFocus` **only on the
  success path**. Show `<RunShortcutHint />` in the run row.
- **Form-based PDF tools** derive the announcement from run state and submit a
  real `<form>` (Enter runs it, no `useRunShortcut`). They still use
  `useFocusResult` for whatever the run produced: the Download link, "Download
  all" when it made several files, or the notice or text that is the result
  when there is no file. Clear focuses the drop zone's chooser
  (`FileDropZone`'s `chooserRef`).
- **Anything async** compares against an attempt counter before publishing
  results. Selection, input edits, Clear and unmount all increment it. A
  result computed asynchronously from inputs (a TOTP code, a verdict) is
  shown only while it matches the inputs on screen.
- A success `AlertBox` on a tool with a live region takes `role="presentation"`.
- Heavy or untrusted computation (user regexes, WASM) goes in a Web Worker,
  created per attempt and terminated when it answers (`useWorkerRun`).
- A tool holding a secret clears it on `pagehide` with `useWipeOnPageHide`, so
  a page kept for Back shows none of it. A secret kept off the page until asked
  for is shown with `RevealToggle`, whose accessible name says what it reveals
  ("Reveal private key").
- Blob URLs for downloads are revoked on Clear and unmount.

### 4.3 Files and PDFs

- Read files with `File.arrayBuffer()` / `file.stream()`; enforce a size cap
  before reading and say what the cap is.
- Use `FileDropZone` / `UploadAction` for file selection. `UploadAction` resets
  its picker and passes the selected `File` to `onChange` before work starts.
  A tool that takes one PDF uses `PdfFileField` for that field, `usePdfResult`
  for its run state and blob URL, and `ToolDownload` for the result row
  ([technical reference](technical-reference.md#usepdfresult)).
- Use qpdf (WASM) for PDF rewrites. Image to PDF creates a new document
  in `images-to-pdf.ts`. pdf.js only reads, renders and previews.
  Shared engine behaviour (header check, size ceiling, exit codes 0 **and 3**
  are success, warnings, not-a-PDF/not-encrypted) lives in
  [`qpdf.ts`](../src/lib/qpdf.ts). Interpretation lives in the tool's
  `src/lib` module. The plain JS worker in `public/pdf/` owns qpdf I/O.
  Flattening also inspects qpdf objects there to refuse unsafe rewrites
  before producing bytes. Test that inspection against the bundled engine
  and keep refusal wording and interpretation in `src/lib`.
- A one-document qpdf rewrite joins `qpdf-transform-worker.js` and
  `qpdf-transform.ts`, and its exact flag list must be added to the worker's
  allowlist. A new WASM worker needs its own file in `public/pdf/` so the scoped
  `'wasm-unsafe-eval'` CSP in `next.config.ts` covers it — never widen CSP for
  pages.
- Use `useCheckedPdf` before previewing, rendering or reading a PDF, with
  two exceptions. In both, qpdf decides whether the operation is allowed.
  - Merge uses `previewableFiles` to enforce per-file and total byte limits
    before pdf.js opens covers or the viewer. At merge time qpdf rejects
    files that require a password. Files that open freely with restrictions
    can be merged. The tool reports the restrictions removed from the output.
  - Split checks size and scans the first and last 8 KB for encryption hints.
    On a hint, the qpdf count worker must clear the file before preview.
    Otherwise pdf.js supplies the page count. If rendering fails for reasons
    other than encryption, qpdf can count pages without a preview. Split
    refuses protected files.
- Scrub secrets from raw engine output (`redactQpdfSecrets`) before display.

---

## 5. Visual design system

Use existing tokens, Tailwind utilities and shared components. Use
`tw-animate-css` for Radix animations. Avoid handwritten CSS classes and
inline SVG markup. Keep global theme tokens, accessibility rules and the
vendored consent integration in their existing stylesheets.

- **Colour:** only theme tokens from [`globals.css`](../src/app/globals.css)
  (`bg-surface`, `text-muted-foreground`, `border-border`, `border-strong`,
  `primary`, `success`/`warn`/`error` with `-foreground`/`-muted`, `match`…).
  No hex/rgb literals, no Tailwind palette colours (`text-gray-500`,
  `bg-blue-600`). All greys share the cool tint. New tokens need values for
  both themes and must pass the contrast test.
- **Type scale — four steps, nothing else:** `text-base` (body, descriptions),
  `text-sm` (labels, buttons, hints, alert details, summaries), `text-xs`
  (compact metadata only: counters, badges, line numbers, captions; nothing
  smaller than 12px), `text-lg` (section headings on content pages). No
  `text-[13px]`-style arbitrary sizes. The only exceptions are display
  headings, each in its shared component: page `<h1>`s use `text-2xl
  sm:text-3xl` (`ToolHeader`, About, Privacy, Cookies, 404), the home and
  category hub `<h1>`s `text-3xl sm:text-4xl`, and the home page's section
  headings `text-xl`; `source-conventions.test.ts` keeps them there. Uppercase captions use
  `tracking-wider`. Inputs and text areas are 16px at every width — do not add
  `text-sm` to editable fields.
- **Fonts:** Inter and IBM Plex Mono, self-hosted. Code and data fields use
  `font-mono`.
- **Layout:** every page starts flush with the shell's left padding. Content
  pages use a left-aligned `max-w-3xl` column. No extra page indents.
- **States must be visible without colour alone:** selected sidebar item has a
  bar; selected segmented option is filled with primary; hovers that only
  swap one near-black for another underline instead; inline links use the
  shared `inlineLink` Tailwind classes from `src/components/ui/inline-link.ts`; regex matches are underlined.
- **Focus:** keep the global focus outline as a fallback. A component with
  a visible `focus-visible:ring-*` can suppress its own outline to avoid double rings.
- **Targets:** at least 24×24 CSS px (measure the hit area, including
  `tabIndex=-1` elements).
- **Icons:** Font Awesome solid, imported per icon
  (`@fortawesome/free-solid-svg-icons/faX`), always `aria-hidden="true"` when
  decorative.
- **Motion:** respect `prefers-reduced-motion` (handled globally; do not add
  animations that bypass it).
- **Theme:** light/dark/system via `next-themes` with `data-theme`; do not
  override or flatten the system preference. `global-error.tsx` sits outside
  the provider and uses inline styles with `matchMedia`.
- **Brand images** (OG card, icons, logo) are drawn in code by
  [`brand-image.tsx`](../src/lib/brand-image.tsx). Never commit image files
  for them. Bump `OG_IMAGE_VERSION` in `site.ts` when the card changes.

---

## 6. Accessibility invariants (enforced by tests)

- Every tool has a `ToolLiveRegion`; a second, _different_ result must
  announce again.
- `ToolbarSelect` takes an `id` matched by its `ToolbarGroup`'s `htmlFor`
  (it fails to type-check without `id` or `ariaLabel` — keep it that way).
- The first heading on a tool page is its `<h1>`; sidebar captions are not
  headings.
- Manual tools move focus off the action button to the result on success.
- Check controls with options open at 320, 375, 768, 1024 and 1280 px.
  Check populated cards for overflow at 320, 360 and 375 px.
- Text and focus rings meet contrast in both themes.
- The mobile drawer makes the page inert; Escape and the backdrop return focus
  to the menu button; the run shortcut does nothing while the page is inert.

Relevant tests: `filled-state-*.test.ts`, `toolbar-overflow.test.ts`,
`contrast.test.ts`, `field-actions.test.ts`, `rsa-focus.test.ts`,
`sidebar-*.test.ts`, `reduced-motion.test.ts`. If you weaken a test to make it
pass, you have broken the site — fix the page instead.

---

## 7. SEO, routing and analytics rules

- `NEXT_PUBLIC_SITE_URL` is required on Vercel/CI; never add a localhost
  fallback for deployments.
- Repeated site-wide link lists (sidebar, footer, directory, category pages,
  related tools) use `prefetch={false}`. Any new repeated list does too.
- A `noindex` page must not appear in `sitemapPaths()`; a public noindex page
  goes in `publicPaths()` (see `/cookies`).
- Bump `last-modified.ts` dates only when visible content changes, never for
  refactors.
- Structured data names one author via `authorSchema`; keep its `@id` and
  `sameAs` identical to amaresh.me.
- No HowTo JSON-LD (it earns nothing); the steps stay visible on the page.
- Analytics: `trackTool("tool_select" | "tool_copy", href)` sends only the
  registry tool id, and only with verified consent. **Never** send user
  input, search text, file names or clipboard contents as event parameters.
  Consent logic lives in `analytics-consent.ts` / `consent-record.ts`; bump
  the consent version for a material change of purpose.

---

## 8. Security rules

- No `dangerouslySetInnerHTML` or raw HTML injection, anywhere.
- Do not relax the CSP in `next.config.ts` for pages. The only relaxation is
  `'wasm-unsafe-eval'` scoped to `/pdf/`. `connect-src 'self'` stays.
  `'unsafe-inline'` in `script-src` is a deliberate, tested decision that
  keeps pages static; see Core Decisions in
  [architecture.md](architecture.md#core-decisions) before proposing nonces
  or SRI.
- No logging of payloads, secrets or file contents (console or analytics).
- Crypto uses Web Crypto or audited libraries already in the tree
  (`@noble/hashes`); random values come from `crypto.getRandomValues`, never
  `Math.random`. One owner-approved exception: `@noble/post-quantum`, pinned
  to an exact version, for the post-quantum algorithms until browsers ship
  them in Web Crypto. It is self-audited only, so every tool using it says so
  in its footnote and FAQ, keeps its logic in `src/lib/ml-kem.ts` (ML-KEM),
  `src/lib/pq-signature.ts` (ML-DSA, SLH-DSA) or `src/lib/x-wing.ts`
  (X-Wing), with shared hex and Base64 handling in `src/lib/pqc-encoding.ts`,
  and tests against NIST ACVP vectors. X-Wing is an IETF draft with no NIST
  vectors: it is tested against the draft's own test vectors and labelled a
  draft on its page. Slow operations (SLH-DSA key generation and signing) run in a Web
  Worker beside the page. Review its release notes on every bump (Dependabot proposes
  them with the production group); never widen the pin to a range.
- Parsers of untrusted input bound their work (entity expansion, recursion
  depth, regex time via worker, input size).
- Claims in UI and FAQ about encryption, signatures and verification must
  match exactly what the code checks.

---

## 9. Refactors and improvements

- **Behaviour-preserving by default.** A refactor must not change what a
  user sees or what a function returns; if it does, it is a feature change and
  needs tests and doc updates as one.
- **Extend the shared layer, don't fork it.** If two tools need the same
  thing, add it to `ToolFields`/`ToolScaffold`/a hook/`src/lib` and migrate
  both. Do not add a per-tool variant of a shared component.
- **Move logic down, not up.** When a page file grows logic, extract it to
  `src/lib` with tests.
- **Migrate consistently.** When a rule changes, change every tool that the
  rule covers in the same series of commits (the UI rework moved all tools
  category by category), and update the "Conforming / Not yet conforming"
  notes in architecture.md. Never leave a rule half-applied without listing
  the remainder there.
- **Remove what you replace.** Delete dead components, exports and files;
  `noUnusedLocals`/`noUnusedParameters` are on.
- **Shared core changes** (metadata, brand images, robots, consent, Biome):
  compare with amaresh.me and note which project should follow.
- **Every bug fix gets a regression test** at the lowest level that can see
  it: `src/lib` unit test for logic, e2e for layout/focus/announcement.

---

## 10. Tooling, workflow and commits

- Toolchain, commands and CI are in [getting-started.md](getting-started.md).
  Path alias `@/*` → `src/*`; Biome handles lint, format and import order.
- `AGENTS.md`'s Next.js blocks are regenerated by `next dev`; commit them
  rather than deleting them.
- Commits: Conventional Commits, `type(scope): summary` in the imperative,
  lower-case (`feat(pdf): …`, `fix(ui): …`, `style(ui): …`, `test(e2e): …`,
  `docs: …`, `chore(deps): …`). The body explains _why_ and lists user-visible
  effects. Commits are signed and signed off (`git commit -s -S`).
- Work happens on `preview` (CI runs there) unless the owner has created a
  branch for a larger change. Do not push or open PRs unless asked.

---

## 11. Definition of done

A change is done when all of these hold:

- [ ] Only the files in §3.0 changed, or the owner approved a core change
- [ ] Logic in `src/lib` with unit tests; page only orchestrates
- [ ] Registry entry, icon, search aliases, intent keywords and FAQ (new tool)
- [ ] `layout.tsx` uses `buildToolMetadata`, breadcrumbs and `ToolSeoFaqServer`
- [ ] Follows the reading order and all seven UI rules; no new layout primitives
- [ ] Live region, focus, shortcut and stale-result behaviour correct
- [ ] Only theme tokens and the four type steps (display headings excepted, §5); 16px fields; 24px targets
- [ ] Limits enforced and explained; errors visible; caveats in footnote + FAQ
- [ ] No payload leaves the browser; CSP untouched; no unsafe HTML; no logging
- [ ] e2e fixture (or dedicated test) drives it to a real result
- [ ] `last-modified.ts` bumped where visible content changed
- [ ] Docs updated: tool-catalog, architecture rule lists, privacy if relevant
- [ ] `pnpm lint && pnpm test:run && pnpm typecheck && pnpm build` green, the
      affected browser tests green locally (§3.10), and the full e2e suite
      green in CI
