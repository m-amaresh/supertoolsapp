# Agent Guide: Building and Changing SuperTools

The binding rules for adding a tool, refactoring or changing the site. **Read
it before you write code.** A tool's _logic_ is its own; the architecture,
layout, interaction model, SEO wiring, privacy model and quality bar are
shared. Why the rules are what they are, and how the shared pieces work, is
in [Architecture](architecture.md); the other docs are in the
[docs index](README.md). If a doc and the code disagree, fix both in the same
change; never work around it.

---

## 1. Ground rules

1. **Payloads never leave the browser.** Every transformation of user input
   runs client-side. No API route, server action, remote fetch or third-party
   CDN may touch user content. A new network dependency needs the owner's
   decision, not an agent's judgement. The one approved exception is DNS
   Lookup, whose worker sends the DNS question to the public resolver the
   user picks (§8).
2. **Logic lives in `src/lib/`, pages orchestrate.** Parsing, encoding,
   crypto, validation, formatting and argument building are pure functions in
   `src/lib/<tool>.ts`, tested in `src/lib/<tool>.test.ts`. A page holds
   state, calls `src/lib` and renders the shared scaffold.
3. **One scaffold, one reading order** (§4). No one-off layouts, no toolbars
   of buttons, no new layout primitives unless more than one tool needs them.
4. **The registry is the single source of truth.** Names, sidebar labels,
   categories, order, icons and descriptions come from
   [`src/lib/tools.ts`](../src/lib/tools.ts). Page headings, FAQ headings and
   structured data use `toolName(href)`, never a hardcoded name.
5. **Honest behaviour.** Clear limits, clear errors, no silent truncation, no
   claims (privacy, security, crypto strength, compression) the code does not
   deliver. Caveats go in a `ToolFootnote` and the FAQ.
6. **Measured, not assumed.** Accessibility, contrast, layout at 375 px and
   announcements are checked by browser tests against a production build. A
   green unit suite says nothing about the page.
7. **Peers, not copies.** SuperTools and amaresh.me share core plumbing
   (metadata helper, brand-image renderer, robots, Biome config,
   author schema `@id`). Keep that core in step; never copy
   design or UI between them.
8. **Read the Next.js docs in `node_modules/next/dist/docs/`** before using a
   framework API ([AGENTS.md](../AGENTS.md)). This is Next 16, with breaking
   changes; do not rely on memory.

---

## 2. Project map

```text
src/app/                         Routes. Tool pages at /tools/<folder>/<slug>/
  tools/<folder>/<slug>/layout.tsx   Server: metadata, breadcrumbs, FAQ + JSON-LD
  tools/<folder>/<slug>/page.tsx     "use client": the tool UI
  tools/category/[slug]/page.tsx     Category hubs, generated from the registry and
                                     lib/category-comparison.ts
  sitemap.ts, robots.ts              Generated from the registry + last-modified
  opengraph-image.tsx, icon.tsx,     Brand images drawn in code (lib/brand-image.tsx)
  apple-icon.tsx, logo.png/,
  favicon.ico/, favicon.svg/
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
src/hooks/                       useToolState, useClipboard (useGuardedPaste),
                                 useAttempt, useAnnouncement/useAnnouncer,
                                 useRunShortcut/useFocusResult, useLiveResult,
                                 useCodecTool, usePdfDocument, useCheckedPdf,
                                 usePdfResult, usePdfStamp, useWorkerRun,
                                 useWipeOnPageHide
src/lib/                         Pure logic + tests; registry, SEO, search;
                                 constants.ts (shared limits),
                                 utils.ts (class merging, small helpers)
public/pdf/                      qpdf workers (plain JS, thin); engine copied at build
public/pdfjs/                    pdf.js worker + data, copied at build
tests/e2e/                       Browser tests against `pnpm build` output
```

