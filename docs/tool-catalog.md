# Tool Catalog

The public tools by category, what makes a good tool here, and what SuperTools will not do. The source of truth for routes is [`src/lib/tools.ts`](../src/lib/tools.ts); keep this list in step with it.

## Product Direction

A dependable toolkit for everyday developer tasks, not a warehouse of loosely maintained utilities. The goals:

- fast local processing
- trustworthy defaults
- consistent UX across tools
- enough explanation for people to know what a tool is doing

## Current Tool Count

61 public tools

## Routes by Category

Categories match the sidebar and the `/tools/category/<slug>` hub pages. A route's folder is historical and does not always match its category — the Lorem Ipsum generator lives under `/tools/text/`, and the crypto tools under `/tools/encode/`.

Below its tools, every hub compares something they work with: encodings, hashes, subnet sizes, naming styles and so on. The content is in [`src/lib/category-comparison.ts`](../src/lib/category-comparison.ts), which takes its figures from the tools' own code where it can, so they cannot drift from what the tools do.

### Generators (`/tools/category/generators`)

- `/tools/ids/uuid`
- `/tools/ids/password`
- `/tools/text/lorem`
- `/tools/ids/qrcode`

### Encode / Decode (`/tools/category/encode-decode`)

- `/tools/encode/base64`
- `/tools/encode/base32`
- `/tools/encode/base58`
- `/tools/encode/hex`
- `/tools/encode/url`
- `/tools/encode/url-parser`
- `/tools/encode/escape`
- `/tools/encode/jwt`
- `/tools/encode/asn1`

### Crypto (`/tools/category/crypto`)

- `/tools/encode/hash`
- `/tools/encode/crc32`
- `/tools/encode/aes`
- `/tools/encode/rsa`
- `/tools/encode/jwt-verify`
- `/tools/encode/tls-cert`
- `/tools/encode/totp`

### Post-Quantum Crypto (`/tools/category/post-quantum`)

- `/tools/pqc/ml-kem-keygen`
- `/tools/pqc/ml-kem-encapsulation`
- `/tools/pqc/ml-kem-key-exchange`
- `/tools/pqc/ml-dsa-keygen`
- `/tools/pqc/sign-verify`
- `/tools/pqc/x-wing`
- `/tools/pqc/acvp-validator`

### PDF (`/tools/category/pdf`)

- `/tools/pdf/unlock`
- `/tools/pdf/encrypt`
- `/tools/pdf/merge`
- `/tools/pdf/split`
- `/tools/pdf/compress`
- `/tools/pdf/rotate`
- `/tools/pdf/to-image`
- `/tools/pdf/from-images`
- `/tools/pdf/metadata`
- `/tools/pdf/organize`
- `/tools/pdf/to-text`
- `/tools/pdf/flatten`
- `/tools/pdf/compare`
- `/tools/pdf/page-numbers`
- `/tools/pdf/watermark`

### Data (`/tools/category/data`)

- `/tools/data/json`
- `/tools/data/yaml`
- `/tools/data/xml`
- `/tools/data/csv`
- `/tools/data/baseconv`
- `/tools/data/color`
- `/tools/data/sql`
- `/tools/data/json-to-ts`

### Text (`/tools/category/text`)

- `/tools/text/diff`
- `/tools/text/case`
- `/tools/text/regex`
- `/tools/text/lines`
- `/tools/text/count`

### Network (`/tools/category/network`)

- `/tools/network/cidr`
- `/tools/network/dns`

### Time (`/tools/category/time`)

- `/tools/time/timestamp`
- `/tools/time/cron`
- `/tools/time/timezone`
- `/tools/time/date-diff`

## What Counts as a Good Tool Here

A good SuperTools page should:

- solve a real recurring problem
- be usable without reading a long manual
- handle common mistakes well
- stay honest about limits
- fit the shared UI model unless a different design is clearly better

## Non-Goals

- user accounts
- cloud history or saved workspaces
- collaborative editing
- server-side payload transformation pipelines
- adding tools just to inflate the catalog
