export type SidebarToolCategory =
  | "Generators"
  | "Encode / Decode"
  | "Crypto"
  | "Post-Quantum Crypto"
  | "PDF"
  | "Data"
  | "Text"
  | "Network"
  | "Time";

export type ToolIconKey =
  | "hash"
  | "key"
  | "fingerprint"
  | "alignLeft"
  | "code2"
  | "calculator"
  | "heading2"
  | "link2"
  | "ticket"
  | "shield"
  | "lock"
  | "penLine"
  | "fileCode"
  | "arrowLeftRight"
  | "palette"
  | "workflow"
  | "gitCompareArrows"
  | "aLargeSmall"
  | "asterisk"
  | "clock"
  | "calendarDays"
  | "networkWired"
  | "globe"
  | "qrcode"
  | "filePdf"
  | "layerGroup"
  | "scissors"
  | "compress"
  | "rotate"
  | "fileImage"
  | "images"
  | "eraser"
  | "signature"
  | "tableCells"
  | "fileLines"
  | "stamp"
  | "database"
  | "arrowDownAZ"
  | "paragraph"
  | "listOl"
  | "droplet"
  | "mobileScreen"
  | "earthAmericas"
  | "calendarWeek"
  | "atom"
  | "boxOpen"
  | "handshake"
  | "penNib"
  | "fileSignature"
  | "codeMerge"
  | "sitemap"
  | "listCheck";

export interface ToolDefinition {
  name: string;
  description: string;
  href: string;
  available: boolean;
  featured: boolean;
  sidebarCategory: SidebarToolCategory;
  sidebarLabel: string;
  sidebarOrder: number;
  icon: ToolIconKey;
}

