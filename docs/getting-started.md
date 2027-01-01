# Getting Started

Setup, commands, toolchain and deployment configuration. For where code goes
and how to build a tool, see the [Agent Guide](agent-guide.md).

## Requirements

- Node.js `26.15.1` — pinned in `.github/actions/setup/action.yml`, the setup
  step every CI job shares. `package.json`'s `engines` stays at `26.x`, the
  form Vercel uses to pick the runtime's major version.
- pnpm `12.30.1` — pinned only in `package.json`'s `packageManager` field; CI
  reads it from there. The lockfile records it too, so commit the lockfile
  change `pnpm install` produces.

## Install and Run

```bash
pnpm install
pnpm dev
```

Then open `http://localhost:3100`. `dev` and `build` first copy the qpdf
engine and the pdf.js worker into `public/` (see
[Architecture](architecture.md#webassembly-and-the-pdf-tools)).

## Commands

| Command                 | Purpose                                       |
| ----------------------- | --------------------------------------------- |
| `pnpm dev`              | Start dev server on port 3100                 |
| `pnpm build`            | Production build                              |
| `pnpm start`            | Serve production build                        |
| `pnpm lint`             | Lint and format check (Biome)                 |
| `pnpm format`           | Auto-format (Biome)                           |
| `pnpm test:run`         | Unit tests (`src/lib`, `scripts`)             |
| `pnpm test:e2e`         | Every browser test (needs `pnpm build` first) |
| `pnpm test:e2e:changed` | Only those that unpushed changes affect       |
| `pnpm test:e2e:firefox` | Browser tests in Firefox                      |
| `pnpm test:e2e:webkit`  | Browser tests in WebKit (Safari)              |
| `pnpm browsers:install` | Download Chromium, Firefox and WebKit         |
| `pnpm typecheck`        | Type-check without emitting                   |

Browser tests:

- `test:e2e` refuses to run against `next dev`: the layout defects it guards
  are properties of the built CSS.
- It runs in Chromium unless `E2E_BROWSER` says `firefox` or `webkit`; the
  three engines cover Chrome, Edge, Firefox, Safari and every iOS browser.
- Install the three browsers with `pnpm browsers:install`, and again after
  each playwright-core update: the tests use the builds made for the
  installed version, as CI does (WebKit on Linux may also need
  `sudo pnpm exec playwright-core install-deps webkit`).
- The real-touch sidebar tests need the Chrome DevTools Protocol and run in
  Chromium only.
- In WebKit the tests drop `upgrade-insecure-requests` from responses,
  because WebKit, unlike the others, upgrades plain `http://localhost` to
  HTTPS.

## Required Validation

```bash
pnpm lint
pnpm test:run
pnpm typecheck
pnpm build
pnpm test:e2e:changed
```

The first four must pass locally. The browser tests come last because they
serve the build from the step before. `test:e2e:changed` runs the ones the
change affects ([Agent Guide §3.10](agent-guide.md#310-validate)); CI does the
same in all three engines and must be green before merging. A green `test:run`
on its own says nothing about layout, focus or announcements.

## Stack

| Layer         | Technology                                                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework     | Next.js 16 (App Router), React 19                                                                                                                                                   |
| Language      | TypeScript 7 (`strict`, `noUnusedLocals`, `noUnusedParameters`)                                                                                                                     |
| Styling       | Tailwind CSS 4, tw-animate-css and checked-in shadcn/ui components                                                                                                                  |
| Fonts         | Inter and IBM Plex Mono, self-hosted in `src/assets/brand/` (no Google Fonts at build or runtime)                                                                                   |
| Icons         | Font Awesome 7 (tree-shaken path imports)                                                                                                                                           |
| Theming       | next-themes (light, dark, system)                                                                                                                                                   |
| Crypto        | @noble/hashes for hashes, HMAC and TOTP; @noble/curves for ECDSA and Ed25519; Web Crypto API for AES-GCM and RSA                                                                    |
| Encodings     | @scure/base for Base32, Base58, Base64 and hex                                                                                                                                      |
| Post-quantum  | @noble/post-quantum, pinned to an exact version (owner-approved exception; see the agent guide, §8)                                                                                 |
| PDF           | qpdf compiled to WebAssembly in Web Workers; pdf.js (pdfjs-dist) for previews, rendering and text, its worker copied to `public/pdfjs/` at build; jszip for "Download all" archives |
| Data          | yaml for YAML parsing and writing; qr for QR codes                                                                                                                                  |
| DNS           | @dnsquery/dns-packet, pinned: the browser build of dns-packet, encoding DNS questions and decoding answers; DNS Lookup sends them over DNS-over-HTTPS from its `/dns/` worker       |
| SQL           | sql-formatter (MIT), dialects imported individually                                                                                                                                 |
| Lint & Format | Biome                                                                                                                                                                               |
| Tests         | Vitest (unit); Vitest + playwright-core in Chromium, Firefox and WebKit (browser)                                                                                                   |
| Deployment    | Vercel, with Vercel Analytics and Speed Insights                                                                                                                                    |

## Environment Variables

Local development works without a `.env` file.

| Variable                      | Purpose                                                                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`        | HTTP(S) origin for canonicals, sitemap, robots and structured data. Required on Vercel and in CI. Local fallback is `http://localhost:3100`. |
| `NEXT_PUBLIC_GITHUB_REPO_URL` | Optional public HTTPS repository link without credentials, query or fragment. Defaults to this repository.                                   |

A build without `NEXT_PUBLIC_SITE_URL` on Vercel or in CI fails on purpose: a
localhost canonical in production would send every SEO signal to the wrong
host.

## Deployment

Work on `preview`, the default GitHub branch. Sync it and wait for CI on the
exact commit being promoted. To check everything before a large release, start
the CI workflow by hand on `preview`: a manual run always runs the whole
browser suite. Fast-forward `main` to that commit. Vercel deploys `main` to
production.

Use `https://www.supertoolsapp.com` for `NEXT_PUBLIC_SITE_URL` in CI and
production. Vercel manages the permanent 308 redirect from
`https://supertoolsapp.com` to the www origin. Keep that redirect in the
domain configuration so it does not affect preview or local hosts.

## CI

The CI workflow runs on pushes to `preview` and pull requests targeting it,
when source, public assets, tests, scripts, dependencies, build configuration
or the workflow itself change. Documentation-only changes and pushes to `main`
skip it; manual dispatch is available.

- **Quality job:** `pnpm audit --prod --audit-level high` (pushes to `preview`
  never reach Dependency Review, which runs only on pull requests), Biome,
  TypeScript, unit tests.
- **Actions** are pinned to commit SHAs with the version in a comment;
  Dependabot's `github-actions` updates keep both current. Merge Dependabot
  updates through their pull requests, so Dependency Review sees them.
- **Build job:** sets the canonical origin, builds, and runs the browser tests
  the change affects against `next start`, once per engine (Chromium, Firefox,
  WebKit) in parallel jobs. A push is compared with the last push that passed,
  so nothing a failed or cancelled run missed is skipped; a pull request with
  its base. Dependency, config and site-wide changes, and manual runs, run the
  whole suite.