A route's folder is historical and need not match its category (Lorem lives
in `/tools/text/`, the crypto tools in `/tools/encode/`). **Do not move
existing routes**: URLs are indexed. A new tool goes in the folder that
matches its category's natural name, or the closest existing one, with the
reason in the PR.

---

## 3. Adding a tool

Work through every step. A skipped one usually leaves a test red or an SEO
surface silently missing.

### 3.1 Scope: the core is locked

A change that adds tools touches **only** these files:

| What                       | Where                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| The tool's logic and tests | `src/lib/<tool>.ts`, `src/lib/<tool>.test.ts`, its test vectors in `src/lib/__fixtures__/` |
| The tool's routes          | `src/app/tools/<folder>/<slug>/layout.tsx`, `page.tsx` (and a worker beside it, if any)    |
| One entry in each list     | `tools.ts`, `tool-search.ts` (`ALIASES`) and its test, `tool-seo.ts`, `ToolIcon.tsx`       |
| Dates                      | `last-modified.ts`: the category hub that lists the tool                                   |
| Browser tests              | `tests/e2e/fixtures.ts`, plus a dedicated `tests/e2e/<tool>.test.ts` when §3.8 requires it |
| Docs                       | `tool-catalog.md`, `architecture.md` rule lists, `privacy.md` if relevant, README count    |

Everything else is the **locked core**: the scaffold and field components,
`ui/` primitives, hooks, shared `src/lib` modules (`bytes`, `json`, `random`,
`constants`, `utils`, `seo`), `globals.css`,
`next.config.ts`, other tools' files and the existing tests. If a new tool
seems to need a core change, **stop and ask the owner first**. An approved
core change is its own commit, with its own tests, before the tool that uses
it. Never weaken or delete a test to make a tool pass.

Two unit tests enforce this guide, so a missed step fails before review:

- [`tool-conformance.test.ts`](../src/lib/tool-conformance.test.ts), per
  registered tool: route files; `buildToolMetadata`, breadcrumbs and FAQ for
  its own path; title and description length; the scaffold with `toolName`
  and a live region; keywords, aliases, 3–5 how-to steps; a browser fixture.
- [`source-conventions.test.ts`](../src/lib/source-conventions.test.ts), per
  source file: no raw HTML, `Math.random`, logging or network requests;
  secrets cleared with `useWipeOnPageHide`; Font Awesome icons imported per
  icon and no inline SVG; the four text sizes; theme colours only; inline
  styles only for runtime values; no new stylesheets or handwritten classes.
  The PDF workers in `public/pdf/` are held to the network and raw-HTML rules
  and may load only `/pdf/qpdf.js` and `/pdf/qpdf-fonts.js`. The DNS worker in
  `public/dns/` may fetch only the resolvers `src/lib/dns-resolvers.ts` names.

Fix the code, not the check. Adding an allowlist entry is a core change.

### 3.2 Decide before coding

- **Does it belong?** A recurring developer task that runs fully in the
  browser and fits the shared UI ("What Counts as a Good Tool" in
  [tool-catalog.md](tool-catalog.md)). Inflating the catalog is a non-goal.
- **Live or manual?** Live by default; manual only if the work is expensive,
  destructive, needs a credential or secret, or is a generator (§4.2 rule 1).
  Write the reason down: it goes in Architecture's list.
- **Split or stacked?** Split (`ToolSplitBody` + two `ToolPane`s) when one
  text becomes another; stacked when the output is a set of values.
- **Which category?** One of the nine `SidebarToolCategory` values. A new
  category is an architecture change (hub page with its comparison in
  `category-comparison.ts`, sitemap entry, lastmod, search): ask first.
- **What are the limits?** Input size, file size, count ranges, and what the
  user sees when they are exceeded.

### 3.3 Logic: `src/lib/<tool>.ts` + `src/lib/<tool>.test.ts`

- Pure, framework-free TypeScript: no React, no DOM unless the API is
  inherently a browser one (Web Crypto, `CompressionStream`, canvas), and
  then keep the DOM-touching part thin.