export const toolDefinitions: ToolDefinition[] = [
  // ── Generators ──
  {
    name: "UUID Generator",
    description: "Generate UUID v4 and Nano IDs with formatting options",
    href: "/tools/ids/uuid",
    available: true,
    featured: true,
    sidebarCategory: "Generators",
    sidebarLabel: "UUID",
    sidebarOrder: 1,
    icon: "hash",
  },
  {
    name: "Strong Password Generator",
    description: "Cryptographically secure passwords and passphrases",
    href: "/tools/ids/password",
    available: true,
    featured: true,
    sidebarCategory: "Generators",
    sidebarLabel: "Password",
    sidebarOrder: 2,
    icon: "key",
  },
  {
    name: "Lorem Ipsum Generator",
    description: "Generate lorem ipsum placeholder text",
    href: "/tools/text/lorem",
    available: true,
    featured: false,
    sidebarCategory: "Generators",
    sidebarLabel: "Lorem Ipsum",
    sidebarOrder: 3,
    icon: "alignLeft",
  },
  {
    name: "QR Code Generator",
    description: "Generate QR codes for text, URLs, Wi-Fi",
    href: "/tools/ids/qrcode",
    available: true,
    featured: true,
    sidebarCategory: "Generators",
    sidebarLabel: "QR Code",
    sidebarOrder: 4,
    icon: "qrcode",
  },

  // ── Encode / Decode ──
  {
    name: "Base64 Encoder & Decoder",
    description: "Encode and decode Base64 for text and files",
    href: "/tools/encode/base64",
    available: true,
    featured: true,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "Base64",
    sidebarOrder: 1,
    icon: "code2",
  },
  {
    name: "Base32 Encoder & Decoder",
    description: "Encode and decode RFC 4648 Base32",
    href: "/tools/encode/base32",
    available: true,
    featured: true,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "Base32",
    sidebarOrder: 2,
    icon: "calculator",
  },
  {
    name: "Base58 Encoder & Decoder",
    description: "Encode/decode Base58 and Base58Check",
    href: "/tools/encode/base58",
    available: true,
    featured: false,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "Base58",
    sidebarOrder: 3,
    icon: "calculator",
  },
  {
    name: "Hex Encoder & Decoder",
    description: "Convert between text and hex",
    href: "/tools/encode/hex",
    available: true,
    featured: true,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "Hex",
    sidebarOrder: 4,
    icon: "heading2",
  },
  {
    name: "URL Encoder & Decoder",
    description: "Encode and decode URL components",
    href: "/tools/encode/url",
    available: true,
    featured: false,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "URL Encode",
    sidebarOrder: 5,
    icon: "link2",
  },
  {
    name: "URL Parser & Query Builder",
    description: "Inspect URL parts and edit query params",
    href: "/tools/encode/url-parser",
    available: true,
    featured: false,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "URL Parser",
    sidebarOrder: 6,
    icon: "link2",
  },
  {
    name: "String Escape & Unescape",
    description: "HTML, JSON, URL, regex escaping",
    href: "/tools/encode/escape",
    available: true,
    featured: false,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "String Escape",
    sidebarOrder: 7,
    icon: "shield",
  },
  {
    name: "JWT Decoder",
    description: "Decode tokens, check expiration",
    href: "/tools/encode/jwt",
    available: true,
    featured: false,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "JWT Decoder",
    sidebarOrder: 8,
    icon: "ticket",
  },
  {
    name: "ASN.1 / DER Decoder",
    description: "Decode certificates, keys and other DER structures",
    href: "/tools/encode/asn1",
    available: true,
    featured: false,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "ASN.1 Decoder",
    sidebarOrder: 9,
    icon: "sitemap",
  },

  // ── Crypto ──
  {
    name: "Hash Generator",
    description: "Generate MD5, SHA-256, SHA-3, and HMAC digests",
    href: "/tools/encode/hash",
    available: true,
    featured: true,
    sidebarCategory: "Crypto",
    sidebarLabel: "Hash",
    sidebarOrder: 1,
    icon: "fingerprint",
  },
  {
    name: "CRC32 Checksum Calculator",
    description: "Fast checksums for text and files",
    href: "/tools/encode/crc32",
    available: true,
    featured: false,
    sidebarCategory: "Crypto",
    sidebarLabel: "CRC32",
    sidebarOrder: 2,
    icon: "hash",
  },
  {
    name: "AES Encryption & Decryption",
    description: "Encrypt/decrypt text and files",
    href: "/tools/encode/aes",
    available: true,
    featured: false,
    sidebarCategory: "Crypto",
    sidebarLabel: "AES-GCM",
    sidebarOrder: 3,
    icon: "lock",
  },
  {
    name: "RSA Sign & Verify",
    description: "Sign and verify with PEM keys",
    href: "/tools/encode/rsa",
    available: true,
    featured: false,
    sidebarCategory: "Crypto",
    sidebarLabel: "RSA Sign & Verify",
    sidebarOrder: 4,
    icon: "penLine",
  },
  {
    name: "JWT Verifier & Signer",
    description: "Check JWT signatures or sign new tokens",
    href: "/tools/encode/jwt-verify",
    available: true,
    featured: false,
    sidebarCategory: "Crypto",
    sidebarLabel: "JWT Verify & Sign",
    sidebarOrder: 5,
    icon: "signature",
  },
  {
    name: "TLS Certificate Decoder",
    description: "Inspect PEM certificate fields and fingerprints",
    href: "/tools/encode/tls-cert",
    available: true,
    featured: false,
    sidebarCategory: "Crypto",
    sidebarLabel: "TLS Cert Decoder",
    sidebarOrder: 6,
    icon: "shield",
  },
  {
    name: "TOTP & 2FA Code Generator",
    description: "Authenticator codes from a TOTP secret or otpauth link",
    href: "/tools/encode/totp",
    available: true,
    featured: false,
    sidebarCategory: "Crypto",
    sidebarLabel: "TOTP / 2FA",
    sidebarOrder: 7,
    icon: "mobileScreen",
  },

  // ── Post-Quantum Crypto ──
  {
    name: "ML-KEM Key Generator",
    description: "Generate post-quantum ML-KEM (Kyber) key pairs",
    href: "/tools/pqc/ml-kem-keygen",
    available: true,
    featured: false,
    sidebarCategory: "Post-Quantum Crypto",
    sidebarLabel: "ML-KEM Keys",
    sidebarOrder: 1,
    icon: "atom",
  },
  {
    name: "ML-KEM Encapsulate & Decapsulate",
    description: "Make and open ML-KEM ciphertexts and shared secrets",
    href: "/tools/pqc/ml-kem-encapsulation",
    available: true,
    featured: false,
    sidebarCategory: "Post-Quantum Crypto",
    sidebarLabel: "ML-KEM Encap / Decap",
    sidebarOrder: 2,
    icon: "boxOpen",
  },
  {
    name: "ML-KEM Key Exchange Simulator",
    description:
      "Run an ML-KEM key exchange between Alice and Bob, step by step",
    href: "/tools/pqc/ml-kem-key-exchange",
    available: true,
    featured: false,
    sidebarCategory: "Post-Quantum Crypto",
    sidebarLabel: "ML-KEM Key Exchange",
    sidebarOrder: 3,
    icon: "handshake",
  },
  {
    name: "ML-DSA & SLH-DSA Key Generator",
    description: "Generate post-quantum ML-DSA and SLH-DSA signing key pairs",
    href: "/tools/pqc/ml-dsa-keygen",
    available: true,
    featured: false,
    sidebarCategory: "Post-Quantum Crypto",
    sidebarLabel: "ML-DSA / SLH-DSA Keys",
    sidebarOrder: 4,
    icon: "penNib",
  },
  {
    name: "PQC Sign & Verify",
    description:
      "Sign text or files with ML-DSA or SLH-DSA, or verify a signature",
    href: "/tools/pqc/sign-verify",
    available: true,
    featured: false,
    sidebarCategory: "Post-Quantum Crypto",
    sidebarLabel: "PQC Sign & Verify",
    sidebarOrder: 5,
    icon: "fileSignature",
  },
  {
    name: "X-Wing Hybrid KEM",
    description:
      "Encapsulate and decapsulate with ML-KEM-768 combined with X25519",
    href: "/tools/pqc/x-wing",
    available: true,
    featured: false,
    sidebarCategory: "Post-Quantum Crypto",
    sidebarLabel: "X-Wing Hybrid KEM",
    sidebarOrder: 6,
    icon: "codeMerge",
  },
  {
    name: "NIST ACVP Test Vector Validator",
    description:
      "Check an ML-KEM, ML-DSA or SLH-DSA implementation against NIST vectors",
    href: "/tools/pqc/acvp-validator",
    available: true,
    featured: false,
    sidebarCategory: "Post-Quantum Crypto",
    sidebarLabel: "ACVP Validator",
    sidebarOrder: 7,
    icon: "listCheck",
  },

  // ── PDF ──
  {
    name: "PDF Password Remover",
    description: "Strip a password from a PDF you can open",
    href: "/tools/pdf/unlock",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "Password Remover",
    sidebarOrder: 1,
    icon: "filePdf",
  },
  {
    name: "PDF Password Protector",
    description: "Add a password and permissions to a PDF",
    href: "/tools/pdf/encrypt",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "Password Protector",
    sidebarOrder: 2,
    icon: "lock",
  },
  {
    name: "PDF Merger",
    description: "Combine several PDFs into one document",
    href: "/tools/pdf/merge",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "Merger",
    sidebarOrder: 3,
    icon: "layerGroup",
  },
  {
    name: "PDF Splitter",
    description: "Extract pages or cut a PDF into smaller files",
    href: "/tools/pdf/split",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "Splitter",
    sidebarOrder: 4,
    icon: "scissors",
  },
  {
    name: "PDF Compressor",
    description:
      "Reduce a PDF's file size, losslessly or by re-encoding images",
    href: "/tools/pdf/compress",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "Compressor",
    sidebarOrder: 5,
    icon: "compress",
  },
  {
    name: "PDF Page Rotator",
    description: "Turn PDF pages that came out sideways or upside down",
    href: "/tools/pdf/rotate",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "Rotate Pages",
    sidebarOrder: 6,
    icon: "rotate",
  },
  {
    name: "PDF to Image Converter",
    description: "Turn PDF pages into PNG or JPG images",
    href: "/tools/pdf/to-image",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "PDF to Image",
    sidebarOrder: 7,
    icon: "fileImage",
  },
  {
    name: "Image to PDF Converter",
    description: "Combine JPG, PNG and other images into one PDF",
    href: "/tools/pdf/from-images",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "Image to PDF",
    sidebarOrder: 8,
    icon: "images",
  },
  {
    name: "PDF Metadata Remover",
    description: "See and strip author, software and dates from a PDF",
    href: "/tools/pdf/metadata",
    available: true,
    featured: true,
    sidebarCategory: "PDF",
    sidebarLabel: "Metadata Remover",
    sidebarOrder: 9,
    icon: "eraser",
  },
  {
    name: "Organize PDF Pages",
    description: "Reorder, rotate, duplicate and delete pages",
    href: "/tools/pdf/organize",
    available: true,
    featured: false,
    sidebarCategory: "PDF",
    sidebarLabel: "Organize Pages",
    sidebarOrder: 10,
    icon: "tableCells",
  },
  {
    name: "PDF to Text Converter",
    description: "Extract the text from a PDF as plain text",
    href: "/tools/pdf/to-text",
    available: true,
    featured: false,
    sidebarCategory: "PDF",
    sidebarLabel: "PDF to Text",
    sidebarOrder: 11,
    icon: "fileLines",
  },
  {
    name: "Flatten PDF",
    description: "Turn form fields and annotations into page content",
    href: "/tools/pdf/flatten",
    available: true,
    featured: false,
    sidebarCategory: "PDF",
    sidebarLabel: "Flatten",
    sidebarOrder: 12,
    icon: "stamp",
  },
  {
    name: "Compare PDFs",
    description: "Find text changes between two PDF versions",
    href: "/tools/pdf/compare",
    available: true,
    featured: false,
    sidebarCategory: "PDF",
    sidebarLabel: "Compare PDFs",
    sidebarOrder: 13,
    icon: "gitCompareArrows",
  },
  {
    name: "Add Page Numbers to PDF",
    description: "Number pages or add a header or footer",
    href: "/tools/pdf/page-numbers",
    available: true,
    featured: false,
    sidebarCategory: "PDF",
    sidebarLabel: "Page Numbers",
    sidebarOrder: 14,
    icon: "listOl",
  },
  {
    name: "Add Watermark to PDF",
    description: "Stamp text like CONFIDENTIAL across every page",
    href: "/tools/pdf/watermark",
    available: true,
    featured: false,
    sidebarCategory: "PDF",
    sidebarLabel: "Watermark",
    sidebarOrder: 15,
    icon: "droplet",
  },

  // ── Data ──
  {
    name: "JSON Formatter & Validator",
    description: "Format, validate, and minify JSON",
    href: "/tools/data/json",
    available: true,
    featured: true,
    sidebarCategory: "Data",
    sidebarLabel: "JSON",
    sidebarOrder: 1,
    icon: "fileCode",
  },
  {
    name: "YAML to JSON Converter",
    description: "JSON ↔ YAML with YAML validation",
    href: "/tools/data/yaml",
    available: true,
    featured: false,
    sidebarCategory: "Data",
    sidebarLabel: "YAML",
    sidebarOrder: 2,
    icon: "workflow",
  },
  {
    name: "XML Formatter & Validator",
    description: "Format, minify, and check XML",
    href: "/tools/data/xml",
    available: true,
    featured: false,
    sidebarCategory: "Data",
    sidebarLabel: "XML",
    sidebarOrder: 3,
    icon: "code2",
  },
  {
    name: "CSV to JSON Converter",
    description: "Convert delimited text and JSON arrays",
    href: "/tools/data/csv",
    available: true,
    featured: false,
    sidebarCategory: "Data",
    sidebarLabel: "CSV/TSV ↔ JSON",
    sidebarOrder: 4,
    icon: "workflow",
  },
  {
    name: "Number Base Converter",
    description: "Binary, octal, decimal, hex",
    href: "/tools/data/baseconv",
    available: true,
    featured: false,
    sidebarCategory: "Data",
    sidebarLabel: "Number Base",
    sidebarOrder: 5,
    icon: "arrowLeftRight",
  },
  {
    name: "Color Converter",
    description: "HEX, RGB, HSL, OKLCH, WCAG contrast and palette",
    href: "/tools/data/color",
    available: true,
    featured: false,
    sidebarCategory: "Data",
    sidebarLabel: "Color Converter",
    sidebarOrder: 6,
    icon: "palette",
  },
  {
    name: "SQL Formatter",
    description: "Pretty-print SQL for ten dialects",
    href: "/tools/data/sql",
    available: true,
    featured: false,
    sidebarCategory: "Data",
    sidebarLabel: "SQL Formatter",
    sidebarOrder: 7,
    icon: "database",
  },
  {
    name: "JSON to TypeScript Converter",
    description: "Interfaces or types inferred from a JSON sample",
    href: "/tools/data/json-to-ts",
    available: true,
    featured: false,
    sidebarCategory: "Data",
    sidebarLabel: "JSON to TypeScript",
    sidebarOrder: 8,
    icon: "code2",
  },

  // ── Text ──
  {
    name: "Text Diff Checker",
    description: "Compare two texts and highlight differences",
    href: "/tools/text/diff",
    available: true,
    featured: false,
    sidebarCategory: "Text",
    sidebarLabel: "Diff",
    sidebarOrder: 1,
    icon: "gitCompareArrows",
  },
  {
    name: "Case Converter",
    description: "camelCase, snake_case, and more",
    href: "/tools/text/case",
    available: true,
    featured: false,
    sidebarCategory: "Text",
    sidebarLabel: "Case Converter",
    sidebarOrder: 2,
    icon: "aLargeSmall",
  },
  {
    name: "Regex Tester",
    description: "Live matching with capture groups",
    href: "/tools/text/regex",
    available: true,
    featured: false,
    sidebarCategory: "Text",
    sidebarLabel: "Regex Tester",
    sidebarOrder: 3,
    icon: "asterisk",
  },
  {
    name: "Sort Lines & Remove Duplicates",
    description: "Sort, dedupe, trim and reverse lines",
    href: "/tools/text/lines",
    available: true,
    featured: false,
    sidebarCategory: "Text",
    sidebarLabel: "Line Tools",
    sidebarOrder: 4,
    icon: "arrowDownAZ",
  },
  {
    name: "Word & Character Counter",
    description: "Words, characters, sentences and reading time",
    href: "/tools/text/count",
    available: true,
    featured: false,
    sidebarCategory: "Text",
    sidebarLabel: "Word Counter",
    sidebarOrder: 5,
    icon: "paragraph",
  },

  // ── Network ──
  {
    name: "CIDR / Subnet Calculator",
    description: "IPv4 and IPv6 subnet math, ranges, masks",
    href: "/tools/network/cidr",
    available: true,
    featured: false,
    sidebarCategory: "Network",
    sidebarLabel: "CIDR / Subnet",
    sidebarOrder: 1,
    icon: "networkWired",
  },
  {
    name: "DNS Lookup",
    description: "Look up DNS records over DNS-over-HTTPS",
    href: "/tools/network/dns",
    available: true,
    featured: false,
    sidebarCategory: "Network",
    sidebarLabel: "DNS Lookup",
    sidebarOrder: 2,
    icon: "globe",
  },

  // ── Time ──
  {
    name: "Unix Timestamp Converter",
    description: "Convert Unix timestamps to readable dates",
    href: "/tools/time/timestamp",
    available: true,
    featured: false,
    sidebarCategory: "Time",
    sidebarLabel: "Timestamp",
    sidebarOrder: 1,
    icon: "clock",
  },
  {
    name: "Cron Expression Parser & Builder",
    description: "Human-readable cron with next runs",
    href: "/tools/time/cron",
    available: true,
    featured: false,
    sidebarCategory: "Time",
    sidebarLabel: "Cron Parser / Builder",
    sidebarOrder: 2,
    icon: "calendarDays",
  },
  {
    name: "Time Zone Converter",
    description: "One date and time across time zones",
    href: "/tools/time/timezone",
    available: true,
    featured: false,
    sidebarCategory: "Time",
    sidebarLabel: "Time Zones",
    sidebarOrder: 3,
    icon: "earthAmericas",
  },
  {
    name: "Date Difference Calculator",
    description: "Days between dates, or add and subtract time",
    href: "/tools/time/date-diff",
    available: true,
    featured: false,
    sidebarCategory: "Time",
    sidebarLabel: "Date Calculator",
    sidebarOrder: 4,
    icon: "calendarWeek",
  },
];

