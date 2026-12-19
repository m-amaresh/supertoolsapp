# Privacy and Data Handling

Privacy is a product feature in SuperTools, not a marketing footnote. This page explains what that means in concrete terms.

## Core Promise

For normal tool usage, SuperTools is designed so the content you provide is processed locally in the browser rather than being sent to a backend service for transformation.

Examples include:

- pasted text
- uploaded files handled by local tools
- JSON, YAML, CSV, and diff input
- tokens, secrets, ciphertext, and passphrases, including TOTP (2FA) secrets (the TOTP field and its codes are cleared when the page is left, including into the back/forward cache)
- generated passwords, passphrases, UUIDs and Nano IDs (the passphrase wordlist is a script chunk served from this origin, fetched when Passphrase mode is first chosen; which words you get is never sent anywhere)
- generated ML-KEM key pairs: the private key is not rendered until Reveal, has no Copy button, leaves the page only through an explicit Download, and the tool zeroes the private key bytes it holds and drops the keys on Clear both, a new Generate or leaving the page, including when the browser keeps the page for Back; ML-KEM shared secrets, and the private key Load sample key pair makes in Encapsulate & Decapsulate, are likewise hidden until Reveal; secrets are zeroed when replaced or left, a pasted private key is decoded only to check or use it and its bytes zeroed straight after, and a private key pasted into the public key or ciphertext field is named as one and that field emptied when the page is left. A web page cannot wipe text: what is in a field, strings JavaScript makes from it, downloaded files and other copies the browser keeps
- the ML-KEM key exchange simulator's throwaway keys and secrets: both shared secrets are shown so they can be compared, Alice's private key stays hidden until Reveal and has no Copy button, and starting over, changing the parameter set or leaving the page zeroes the key and secret bytes the tool holds
- generated ML-DSA and SLH-DSA key pairs, handled like ML-KEM key pairs: the private key is not rendered until Reveal, has no Copy button, leaves the page only through an explicit Download, and is zeroed on Clear both, a new Generate or leaving the page. Keys are made in a Web Worker in the same tab, and their bytes are moved to the page rather than copied
- messages, files, keys and signatures in PQC Sign & Verify: a pasted private key is decoded as it is typed only to check its length, and those bytes are zeroed at once; to sign it is decoded again, transferred to the signing worker and zeroed there once the signature exists; the private key from Load sample key pair stays hidden until Reveal, and leaving the page clears the private key field
- X-Wing keys and secrets, handled as in ML-KEM Encapsulate & Decapsulate: shared secrets and a sample private key are hidden until Reveal, secret bytes are zeroed after use, and leaving the page drops the private key, the results, and a private key pasted into the wrong field
- keys, certificates and other DER decoded by the ASN.1 / DER Decoder, which parses them in the page; a pasted private key is shown in full, as text the page cannot wipe
- ACVP vector and result files checked by the NIST ACVP Test Vector Validator, read and compared in a Web Worker in the tab
- PDF files, the passwords used to unlock or protect them, and the documents merged or split

## What This Promise Does Mean

- Formatting, parsing, encoding, decoding, conversion, and generation logic lives in client-executed code.
- The app does not require a server API for core tool operations.
- Sensitive payloads are not supposed to be shipped to a backend just to make the tool work.

## What This Promise Does Not Mean

It does not mean the site is a sealed box with no network activity at all. Like any web app, SuperTools still serves:

- HTML, JavaScript, CSS, fonts, and images
- static Next.js assets
- optional analytics or performance scripts when enabled in deployment
- the consent banner's own script and stylesheet, served from this origin

The important boundary is between serving the app and processing your payload.

The directory search on the home page is not tool input. It is written into
the address (`?q=`), so it appears in browser history and, like any address,
reaches this site with the page requests that follow (as the request URL or a
same-origin `Referer`). The privacy page says so beside the analytics notes.

## Telemetry

### Vercel Analytics and Speed Insights

These run independently of the Google preference and measure page visits
and performance without analytics cookies. The client filters event URLs
through the public route list. Hosting logs and HTTP request headers are
separate from those event fields.

### Google Analytics

A valid `NEXT_PUBLIC_GA_MEASUREMENT_ID` enables **direct gtag.js** outside
Vercel previews. The script host is googletagmanager.com. There is no GTM
container. Use only this installation for the stream.

