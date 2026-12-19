# Technical Reference

How the shared pieces work: the hooks, the SEO system and the testing
strategy. These are the details that are easy to forget and expensive to
relearn. Commands and
toolchain versions are in [Getting Started](getting-started.md); the rules for
building on these are in the [Agent Guide](agent-guide.md); security rules are
in its [section 8](agent-guide.md#8-security-rules).

## Shared Hooks

### `useToolState`

File: [`src/hooks/useToolState.ts`](../src/hooks/useToolState.ts)

Use this when a tool has the common trio of:

- `input`
- `output`
- `error`

It also provides a standard clear handler. Use `useGuardedPaste` for clipboard reads. If a tool has multiple primary inputs or more complex validation, use custom state instead of forcing everything through this hook.

### `useLiveResult`

[`useLiveResult`](../src/hooks/useLiveResult.ts) takes a memoized
`compute` callback and options, and returns `{ value, pending }`.

- Include every input and setting in the callback's dependencies.
- Pass `null` instead of the callback when there is nothing to compute
  (empty or oversized input). The result then clears immediately, so Clear
  removes Copy and Swap at once.
- `key` names the settings the callback uses (`${mode}|${indent}`). A result
  is shown only under the key it was computed with, so a mode change never
  shows the previous output under the new labels.
- While edits are pending, the previous result for the same key stays on
  screen, so the output does not blank on every keystroke. `pending` is
  true until the new answer arrives. Hide verdicts such as "Valid JSON"
  while `pending` is true: a verdict disappears when its input changes.
  Disable actions that reuse the output (`Use as input`, `Swap`) and its
  `Copy` while `pending` is true too, so the previous input's result never
  replaces a newer edit or reaches the clipboard as if it were current.
- `delayMs` (default 300) waits for edits to pause. Zero suits fast or
  asynchronous work. `useAttempt` discards late answers.
- `onError` turns a thrown error or rejected promise into a result. Define
  it at module scope. Text conversions use `textFailure(fallback)` and the
  shared `TextResult` type. Without `onError`, a failure clears the result
  and is passed to `reportError`.

Use a disposable worker when the computation itself needs cancellation.

### `useCodecTool`

[`useCodecTool`](../src/hooks/useCodecTool.ts) holds the state of a paired
encoder/decoder: Base64, Base32, Hex and URL. The page memoizes `convert(text,
mode)` with the settings it reads, and optionally `encodeFile(file)` with the
settings that change file output. The hook returns the input, direction,
output, error, guarded `paste`, `swap`, `clear` and `uploadFile`.

- Text output is derived as you type. Conversion errors become the error.
- A file result stays until an edit, Paste, direction change, Swap or Clear,
  or until a setting changes `encodeFile`. Each of those abandons a read in
  progress. A file over `maxUploadBytes` is refused without disturbing a read
  already accepted.

### `useClipboard`

File: [`src/hooks/useClipboard.ts`](../src/hooks/useClipboard.ts)

Provides:

- clipboard copy feedback: `copied` and `failed`, each for a few seconds,
  and `reset`. `CopyButton` resets when its text changes, so "Copied" never
  sits beside a value that was not copied, and a refused write says so
  (visibly and to screen readers) with how to copy by hand.
- clipboard read support
- transient paste error state

`useGuardedPaste(value, apply, onStart?)` handles Paste for one field and
returns `{ paste, pasteError, cancel }`. Reading the clipboard can wait on a
permission prompt; without the guard, a paste that resolves after Clear
writes the cleared text back.

- `paste` passes the text to `apply` (the field's normal update) only if
  `value` has not changed at all since Paste was pressed (a revision counts
  every change, so typing and clearing back to the same text still counts),
  no newer paste or `cancel()` came since, and the tool is still mounted. A
  late refusal is dropped the same way.
- `onStart` runs synchronously when Paste is pressed, before the clipboard
  is read: use it to cancel a pending file read or sample generation.
- Call `cancel` when the field's source changes without its text changing,
  such as a file being chosen, even if the file then fails validation.
- Apply a new value, or clear a completed verdict, only when the clipboard
  read succeeds. Mode changes made while waiting still apply.
- The returned `paste` keeps its identity and uses the latest `onStart` and
  `apply`. A tool with two pasteable fields calls the hook once per field.

### `useAttempt`

File: [`src/hooks/useAttempt.ts`](../src/hooks/useAttempt.ts)

An attempt counter for asynchronous work that must not outlive its inputs,
such as reading a chosen file. `begin()` returns a token, `isCurrent(token)`
says whether the attempt may still publish, and `invalidate()` abandons the
attempt in flight; unmounting invalidates too. The file-capable text tools
call `invalidate` on every edit, Paste, mode change and Clear, and check
`isCurrent` after every `await` of a file read, including in its `catch` and
`finally`.

### `useAnnouncement` and `useAnnouncer`

File: [`src/hooks/useAnnouncement.ts`](../src/hooks/useAnnouncement.ts)

Produce the sentence a tool feeds to `ToolLiveRegion`.

- `useAnnouncement(message, delayMs, token)` — for live tools. Debounced, so
  typing does not produce a stream of interruptions.
- `useAnnouncer()` — for manual tools. Returns `[message, announce]`; call
  `announce` on the success path.

Both exist because a screen reader only speaks a live region whose text
actually changes. A summary describing a size or a count is identical for two
different results, so `useAnnouncement` takes a `token` identifying the result
itself and alternates an invisible zero-width space when the token moves but the
sentence does not. `useAnnouncer` does the same for a repeated action —
generating five UUIDs twice would otherwise announce once and then fall silent.

### `usePdfDocument`

File: [`src/hooks/usePdfDocument.ts`](../src/hooks/usePdfDocument.ts)

Opens a PDF with pdf.js (imported dynamically, so the renderer only loads once
a file is picked), holds it while pages are drawn, and destroys it when the
file changes or the component unmounts. A load that finishes after a newer file
was picked is discarded rather than allowed to tear down the newer document.
Used by the page previews, the viewer dialog and the merger's cover thumbnails.

### `usePdfResult`

File: [`src/hooks/usePdfResult.ts`](../src/hooks/usePdfResult.ts)

The run state every single-download PDF tool shares: working, error and
result, and the lifetime of the result's blob URL. `reset()` drops the result
and stops a run in flight; call it on every input change. `begin()` starts a
run and returns a handle whose `fail`, `succeed` and `setCancel` do nothing
once an edit, Clear, another run or unmount has superseded it, so a page never
compares attempt numbers by hand. `succeed(blob, describe)` makes the URL,
publishes the result and moves focus to the Download link (`resultRef`).
`setCancel` takes whatever stops the engine (a run's `cancel`, or a worker's
`terminate`). `finish(result)` ends a run with a result that offers no file
(`url: null`), leaving focus to the page: Compress uses it when the output is
no smaller. The URL is revoked when replaced, on reset and on unmount. Used by
Rotate, Metadata, Flatten, Organize, Compress, Merge, Protect and Unlock, and
by `usePdfStamp` for the stamping tools. Image to PDF keeps its own run state:
image decoding cannot be cancelled, so a new run waits for the previous one,
and it reports progress image by image.

Pair it with `ToolDownload` (the result row). `PdfFileField` (the "PDF to …"
header with Replace and Clear, the drop zone and the chosen file) is the
field every single-PDF tool uses, including those that make several files or
text: Split, PDF to Image and PDF to Text.

### `useWorkerRun`

File: [`src/hooks/useWorkerRun.ts`](../src/hooks/useWorkerRun.ts)

One Web Worker per request. `start(create, request, transfer, handlers)` ends
any earlier worker, creates a fresh one (a constructor that throws reaches
`onFailure`, as does a load or send failure), sends the request and routes
its messages to `onMessage`; return `"continue"` from it for a progress
message. An answer from a replaced or cancelled worker goes to `onStale`
instead, where key generators zero the private key it carries. `cancel()`
ends the worker; so does unmount. Pass the worker as a factory,
`() => new Worker(new URL("./x.worker.ts", import.meta.url))`, so the
bundler still sees its URL. Busy state, messages and focus stay in the
page. Used by ML-DSA keygen, the ACVP validator and Sign & Verify.

### `useWipeOnPageHide`

File: [`src/hooks/useWipeOnPageHide.ts`](../src/hooks/useWipeOnPageHide.ts)

`useWipeOnPageHide(onLeave)` runs `onLeave` on `pagehide`, inside
`flushSync`, so a page the browser keeps for Back (where unmount never runs)
is frozen without the secrets `onLeave` zeroes and drops. The latest
`onLeave` is called, so it reads the component's current state directly. Every
tool that holds a secret uses it: TOTP and the six post-quantum pages.

### `useRunShortcut` and `useFocusResult`

File: [`src/hooks/useRunShortcut.ts`](../src/hooks/useRunShortcut.ts)

For manual tools only; live tools need neither.

- `useRunShortcut(run, enabled)` — binds ⌘/Ctrl+Enter. Pass `enabled` matching
  whatever disables the visible button: a shortcut that runs an action the UI
  presents as unavailable is a bug.
- `useFocusResult()` — returns `[ref, requestFocus]`. Attach `ref` to whatever
  _is_ the result for the current mode, which is not always one element: RSA's
  outcome is the signature box when signing and the verdict when verifying,
  where that same box is an input. **Call `requestFocus` only on the success
  path** — the request stands until a target renders, so requesting it at the
  top of a handler focuses whichever target happens to exist, even after a
  failure.

## Common Utilities

### Constants

File: [`src/lib/constants.ts`](../src/lib/constants.ts)

Shared values such as text encoding options and input thresholds belong here instead of being repeated across tools.

### Class Merging and Small Helpers

File: [`src/lib/utils.ts`](../src/lib/utils.ts)

This is the right place for narrow reusable helpers like class merging and strict integer parsing.

## SEO and Indexing

Relevant files:

- [`src/lib/site.ts`](../src/lib/site.ts) — site URL, repository link, author entity
- [`src/lib/tools.ts`](../src/lib/tools.ts) — tool names, descriptions and categories
- [`src/lib/seo.ts`](../src/lib/seo.ts)
- [`src/lib/tool-seo.ts`](../src/lib/tool-seo.ts) — per-tool FAQ and how-to copy
- [`src/lib/last-modified.ts`](../src/lib/last-modified.ts) — sitemap `lastmod` dates
- [`src/app/sitemap.ts`](../src/app/sitemap.ts)
- [`src/app/robots.ts`](../src/app/robots.ts)

Important details:

- **`NEXT_PUBLIC_SITE_URL` is required for deployments.** On Vercel or in CI,
  `getSiteUrl()` throws if it is unset, so the build fails rather than shipping
  localhost canonicals. Locally it falls back to `http://localhost:3100`.
- **Tool names live in one place.** A tool page's `<h1>` comes from
  `toolName(href)`, and its FAQ heading and `WebApplication` name are built from
  the same entry, so the sidebar, page title, heading and structured data cannot
  disagree. `toolName` throws for an unknown route.
- **`lastmod` tracks real content changes** (when to bump: Agent Guide
  [§3.7](agent-guide.md#37-sitemap-date)). Tool pages share
  `TOOL_PAGES_LAST_MODIFIED`; every other sitemap page needs its own entry,
  and a missing one throws. A unit test checks that every sitemap URL
  resolves to a valid date that is not in the future.
- **Site-wide links use `prefetch={false}`.** The sidebar, footer, home grid,
  category pages and related-tools block link to every tool from every page.
  With prefetching on, each page view triggered dozens of `?_rsc=` requests that
  crawlers followed and counted against the crawl budget. Keep it off for any
  new link list that repeats across pages.
- **Related tools spread links across a category.** Each tool page
  recommends the same-category tools that follow it in sidebar order, wrapping
  round, then featured tools from other categories
  ([`related-tools.ts`](../src/lib/related-tools.ts)). Taking siblings from the
  top of the category instead meant every page in a large category linked to
  the same first six tools and the rest were never recommended. A unit test
  fails if any tool with a sibling is left unlinked. A tool alone in its
  category (the CIDR calculator) is only recommended if it is featured.
- **Structured data names one author.** The Organization lists Amaresh
  Mohapatra as `founder` and every tool's `WebApplication` names the same person as
  `author`, both using `authorSchema` from `site.ts`. Its `@id` is the one
  amaresh.me gives the same person, so keep the two sites' `@id` and `sameAs`
  in step.
- **The 404 page has no canonical.** It sets `canonical: null`, so it cannot
  point search engines at the home page as a duplicate.

## Testing Strategy

Most regression coverage lives next to the pure logic in [`src/lib`](../src/lib). That is intentional:

- it keeps tests fast
- it avoids over-coupling tests to page markup
- it protects the logic that is easiest to regress silently

When a user-facing bug comes from parsing, conversion, validation, or flag handling, start by writing a small lib-level regression test.

Browser tests in [`tests/e2e`](../tests/e2e) cover what unit tests cannot:
control clipping at 320, 375, 768, 1024 and 1280 px, colour contrast in both themes, live-region
announcements, focus, consent ordering, reduced motion, and the PDF tools end
to end — including comparisons of the page-selection parser against real qpdf
output. They drive Chromium, Firefox or WebKit (`E2E_BROWSER`) through
`playwright-core` against the production build; `tests/e2e/browser.ts`
holds the per-engine differences.

`tests/e2e/js-budget.test.ts` reads the same build and holds every
prerendered page's initial JavaScript (module scripts, gzipped; the
`noModule` polyfill chunk is not downloaded by modern browsers) under 310 KB.
Parsers, engines and archives load on first use (`yaml`, `sql-formatter`,
`jszip`, qpdf, pdf.js), so a page over budget has usually imported one
eagerly. Measured on 2026-12-19, the shared baseline is about 200 KB:
React DOM (73 KB), the Next.js runtime (46 KB), the tool registry for the
sidebar (27 KB), Font Awesome with the Radix primitives, and the consent
manager.
