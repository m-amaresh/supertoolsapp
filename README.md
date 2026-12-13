# SuperTools

<p align="center">
  <a href="https://github.com/m-amaresh/supertoolsapp/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/m-amaresh/supertoolsapp/ci.yml?style=for-the-badge&label=CI&logo=github" />
  </a>
  <a href="https://www.supertoolsapp.com">
    <img src="https://img.shields.io/badge/Vercel-deployed-000000?style=for-the-badge&logo=vercel&logoColor=white" />
  </a>
  <br/>
  <img src="https://img.shields.io/badge/node-26.15.0-339933?style=for-the-badge&logo=node.js&logoColor=white" />
  <img src="https://img.shields.io/badge/Next.js-16.x.x-black?style=for-the-badge&logo=next.js&logoColor=white" />
</p>

A fast, privacy-first suite of developer utilities that run entirely in your browser. Tool inputs and files stay on your device.

## What You Get

- **39 browser-based tools** across generators, encoding, cryptography, PDF, data conversion, text processing, network, and time utilities
- **Client-side processing** — payloads (text, files, tokens, secrets) are transformed locally, never sent to a server
- **Consistent UX** — every tool follows the same scaffold, toolbar, status, and output patterns
- **Modern stack** — Next.js 16, React 19, TypeScript 7, Tailwind CSS 4, Biome, Vitest

### Tool Inventory

| Category            | Tools                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Generators**      | UUID Generator, Strong Password Generator, Lorem Ipsum Generator, QR Code Generator                                                                        |
| **Encode / Decode** | Base64, Base32, Base58 and Hex Encoders & Decoders, URL Encoder & Decoder, URL Parser & Query Builder, String Escape & Unescape, JWT Decoder               |
| **Crypto**          | Hash Generator, CRC32 Checksum Calculator, AES Encryption & Decryption, RSA Sign & Verify, JWT Verifier & Signer, TLS Certificate Decoder                  |
| **PDF**             | PDF Password Remover, PDF Password Protector, PDF Merger, PDF Splitter, PDF Compressor, PDF Page Rotator, PDF to Image, Image to PDF, PDF Metadata Remover |
| **Data**            | JSON Formatter & Validator, YAML to JSON Converter, XML Formatter & Validator, CSV to JSON Converter, Number Base Converter, Color Converter               |
| **Text**            | Text Diff Checker, Case Converter, Regex Tester                                                                                                            |
| **Network**         | CIDR / Subnet Calculator                                                                                                                                   |
| **Time**            | Unix Timestamp Converter, Cron Expression Parser & Builder                                                                                                 |

The categories match the site's sidebar and `/tools/category/*` pages; names come from [`src/lib/tools.ts`](src/lib/tools.ts).

## Quick Start

**Requirements:** Node.js `26.15.0`, pnpm `12.29.0`

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3100`.

## Commands

| Command          | Purpose                                      |
| ---------------- | -------------------------------------------- |
| `pnpm dev`       | Start dev server on port 3100                |
| `pnpm build`     | Production build                             |
| `pnpm start`     | Serve production build                       |
| `pnpm lint`      | Lint and format check (Biome)                |
| `pnpm format`    | Auto-format (Biome)                          |
| `pnpm test:run`  | Run unit tests                               |
| `pnpm test:e2e`  | Run browser tests (needs `pnpm build` first) |
| `pnpm typecheck` | Type-check without emitting                  |

## Privacy Model

Tool payloads — JSON, YAML, CSV, regex input, secrets, tokens, ciphertext, passphrases, generated passwords, uploaded files — are processed locally in the browser. The app does not send them to any backend service.

Vercel Analytics and Speed Insights measure visits and performance. Where configured, Google Analytics uses Advanced Consent Mode v2 for limited cookieless measurement before a decision and after refusal or withdrawal. Accepting enables analytics cookies and tool selection and copy events. The browser remembers either decision for 180 days.

Deployments with Google Analytics require the [GA4 launch checklist](#ga4-launch-checklist).

## Project Layout

```
src/
  app/              Routes, layouts, metadata, global styles, tool pages
  components/       App shell, header, sidebar, shared tool scaffold
  components/ui/    shadcn/ui primitives (button, input, select, etc.)
  hooks/            Shared client hooks (tool state, clipboard, announcements,
                    run shortcut, pdf.js document loading)
  lib/              Tool logic, navigation, SEO, consent and analytics
  assets/brand/     Self-hosted Inter and IBM Plex Mono plus SIL OFL licenses