- Return structured results and typed errors; the page words only what is
  UI-specific.
- Validate before expensive work. Text input uses `MAX_INPUT_SIZE` from
  [`constants.ts`](../src/lib/constants.ts); new shared values go there.
- Prefer platform APIs and existing dependencies. A new npm dependency needs
  a stated reason (correctness or size), and never one that phones home.
- Test the happy path, every documented edge case, every error path and any
  spec quirk (RFC vectors, known-answer tests). A bug found later gets a
  regression test here first.

### 3.4 Registry: [`src/lib/tools.ts`](../src/lib/tools.ts)

Add one `ToolDefinition` in its category block:

| Field             | Rule                                                                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`            | The query people search ("JSON Formatter & Validator"). This is the `<h1>`.                                                                        |
| `description`     | One short line, sentence case, no full stop. Shown in sidebar cards and JSON-LD.                                                                   |
| `href`            | `/tools/<folder>/<slug>`, kebab-case slug.                                                                                                         |
| `available`       | `true` only when the page is complete; `false` hides it from sitemap, search and nav.                                                              |
| `featured`        | Whether it appears in featured lists.                                                                                                              |
| `sidebarCategory` | One of the nine categories.                                                                                                                        |
| `sidebarLabel`    | Short sidebar label ("JSON", "Password Remover").                                                                                                  |
| `sidebarOrder`    | Next integer in that category; do not reshuffle others without reason.                                                                             |
| `icon`            | A `ToolIconKey`; a new key also needs an `iconByKey` entry in `ToolIcon.tsx`, imported per icon from `@fortawesome/free-solid-svg-icons/<faName>`. |

Everything else (sidebar, home directory, category hubs, sitemap, related
tools, search index, the page paths analytics may report) derives
from this entry. Do not register the tool anywhere else by hand.

### 3.5 Search and SEO copy

- [`tool-search.ts`](../src/lib/tool-search.ts): an `ALIASES` entry with the
  words people type (algorithm names, verbs, other names for the job), and a
  `tool-search.test.ts` case for any query that must find it.
- [`tool-seo.ts`](../src/lib/tool-seo.ts): `TOOL_INTENT_KEYWORDS[href]`, about
  four search phrases; `TOOL_FAQ_BY_PATH[href]` with `about` (what it is, what
  it is for, that it runs locally), `howToUse` (3–5 imperative steps using the
  UI's actual labels) and `items` (real questions: limits, security caveats,
  format details). Headings come from the registry name.
- Copy must be true of the implementation. If the tool cannot do something
  people expect (compression never downsamples), say so.

### 3.6 Route files

`src/app/tools/<folder>/<slug>/layout.tsx`, copied exactly from an existing
one:

```tsx
import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "<Search-shaped title> | SuperTools",
  description: "<what it does, that it is free and runs client-side>",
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

- Never build metadata by hand: `buildToolMetadata` → `createPageMetadata`
  supplies canonical, robots directives, Open Graph and Twitter cards with
  the versioned OG image. Non-tool pages call `createPageMetadata` directly.
- The title, brand included, is at most 60 characters and the description
  at most 160, so search results show the key terms.
- `page.tsx` is `"use client"`, a default export, built from the scaffold
  (§4).

### 3.7 Sitemap date

Tool pages share `TOOL_PAGES_LAST_MODIFIED` in
[`last-modified.ts`](../src/lib/last-modified.ts). A tool whose page later
changes visibly (copy, FAQ, title, behaviour, or what it produces) gets its
own `PAGE_LAST_MODIFIED` entry dated the day of that change. A new tool
changes its category hub too: bump that category's date (and `/` if the home
page content changes). Dates are `YYYY-MM-DD`, never in the future. Never
bump for refactors.

### 3.8 Browser tests: [`tests/e2e/fixtures.ts`](../tests/e2e/fixtures.ts)

