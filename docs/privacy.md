# Privacy and Data Handling

What SuperTools does with your data, in concrete terms: what stays in the
browser, what the tools hold and wipe, what is stored, and what analytics
may receive.

## Core Promise

The content you give a tool is processed in your browser, not sent to a
server to be transformed. The one exception is DNS Lookup, which exists to
ask a DNS server (below). The promise covers:

- pasted text, and JSON, YAML, CSV and diff input
- uploaded files handled by local tools
- tokens, secrets, ciphertext and passphrases, including TOTP (2FA) secrets
  (the TOTP field and its codes are cleared when you leave the page,
  including into the back/forward cache)
- generated passwords, passphrases, UUIDs and Nano IDs (the passphrase
  wordlist is a script chunk from this origin, fetched when Passphrase mode
  is first chosen; which words you get is never sent anywhere)
- keys, certificates and other DER decoded by the ASN.1 / DER Decoder, which
  parses them in the page; a pasted private key is shown in full, as text the
  page cannot wipe
- ACVP vector and result files checked by the NIST ACVP Test Vector
  Validator, read and compared in a Web Worker in the tab
- PDF files, the passwords used to unlock or protect them, and the documents
  merged or split
- post-quantum keys and secrets, handled as below

### Secrets when you leave the page

A browser can keep a page to show it again on Back. The tools below clear
these first, and abandon work in progress that would bring them back. Settings
stay. This needs the page's scripts to have loaded: text typed before that is
not cleared. The post-quantum tools have
[their own table](#post-quantum-keys-and-secrets).

| Tool                        | Cleared on leaving                                               | Kept                                          |
| --------------------------- | ---------------------------------------------------------------- | --------------------------------------------- |
| AES Encryption & Decryption | Passphrase, plaintext, uploaded file, result and its download    | An st-aesgcm payload to decrypt, up to 1 MB   |
| RSA Sign & Verify           | Private key, generated signature, verdict                        | Message, an RSA public key, a typed signature |
| JWT Verifier & Signer       | Key, token, signed token, verdict                                | Header and payload to sign                    |
| JWT Decoder                 | Token and what it decoded to                                     | –                                             |
| Hash Generator              | HMAC key and HMACs                                               | Text or file, and its hashes                  |
| TOTP & 2FA Code Generator   | Secret and codes                                                 | –                                             |
| ASN.1 / DER Decoder         | Text or file, and the decoded tree                               | –                                             |
| TLS Certificate Decoder     | Text or file, any private key in it, and the certificate details | –                                             |
| URL Parser & Query Builder  | The URL and all its parts                                        | –                                             |
| Strong Password Generator   | The generated batch                                              | –                                             |
| QR Code Generator           | Text and its code                                                | –                                             |
| PDF Password Protector      | All passwords, and the protected PDF                             | The chosen file                               |
| PDF Password Remover        | The password, and the unlocked PDF                               | The chosen file, still locked                 |

The AES and ASN.1 tools also zero the file and decoded bytes they hold. Text
cannot be zeroed: it is dropped from the page, and stays in memory until the
browser discards it, as do copies made for the browser's own cryptography.
AES keeps a payload only if it is in exactly the format Encrypt writes, so raw
JSON, or a payload with anything added, is cleared. It cannot tell whether the
payload would decrypt.

### DNS Lookup

A web page cannot use the computer's own DNS, so DNS Lookup asks a public
DNS-over-HTTPS resolver: Cloudflare (1.1.1.1) or Google (8.8.8.8), as the
user picks. When Look up is selected, the browser sends the
DNS question (the domain and record type) from a worker straight to that
resolver; the resolver also sees the user's IP address, as any DNS provider
does. Nothing is sent while typing, nothing else is sent, and the SuperTools
server never sees the lookup. The worker is served from `/dns/` with a
Content-Security-Policy that allows only those hosts; every page keeps
`connect-src 'self'`, so no page can reach them. The resolvers are named in
`src/lib/dns-resolvers.ts`.

### Post-quantum keys and secrets

A private key the tools generate has no Copy button. In the key generators
it leaves the page only through an explicit Download; the simulator offers
no download at all. "Leaving the page" includes the browser keeping it for
Back.

| Tool                             | Hidden until Reveal                                                                          | Zeroed or dropped                                                                                                                                                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ML-KEM Key Generator             | The private key                                                                              | The private key bytes are zeroed and the keys dropped on Clear both, a new Generate or leaving the page                                                                                                                                                       |
| ML-KEM Encapsulate & Decapsulate | Shared secrets; the private key Load sample key pair makes                                   | Secrets are zeroed when replaced or on leaving. A pasted private key is decoded only to check or use it, and its bytes zeroed straight after. A private key pasted into the public key or ciphertext field is named as one, and that field emptied on leaving |
| ML-KEM Key Exchange Simulator    | Alice's private key. Both shared secrets are shown, so they can be compared (throwaway keys) | Key and secret bytes are zeroed on Start Over, a parameter-set change or leaving                                                                                                                                                                              |
| ML-DSA & SLH-DSA Key Generator   | The private key                                                                              | Zeroed on Clear both, a new Generate or leaving. Keys are made in a Web Worker in the same tab, and their bytes moved to the page rather than copied                                                                                                          |
| PQC Sign & Verify                | The private key Load sample key pair makes                                                   | A pasted private key is decoded as typed only to check its length, and those bytes zeroed at once; to sign it is decoded again, transferred to the signing worker and zeroed there once the signature exists. Leaving clears the private key field            |
| X-Wing                           | Shared secrets; a sample private key                                                         | Secret bytes are zeroed after use. Leaving drops the private key, the results, and a private key pasted into the wrong field                                                                                                                                  |

Zeroing covers the bytes a tool holds. A web page cannot wipe text: what is
in a field, strings JavaScript makes from it, downloaded files and other
copies the browser keeps stay until the browser discards them, so close the
tab when done.

## What This Promise Does Mean

- Formatting, parsing, encoding, decoding, conversion, and generation logic lives in client-executed code.
- The app does not require a server API for core tool operations.
- Sensitive payloads are not supposed to be shipped to a backend just to make the tool work.

## What This Promise Does Not Mean

It does not mean the site is a sealed box with no network activity at all. Like any web app, SuperTools still serves:

- HTML, JavaScript, CSS, fonts, and images
- static Next.js assets
- Vercel's analytics and performance scripts, from this origin

The important boundary is between serving the app and processing your payload.

The directory search on the home page is not tool input. It is written into
the address (`?q=`), so it appears in browser history and, like any address,
reaches this site with the page requests that follow (as the request URL or a
same-origin `Referer`). The privacy page says so beside the analytics notes.

## Telemetry

Vercel Analytics and Speed Insights measure page visits and performance
without cookies, so there is no consent banner. `Measurement.tsx` filters
event URLs through the public route list, which drops queries and unknown
paths. Hosting logs and HTTP request headers are separate from those event
fields. No tool input, search text or clipboard contents may be sent as an
event.

Google Analytics, its cookie banner and the `/cookies` page were removed on
2026-12-26. Anything that sets a cookie or adds a third-party host to the
Content-Security-Policy needs the owner's decision.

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
  tool or leave the page. If the browser keeps the page for Back, only the
  Password Remover and Protector drop it; the other PDF tools still show it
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
- the browser's normal cache for fetched assets

There are no cookies. Tool input is never stored — it lives in page memory and
is gone when you close the tab. `tests/e2e/privacy.test.ts` checks this, and
that a visit makes no request to another site.

## Contributor Rules

The rules that keep this promise — no payloads to remote services, no logging
of content, no claims broader than the code — are in the
[Agent Guide](agent-guide.md#1-ground-rules) and its
[security](agent-guide.md#8-security-rules) and
[analytics](agent-guide.md#7-seo-routing-and-analytics) sections.