public/pdf/         qpdf Web Workers (hand-written, tracked); qpdf.js / qpdf.wasm
                    copied in at dev/build time
public/pdfjs/       pdf.js worker for PDF previews (copied in, gitignored)
public/consent/     Vendored Silktide consent manager
scripts/            Build helpers that copy the qpdf and pdf.js assets
tests/e2e/          Browser tests against the production build
docs/               Project documentation
```

## Stack

| Layer           | Technology                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| Framework       | Next.js 16 (App Router)                                                                                 |
| Language        | TypeScript 7                                                                                            |
| Styling         | Tailwind CSS 4 + shadcn/ui                                                                              |
| Icons           | Font Awesome 7 (tree-shaken path imports)                                                               |
| Theming         | next-themes (light, dark, system)                                                                       |
| Crypto          | Web Crypto API (AES-GCM, RSA, SHA-1/2, HMAC); @noble/hashes for SHA-3 (audited, pure JS)                |
| PDF             | qpdf 12 compiled to WebAssembly (runs in a Web Worker); pdf.js for page previews                        |
| Lint & Format   | Biome                                                                                                   |
| Tests           | Vitest (unit), Vitest + playwright-core with Chromium (browser)                                         |
| Package Manager | pnpm                                                                                                    |
| Deployment      | Vercel (optional analytics + speed insights)                                                            |
| Consent         | [Silktide Consent Manager](https://github.com/silktide/consent-manager) (MIT), vendored and self-hosted |

## Environment Variables

Local development works without configuration.

| Variable                        | Purpose                                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`          | HTTP(S) origin for canonicals, sitemap and structured data. Required on Vercel and in CI. Local fallback is `http://localhost:3100`.  |
| `NEXT_PUBLIC_GITHUB_REPO_URL`   | Optional public HTTPS repository link without credentials, query or fragment. Defaults to this repository.                            |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Optional direct GA4 ID such as `G-XXXXXXXXXX`. Missing or invalid IDs and Vercel previews disable Google, its CSP hosts and Silktide. |

The site uses checked-in shadcn/ui components. Building requires neither the shadcn CLI nor a connection to Google Fonts.

## Pre-Merge Checklist

```bash
pnpm lint
pnpm test:run
pnpm typecheck
pnpm build
pnpm test:e2e
```

All five must pass before merging. `test:e2e` serves the build from the step before it.

The CI workflow runs on matching pushes to `preview` and pull requests targeting it. Its path filters cover source, public assets, tests, scripts, dependencies, build configuration and the CI workflow. Documentation-only changes and pushes to `main` skip automatic CI. Manual dispatch is available.

The quality job runs Biome, TypeScript and unit tests. The build job sets the canonical origin and a placeholder GA4 ID, builds static pages and runs the existing Chromium suite against `next start`. Use a test ID for local consent checks. Without an ID the browser suite skips GA-specific assertions. Install Chromium locally with `pnpm exec playwright-core install chromium` if needed.

## GA4 Launch Checklist

- [ ] **Before deployment**, open the production web stream in GA4 Admin. Under **Enhanced measurement → Page views → Show advanced settings**, turn off **Page changes based on browser history events** and save. SuperTools sends its own page views. Leaving this on can double-count navigation.
- [ ] In a separate test stream with the same settings, use DebugView or Tag Assistant to confirm one `page_view` per initial load, link navigation, Back and Forward. Check that `page_location` matches the destination. Query-only and fragment-only changes should produce no new views.
- [ ] Complete the [consent, redaction and event checks](docs/privacy.md#ga4-admin-and-launch-checks).

## Documentation

Detailed guides live in [`docs/`](docs/):

1. [Getting Started](docs/getting-started.md) — setup, commands, local expectations
2. [Privacy & Data Handling](docs/privacy.md) — the privacy contract and contributor rules
3. [Architecture](docs/architecture.md) — layers, tool page pattern, design decisions
4. [Technical Reference](docs/technical-reference.md) — hooks, utilities, SEO, testing, security
5. [Tool Catalog](docs/tool-catalog.md) — full route inventory and product direction

## Author

Built and maintained by [Amaresh Mohapatra](https://www.amaresh.me).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The short version:

- Keep tool processing client-side
- Put transformation logic in `src/lib/`, not in page components
- Preserve the shared tool scaffold and interaction model
- Add defensive limits for expensive operations
- Do not weaken privacy or security claims
- Update docs when behavior changes