export const homeTools = toolDefinitions
  .filter((tool) => tool.available)
  .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));

export interface ToolCategoryPage {
  name: SidebarToolCategory;
  slug: string;
  heading: string;
  /** Shown on the hub and used as its meta description: 160 characters at most. */
  description: string;
}

// Category hub pages: landing pages that group tools by use case. These give
// breadcrumbs a real category link and act as topical hubs for SEO.
export const toolCategories: ToolCategoryPage[] = [
  {
    name: "Generators",
    slug: "generators",
    heading: "Generator Tools",
    description:
      "Generate UUIDs, cryptographically secure passwords, QR codes, and placeholder text — instantly and entirely in your browser.",
  },
  {
    name: "Encode / Decode",
    slug: "encode-decode",
    heading: "Encode & Decode Tools",
    description:
      "Encode and decode Base64, Base32, Base58, Hex, URL components, JWTs, escaped strings and ASN.1 / DER. Everything runs client-side with no uploads.",
  },
  {
    name: "Crypto",
    slug: "crypto",
    heading: "Crypto Tools",
    description:
      "Hash and checksum data, encrypt with AES-GCM, sign and verify with RSA and JWT, inspect TLS certificates and generate TOTP 2FA codes, all in your browser.",
  },
  {
    name: "Post-Quantum Crypto",
    slug: "post-quantum",
    heading: "Post-Quantum Cryptography Tools",
    description:
      "Make ML-KEM, ML-DSA and SLH-DSA keys, sign and verify, exchange keys with X-Wing, check NIST ACVP vectors and compare algorithm sizes, in your browser.",
  },
  {
    name: "PDF",
    slug: "pdf",
    heading: "PDF Tools",
    description:
      "Merge, split, organize and compare PDFs, extract text, add page numbers or a watermark, flatten forms, and add or remove a password you know, with no uploads.",
  },
  {
    name: "Data",
    slug: "data",
    heading: "Data Tools",
    description:
      "Format, validate, and convert structured data: JSON, YAML, XML, CSV/TSV, SQL, number bases, and color formats, and turn JSON into TypeScript types.",
  },
  {
    name: "Text",
    slug: "text",
    heading: "Text Tools",
    description:
      "Compare, transform, count and test text with a diff checker, case converter, line sorter, word counter and live regex tester.",
  },
  {
    name: "Network",
    slug: "network",
    heading: "Network Tools",
    description:
      "Network tools for developers and sysadmins: CIDR and subnet math for IPv4 and IPv6, and DNS lookups over DNS-over-HTTPS.",
  },
  {
    name: "Time",
    slug: "time",
    heading: "Time Tools",
    description:
      "Work with time: convert Unix timestamps to and from dates, parse cron expressions, convert between time zones, and count the days between dates.",
  },
];

/**
 * Each category's tools in sidebar order. A tool that is not `available`
 * is left out, so it appears in no navigation until its page is complete.
 */
export function groupToolsForSidebar(definitions: ToolDefinition[]) {
  return toolCategories.map(({ name, slug }) => ({
    name,
    slug,
    tools: definitions
      .filter((tool) => tool.available && tool.sidebarCategory === name)
      .sort((a, b) => a.sidebarOrder - b.sidebarOrder),
  }));
}

export const sidebarToolGroups = groupToolsForSidebar(toolDefinitions);

export function categoryBySlug(slug: string): ToolCategoryPage | undefined {
  return toolCategories.find((category) => category.slug === slug);
}

export function slugForCategory(name: SidebarToolCategory): string {
  return toolCategories.find((category) => category.name === name)?.slug ?? "";
}

export function toolsInCategory(name: SidebarToolCategory): ToolDefinition[] {
  return sidebarToolGroups.find((group) => group.name === name)?.tools ?? [];
}

/** A tool's display name: the single source for its H1, cards and FAQ. */
export function toolName(href: string): string {
  const tool = toolDefinitions.find((t) => t.href === href);
  if (!tool) throw new Error(`Unknown tool: ${href}`);
  return tool.name;
}