Add a `ToolFixture` that drives the tool to a **real result**: `fill`, a
different `refill` giving a same-shaped result, `action` (the button name)
for manual tools, `prefill`/`selector` where needed. Each mode worth guarding
gets its own fixture naming its radio in `mode`; a result hidden until Reveal
names the button that takes focus in `focusTarget`. A tool that genuinely
cannot be driven generically sets `cannotDrive` with the reason **and** gets
a dedicated test. `toolbar-overflow.test.ts` picks the route up from the
registry.

A tool with a worker, a file pipeline or async runs also gets its own test
file (the `pdf-*.test.ts` files show the pattern, engine cross-checks
included).

### 3.9 Docs

In the same change: the route and tool count in
[tool-catalog.md](tool-catalog.md); the tool in
[Architecture](architecture.md)'s rule lists (manual tools with their
reason, split tools, any exception); [privacy.md](privacy.md) if it handles
files, secrets or a new kind of data; the tool count in the
[README](../README.md).

### 3.10 Validate

```bash
pnpm lint && pnpm test:run && pnpm typecheck && pnpm build
pnpm test:e2e:changed
```

- The first four always run and must pass; the browser tests need that build.
- **Run only the browser tests the change affects:** `pnpm test:e2e:changed`
  works them out from everything not pushed yet, committed or not, by
  following imports to the tool pages they reach. `--list` prints the plan
  without running it. Its choice is explained in
  [`scripts/e2e-changed.mjs`](../scripts/e2e-changed.mjs).
- **It chooses the whole suite** when the change reaches every page
  (scaffold, field components, `globals.css`, the root layout), or is to
  dependencies, config or a file it cannot place. That takes over ten minutes,
  so check `--list` first, and for such a change run the files most likely to
  notice and leave the rest to CI, unless asked for the full run.
- **Name routes in full in a new browser test** (`"/tools/text/case"`), so the
  script finds it. A suite that visits every tool needs one test per route,
  named by the route, and a place in `PER_ROUTE_SUITES`.
- **Engines:** Chromium by default; add `E2E_BROWSER=firefox` or `webkit`
  when the change touches browser APIs, layout or input handling. Launch
  browsers through `tests/e2e/browser.ts`, never `chromium.launch` directly.
- **CI makes the same choice in all three engines** on every push to `preview`
  that touches code, tests or build config, comparing with the last push that
  passed; it must be green there before the change is done. Say which browser
  tests ran locally and which were left to CI.

---

## 4. Tool pages

### 4.1 Reading order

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
| One PDF in, one file out, form submit     | `src/app/tools/pdf/unlock/page.tsx`        |
| Web Worker for untrusted-pattern work     | `src/app/tools/text/regex/regex.worker.ts` |

### 4.2 The seven UI rules