The inline bootstrap queues [Advanced Consent Mode defaults](https://developers.google.com/tag-platform/security/guides/consent)
before configuration. Advertising storage, ad user data, ad personalization
and personalization storage stay denied. Functionality and security storage
are granted. Analytics storage starts denied unless a current affirmative
choice can be read. Google Signals and ad personalization signals are disabled.

Google can receive [cookieless measurements](https://developers.google.com/tag-platform/security/concepts/consent-mode)
before a choice, after rejection and after withdrawal. These can include
page information, browser details and temporary identifiers. A network
connection also reveals an IP address. Blocking the script leaves tools usable.

The self-hosted Silktide v2 UI collects decisions. The adapter in
`src/lib/analytics-consent.ts` connects the instance's batch save and checkbox
reads to a single localStorage record. Recheck these methods and selectors
when updating the vendor. `src/lib/consent-record.ts` defines the policy
version and 180-day renewal period. Bump the version for a material change
of purpose or notice. Preserve a dated copy of each notice and configuration.

- Only explicit answers update the decision timestamp. Grants and refusals
  expire equally. Old boolean keys, unknown versions, malformed records,
  future dates and expired decisions cannot authorize cookies.
- Same-origin tabs read the current record on storage changes and resume.
  Timers recheck expiry while open. Suspended tabs and incorrect device clocks
  can delay expiry. Withdrawal clears accessible root-path `_ga` and `_ga_*`
  cookies on the host and parent domains. It cannot erase past reports.
- A failed save leaves the current tab denied. On withdrawal the adapter also
  attempts to remove a stale grant. If removal fails, other tabs or a reload
  may still see it. Clear site data in browser settings to reset the choice.

### GA4 Admin and launch checks

1. **Before deploying**, go to **Data streams → Web → Enhanced measurement →
   Page views → Show advanced settings** and turn off **Page changes based on
   browser history events**. Keep other reviewed measurement features enabled.
   The app sets `send_page_view: false` and sends an explicit `page_view` on
   initial render and each pathname change. [Google's page view guide](https://developers.google.com/analytics/devguides/collection/ga4/views)
   explains why the stream setting is also required; leaving it on
   double-counts navigation. Confirm one event per destination in DebugView,
   including Back and Forward, with a `page_location` matching the
   destination. Query and hash
   changes should not trigger a new view. The app sends no manual scroll,
   outbound click or file download events.
2. Disable site search and form interactions. Disable automatic user-provided
   data collection. Review outbound and download tracking with local blob
   links and disable any rule exposing private filenames, destinations or
   link labels. Never register tool content as an event parameter.
3. Enable [email and query redaction](https://support.google.com/analytics/answer/13544947)
   for `q`, `category` and any sensitive parameters used upstream. App-supplied
   page locations use known paths only and the GA referrer is blank.
   Directory search is still present in browser history. Enhanced Measurement
   can supply its own URL fields. Verify actual stream requests for query,
   fragment, referrer and search leakage before rollout.
4. Register **tool_id** as an event-scoped custom dimension. Values come
   exclusively from the registry, for example `data/json`. **tool_select**
   records a directory selection, including a single-match Enter shortcut.
   **tool_copy** records a successful shared clipboard write. Both require
   verified analytics consent. Consider only `tool_copy` as a key event if
   copying is a meaningful outcome. It does not measure every successful use.
5. Verify these settings with Tag Assistant and a separate test stream.
   Check consent transitions, cookies, duplicate tags, DebugView, retention,
   linked products and advertising settings. Never test with real secrets.

The device stores only the latest choice. It can be edited or deleted and
provides no independent audit trail, identity verification or proof of the
notice displayed. Have the site owner assess regional requirements for
cookieless traffic, disclosures, retention, transfers and evidence of consent.
If durable proof is required, design a minimized receipt and deletion policy
before collecting additional data.

## The PDF Tools

The PDF tools are worth calling out, because this is the category where hosted
tools most often claim privacy they do not deliver. Most online PDF unlockers
and protectors upload the document _and its password_ to a server, and most
online mergers, splitters, compressors and converters upload every file —
contracts, statements, scans, photos — purely to staple pages together, pull
them apart, shrink them or change their format.

These do not. The tools that rewrite a PDF — remove or add a password, merge,
split, compress, rotate, organize, flatten, number, watermark and strip metadata — read each file with
`File.arrayBuffer()`, transfer it into a Web Worker, and process it there with
a WebAssembly build of qpdf. PDF to Image draws pages with pdf.js on the page,
PDF to Text and Compare PDFs read the text layer with pdf.js on the page, and
Image to PDF assembles the document in the page's own JavaScript.
Specifically:

- neither the PDFs, the images nor any password is ever sent over the network
- the worker is created per attempt and terminated as soon as it answers, which
  releases the WASM memory holding the files
- the result is handed back as a blob URL that is revoked when you clear the
  tool or leave the page
- `qpdf.wasm` is served same-origin from `public/pdf/`, so `connect-src 'self'`
  remains unchanged and there is no CDN in the path

Page previews are drawn by pdf.js, whose worker is also served same-origin,
from `public/pdfjs/`.

No PDF tool needs a server to do its work. That is not the same as working
offline: each run starts a fresh engine, and the browser may revalidate the
engine's files with the site before reusing them, so most tools need a
connection while in use. Image to PDF, which loads nothing after the page, is
the exception.

## Browser Storage

SuperTools keeps browser-stored state minimal. In practice that means:

- your theme preference
- where enabled, `supertools.analytics` with `version`, `granted` and `decidedAt` (Unix milliseconds), plus Silktide’s necessary-storage flag
- the browser's normal cache for fetched assets

and, only if you accept analytics, Google Analytics' own cookies. Tool input is
never stored — it lives in page memory and is gone when you close the tab.

That does not change the privacy model, but it is still worth being explicit about what the app stores locally.

## Contributor Rules

The rules that keep this promise — no payloads to remote services, no logging
of content, no claims broader than the code — are in the
[Agent Guide](agent-guide.md#1-ground-rules) and its
[security](agent-guide.md#8-security-rules) and
[analytics](agent-guide.md#7-seo-routing-and-analytics-rules) sections.