Every tool follows all seven. The reasons, exceptions and per-tool lists are
in [Architecture](architecture.md#tool-ui-rules).

1. **When it computes.** Live unless the work is expensive, destructive or
   needs a credential, or the tool is a generator. Live tools have **no**
   action button. Manual tools have exactly one filled `variant="default"`
   button, labelled with its verb, in a `ToolActions` row after the last
   field it reads and before the output. Never add a button that recomputes
   what is already on screen.
2. **Where output goes.** Split for text→text (stacked below `md`); stacked
   for sets of values. In a split layout the output header always renders;
   an empty output uses `ToolEmptyState overlay` and its read-only field gets
   `tabIndex={output ? undefined : -1}`. Editors are `min-h-40` on phones and
   grow with content (`field-sizing-content`).
3. **Where field actions go.** In the label row of the field they act on, on
   that field only. `Clear` empties its own field and what was computed from
   it (never a key, passphrase or other neighbour) and returns focus to the
   field. An action on several inputs names its scope (`Clear both`,
   `Load sample token and key`) and sits in the run row; a generator's reset
   of its own output sits in the output header, beside `Copy`. Paste goes
   through the same update path as typing. Several copyable regions: each row
   owns its `Copy`, and "copy all" sits in the results header. Never two
   `Copy` buttons in one row.
4. **Stale results.** A verdict (signature valid) disappears when any input
   changes. A result worth keeping (generated values, ciphertext, signatures,
   parsed certificates) stays copyable under a `ToolOutdatedNote` and keeps
   its own metadata.
5. **Labels.** `<what it holds> to <what happens>`: `Text to Encode`,
   `Base64 to Decode`. Output labels name the type produced. Labels,
   options-bar labels included, change with a direction toggle.
6. **Empty states.** Live tools end with **"as you type"**; manual tools name
   the button ("Click Generate to create UUIDs"). Never instruct an
   unnecessary click.
7. **Settings.** Mode, direction and format live in `ToolOptionsBar`; often
   changed ones go in `primary` (visible on phones). A mutually exclusive
   choice is a `SegmentedControl`, never two buttons.

### 4.3 State, async and announcements

How each hook works is in
[Architecture](architecture.md#shared-hooks).

- `useToolState` for the plain input/output/error trio; custom state when a
  tool has several primary inputs.
- Every Paste uses `useGuardedPaste`; show `pasteError` as the standard
  "Clipboard access denied — use Ctrl+V / Cmd+V to paste directly." alert.
  A field that also takes a file calls `cancel()` before validating the file
  and tracks the read with `useAttempt`, invalidated on edits, mode changes,
  Clear and Paste.
- **Live tools:** compute with `useMemo`, or `useLiveResult` for debounced
  work; a paired encoder/decoder with file upload uses `useCodecTool`.
  Announce with `useAnnouncement(message, delayMs, token)`, where `token`
  identifies the result, so a new result with the same sentence still
  announces.
- **Manual tools:** `useAnnouncer()`, calling `announce` on success;
  `useRunShortcut(run, enabled)` with `enabled` matching the button's
  disabled state; `useFocusResult()`, calling `requestFocus` **only on the
  success path**; `<RunShortcutHint />` in the run row.
- **Form-based PDF tools** derive the announcement from run state and submit
  a real `<form>` (Enter runs it; no `useRunShortcut`). They still focus what
  the run produced: the Download link, "Download all" for several files, or
  the notice or text that is the result. Clear focuses the drop zone's
  chooser (`FileDropZone`'s `chooserRef`).
- **Anything async** checks it is still current before publishing (an attempt
  counter, `useAttempt`, or a hook that does it). Selection, input edits,
  Clear and unmount all invalidate the run in flight. A result computed
  asynchronously from inputs (a TOTP code, a verdict) shows only while it
  matches the inputs on screen.
- A success `AlertBox` on a tool with a live region takes
  `role="presentation"`.
- Heavy or untrusted computation (user regexes, WASM) runs in a Web Worker
  created per attempt and terminated when it answers (`useWorkerRun`).
- A tool holding a secret clears it on `pagehide` with `useWipeOnPageHide`,
  with any secret made from it, and abandons work in flight that would bring
  one back. Settings and input that is not secret stay; if the tool cannot be
  sure, it clears. A secret kept off the page until asked for is shown with
  `RevealToggle`, whose accessible name says what it reveals ("Reveal private
  key").
- Blob URLs for downloads are revoked on Clear and unmount.

### 4.4 Files and PDFs

How the PDF engines fit together is in
[Architecture](architecture.md#webassembly-and-the-pdf-tools).

- Read files with `File.arrayBuffer()` or `file.stream()`, after a size check
  whose cap the page states.
- Select files with `FileDropZone` or `UploadAction` (it resets its picker
  and hands the `File` to `onChange` before work starts). A tool that takes
  one PDF uses `PdfFileField`; one that makes one file also uses
  `usePdfResult` for its run state and blob URL, and `ToolDownload` for the
  result row.
- qpdf (WASM) rewrites PDFs; Image to PDF builds new ones in
  `images-to-pdf.ts`; pdf.js only reads, renders and previews.
- Shared engine behaviour (header check, size ceiling, exit codes 0 **and
  3** are success, warnings, not-a-PDF and not-encrypted detection) lives in
  [`qpdf.ts`](../src/lib/qpdf.ts); what an outcome means lives in the tool's
  `src/lib` module; the plain JS worker in `public/pdf/` owns qpdf I/O and
  nothing else. The one exception is Flatten's safety inspection, which runs
  in the worker: test it against the bundled engine and keep refusal wording
  in `src/lib`.
- A one-document qpdf rewrite joins `qpdf-transform-worker.js` and
  `qpdf-transform.ts`, with its exact flag list added to the worker's
  allowlist. A new WASM worker gets its own file in `public/pdf/`, so the
  scoped `'wasm-unsafe-eval'` CSP covers it. Never widen CSP for pages.
- Pass a PDF through `useCheckedPdf` before previewing, rendering or reading
  it, so qpdf, not pdf.js, decides whether it may be used. Merge and Split
  are the two exceptions, with their own qpdf checks.
- Scrub secrets from raw engine output (`redactQpdfSecrets`) before display.

---

## 5. Visual design system

Use existing tokens, Tailwind utilities and shared components, and
`tw-animate-css` for Radix animations. No handwritten CSS classes or inline
SVG. Global theme tokens and accessibility rules stay in `globals.css`.

- **Colour:** theme tokens from [`globals.css`](../src/app/globals.css) only
  (`bg-surface`, `text-muted-foreground`, `border-border`, `border-strong`,
  `primary`, `success`/`warn`/`error` with `-foreground`/`-muted`, `match`…).
  No hex or rgb literals, no Tailwind palette colours (`text-gray-500`). All
  greys share the cool tint. `primary` is the one brand colour, cobalt (a
  lighter blue in dark mode): main buttons, the labels of every other
  button (Copy, Clear, Paste, Upload), inline links, whatever is selected or
  active (options, checkboxes, the sidebar bar, a picked page, a drop target),
  card hover borders and the logo mark. Headings, body text, borders, focus
  rings, icon-only buttons and presets (`variant="preset"`) not in use stay
  neutral. A new token needs values for both themes and
  must pass the contrast test.
- **Type scale, four steps:** `text-base` (body, descriptions), `text-sm`
  (labels, buttons, hints, alert details, summaries), `text-xs` (compact
  metadata only: counters, badges, line numbers, captions; nothing under
  12px), `text-lg` (section headings on content pages). No arbitrary sizes
  like `text-[13px]`. The only exceptions are display headings, each in its
  shared component: page `<h1>`s `text-2xl sm:text-3xl` (`ToolHeader`,
  About, Privacy, Thanks, 404), the home and category hub `<h1>`s
  `text-3xl sm:text-4xl`, and the home page's section headings `text-xl`.
  Uppercase captions use `tracking-wider`. Inputs and text areas are 16px at
  every width: never add `text-sm` to an editable field.
- **Fonts:** Inter and IBM Plex Mono, self-hosted; code and data fields use
  `font-mono`.
- **Layout:** the home page, category hubs and tool pages start flush with the
  shell's left padding, with no extra indents. About, Privacy and Thanks are a centred
  `max-w-3xl` column with left-aligned text; the 404 and error cards are
  centred both ways.
- **States visible without colour alone:** the selected sidebar item has a
  bar; a selected segmented option is filled with primary; hovers that only
  swap one near-black for another underline instead; inline links use the
  shared `inlineLink` classes from `src/components/ui/inline-link.ts`; regex
  matches are underlined.
- **Focus:** keep the global focus outline as a fallback; a component with a
  visible `focus-visible:ring-*` may suppress its own outline.
- **Targets:** at least 24×24 CSS px, measured on the hit area, `tabIndex=-1`
  elements included.
- **Icons:** Font Awesome solid, imported per icon
  (`@fortawesome/free-solid-svg-icons/faX`), `aria-hidden="true"` when
  decorative.
- **Motion:** `prefers-reduced-motion` is handled globally; add no animation
  that bypasses it.
- **Theme:** light, dark or system via `next-themes` with `data-theme`; do
  not override the system preference. `global-error.tsx` sits outside the
  provider and uses inline styles with `matchMedia`.
- **Brand images** (OG card, icons, logo) are drawn in code by
  [`brand-image.tsx`](../src/lib/brand-image.tsx) from the shapes in
  `brand-mark.ts` and the colours in `globals.css`; never commit image files
  for them. Bump `OG_IMAGE_VERSION` in `site.ts` when the card changes, a
  change of `primary` included. A new icon also needs its entry in
  `siteIcons` (`metadata.ts`).

---

## 6. Accessibility

Enforced by browser tests: `filled-state-*`, `toolbar-overflow`, `contrast`,
`field-actions`, `field-labels`, `rsa-focus`, `sidebar-*`, `reduced-motion`.
If a test fails, fix the page; weakening the test breaks the site.

- Every tool has a `ToolLiveRegion`, and a second, _different_ result
  announces again.
- `ToolbarSelect` takes an `id` matched by its `ToolbarGroup`'s `htmlFor`; it
  fails to type-check without `id` or `ariaLabel`, deliberately. The visible
  label is the accessible name.
- The first heading on a tool page is its `<h1>`; sidebar captions are not
  headings.
- Manual tools move focus from the action button to the result on success.
- Controls fit with options open at 320, 375, 768, 1024 and 1280 px;
  populated cards do not overflow at 320, 360 and 375 px.
- Text and focus rings meet contrast in both themes.
- The mobile drawer makes the page inert; Escape and the backdrop return
  focus to the menu button; the run shortcut does nothing while the page is
  inert.

---

## 7. SEO, routing and analytics

- `NEXT_PUBLIC_SITE_URL` is required on Vercel and in CI; never add a
  localhost fallback for deployments.
- Repeated site-wide link lists (sidebar, footer, directory, category pages,
  related tools) use `prefetch={false}`, and so does any new one.
- Every page is indexable and listed in `sitemapPaths()`.
- Sitemap dates follow §3.7.
- Structured data names one author via `authorSchema`; its `@id` and
  `sameAs` stay identical to amaresh.me's.
- No HowTo JSON-LD; the steps stay visible on the page.
- Analytics are Vercel's page views and speed measurements, without cookies.
  **Never** send user input, search text, file names or clipboard contents,
  and add no tracker, cookie or consent banner without the owner's decision.

---

## 8. Security rules

- No `dangerouslySetInnerHTML` or raw HTML injection, anywhere.
- Do not relax the CSP in `next.config.ts` for pages. The only relaxations
  are scoped to workers, which take the CSP of their own script:
  `'wasm-unsafe-eval'` for `/pdf/`, and the DNS-over-HTTPS resolvers in
  `connect-src` for `/dns/` (owner-approved, for DNS Lookup). Every page
  keeps `connect-src 'self'`. A new resolver goes in `dns-resolvers.ts`, the
  one list the CSP, the worker check and the tool read.
  `'unsafe-inline'` in `script-src` is a deliberate, tested decision that
  keeps pages static: read
  [Core Decisions](architecture.md#core-decisions) before proposing nonces
  or SRI.
- No logging of payloads, secrets or file contents, to the console or
  analytics.
- Hashes, HMAC and TOTP use `@noble/hashes`, elliptic curve signatures use
  `@noble/curves` (`src/lib/ec-keys.ts` reads the keys), and text encodings
  use `@scure/base`: audited libraries, never our own implementation. AES and
  RSA stay on Web Crypto, whose native code resists timing attacks better
  than JavaScript can; noble has no RSA. Random values come from
  `crypto.getRandomValues`, never `Math.random`.
- Every runtime dependency is credited on the Thanks page
  (`src/lib/credits.ts`); a unit test fails until a new one is added.
- One owner-approved exception: `@noble/post-quantum`, pinned to an exact
  version, until browsers ship the post-quantum algorithms. It is
  self-audited only, so every tool using it says so in its footnote and FAQ.
  Its logic stays in `ml-kem.ts` (ML-KEM), `pq-signature.ts` (ML-DSA,
  SLH-DSA) and `x-wing.ts` (X-Wing), with hex and Base64 handling in
  `pqc-encoding.ts`, all tested against NIST ACVP vectors; X-Wing, an IETF
  draft with no NIST vectors, is tested against the draft's own vectors and
  labelled a draft on its page. Slow operations (SLH-DSA key generation and
  signing) run in a Web Worker. Review the release notes on every bump
  (Dependabot proposes them with the production group); never widen the pin
  to a range.
- Parsers of untrusted input bound their work (entity expansion, recursion
  depth, input size, regex time via a worker).
- UI and FAQ claims about encryption, signatures and verification match
  exactly what the code checks.

---

## 9. Refactors and improvements

- **Behaviour-preserving by default.** A refactor does not change what a user
  sees or what a function returns; if it does, it is a feature change, with
  tests and doc updates.
- **Extend the shared layer, don't fork it.** When two tools need the same
  thing, add it to `ToolFields`, `ToolScaffold`, a hook or `src/lib` and
  migrate both. No per-tool variants of shared components.
- **Move logic down, not up.** When a page grows logic, extract it to
  `src/lib` with tests.
- **Migrate consistently.** When a rule changes, change every tool it covers
  in the same series of commits. Tools left behind are listed under that rule
  in Architecture.
- **Remove what you replace.** Delete dead components, exports and files;
  `noUnusedLocals` and `noUnusedParameters` are on.
- **Shared core changes** (metadata, brand images, robots, Biome):
  compare with amaresh.me and note which project should follow.
- **Every bug fix gets a regression test** at the lowest level that can see
  it: a `src/lib` unit test for logic, a browser test for layout, focus or
  announcements.

---

## 10. Tooling, workflow and commits

- Toolchain, commands and CI are in [getting-started.md](getting-started.md).
  Path alias `@/*` → `src/*`; Biome handles lint, format and import order.
- `AGENTS.md`'s Next.js blocks are regenerated by `next dev`; commit them
  rather than deleting them.
- Commits: Conventional Commits, `type(scope): summary`, imperative and
  lower-case (`feat(pdf): …`, `fix(ui): …`, `test(e2e): …`, `docs: …`,
  `chore(deps): …`). The body explains _why_ and lists user-visible effects.
  Commits are signed and signed off (`git commit -s -S`).
- Work happens on `preview` (CI runs there) unless the owner has created a
  branch for a larger change. Do not push or open PRs unless asked.

---

## 11. Definition of done

- [ ] Only the files in §3.1 changed, or the owner approved a core change
- [ ] Logic in `src/lib` with unit tests; the page only orchestrates
- [ ] New tool: registry entry, icon, aliases, keywords, FAQ and route files
      as in §3.4–3.6
- [ ] Reading order and the seven UI rules followed (§4)
- [ ] Live region, focus, shortcut and stale-result behaviour correct
- [ ] Design system and accessibility rules met (§5, §6)
- [ ] Limits enforced and explained; errors visible; caveats in footnote and
      FAQ
- [ ] No payload leaves the browser; CSP untouched; no unsafe HTML; no
      logging
- [ ] A browser fixture (or dedicated test) drives it to a real result
- [ ] `last-modified.ts` bumped where visible content changed
- [ ] Docs updated (§3.9)
- [ ] Lint, unit tests, typecheck and build green; affected browser tests
      green locally (§3.10) and in CI
