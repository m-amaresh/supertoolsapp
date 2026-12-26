import { encodeBase32 } from "./base32";
import { encodeBase58Bytes } from "./base58";
import { encodeBase64 } from "./base64";
import { bytesToHex } from "./bytes";
import { convertCaseMultiline } from "./case";
import { parseCidr } from "./cidr";
import { cronPresets } from "./cron";
import { DNS_RECORD_TYPES, type DnsRecordType } from "./dns";
import { DEFAULT_NANOID_SIZE, nanoidEntropyBits } from "./nanoid";
import { estimatePassphraseEntropyBits } from "./passphrase";
import { estimateEntropyBits } from "./password";
import { jpegQuality } from "./pdf-compress";
import { type Dpi, pageCanvasSize, renderScale } from "./pdf-to-image";
import { kemComparison, signatureComparison } from "./pqc-comparison";
import { formatTimestamp } from "./timestamp";
import type { SidebarToolCategory } from "./tools";

/**
 * The comparison each category hub shows below its tools. Figures are worked
 * out by the tools' own code wherever it can, so what a hub publishes cannot
 * drift from what its tools do.
 */

interface ComparisonColumn {
  label: string;
  /** `text` wraps; `code` and `number` are monospaced, numbers on the right. */
  kind: "text" | "code" | "number";
}

export interface ComparisonTableContent {
  title: string;
  /** What a screen reader calls the table. */
  caption: string;
  /** The first column names the row. */
  columns: ComparisonColumn[];
  /** One cell per column. */
  rows: string[][];
}

export interface CategoryComparisonContent {
  heading: string;
  intro: string;
  tables: ComparisonTableContent[];
  note: string;
}

const text = (label: string): ComparisonColumn => ({ label, kind: "text" });
const code = (label: string): ComparisonColumn => ({ label, kind: "code" });
const number = (label: string): ComparisonColumn => ({ label, kind: "number" });

const count = (n: number | string) => BigInt(n).toLocaleString("en-US");

function generators(): CategoryComparisonContent {
  const nanoid = nanoidEntropyBits({
    size: DEFAULT_NANOID_SIZE,
    alphabet: "urlSafe",
  });
  const password = estimateEntropyBits({
    length: 20,
    includeUppercase: true,
    includeLowercase: true,
    includeNumbers: true,
    includeSymbols: true,
    excludeSimilar: true,
    excludeChars: "",
  });
  const passphrase = estimatePassphraseEntropyBits({
    words: 6,
    separator: "-",
    capitalize: false,
    includeNumber: false,
  });
  return {
    heading: "Compare the generators",
    intro:
      "Random bits measure how hard a value is to guess: each extra bit doubles the work. These are the tools' starting settings, drawn from your browser's secure random source.",
    tables: [
      {
        title: "Strength",
        caption: "Length and random bits of each generated value",
        columns: [
          text("Value"),
          text("Length"),
          number("Random bits"),
          text("Good for"),
        ],
        rows: [
          [
            "UUID v4",
            "36 characters",
            // 128 bits, less the 6 that mark the version and variant.
            "122",
            "Public IDs that don't show when they were made",
          ],
          [
            "UUID v7",
            "36 characters",
            // As v4, less the 48 that hold the time.
            "74",
            "Database keys, as new ones sort last",
          ],
          [
            "Nano ID",
            `${DEFAULT_NANOID_SIZE} characters`,
            String(Math.floor(nanoid)),
            "Short IDs in links",
          ],
          [
            "Password",
            "20 characters",
            String(Math.floor(password)),
            "Accounts kept in a password manager",
          ],
          [
            "Passphrase",
            "6 words",
            String(Math.floor(passphrase)),
            "Passwords you type or remember",
          ],
        ],
      },
    ],
    note: "Bits are rounded down. A longer password or an extra word raises them.",
  };
}

function encodeDecode(): CategoryComparisonContent {
  // The longest result: Base58's length depends on the value it encodes.
  const bytes = new Uint8Array(32).fill(0xff);
  const hex = bytesToHex(bytes);
  const base64 = (variant: "standard" | "url") =>
    encodeBase64(hex, { inputEncoding: "hex", variant }).length;
  return {
    heading: "Compare the encodings",
    intro:
      "Each one writes bytes as plain text. A larger alphabet gives a shorter result; a smaller one is easier to read aloud or type.",
    tables: [
      {
        title: "Size and alphabet",
        caption: "Alphabet and output size of each encoding",
        columns: [
          text("Encoding"),
          number("Alphabet"),
          number("32 bytes become"),
          text("Upper and lower case"),
          text("Seen in"),
        ],
        rows: [
          [
            "Hex",
            "16",
            String(hex.length),
            "Mean the same",
            "Hashes, colours and byte dumps",
          ],
          [
            "Base32",
            "32",
            String(encodeBase32(hex, { inputEncoding: "hex" }).length),
            "Mean the same",
            "Two-factor secrets",
          ],
          [
            "Base58",
            "58",
            String(encodeBase58Bytes(bytes).length),
            "Differ",
            "Bitcoin addresses",
          ],
          [
            "Base64",
            "64",
            String(base64("standard")),
            "Differ",
            "Email attachments and data URLs",
          ],
          [
            "Base64url",
            "64",
            String(base64("url")),
            "Differ",
            "JWTs and links",
          ],
        ],
      },
    ],
    note: "Sizes are in characters, padding included; Base58 can come out slightly shorter. Encoding is not encryption: anyone can decode the result.",
  };
}

function crypto(): CategoryComparisonContent {
  const row = (name: string, bits: number, safe: string, use: string) => [
    name,
    String(bits),
    String(bits / 4),
    safe,
    use,
  ];
  return {
    heading: "Compare the hashes",
    intro:
      "A hash is a short fingerprint of a text or file. If someone might tamper with the data, use one that resists collisions: two different inputs with the same hash.",
    tables: [
      {
        title: "Size and safety",
        caption: "Output size and collision resistance of each hash",
        columns: [
          text("Algorithm"),
          number("Bits"),
          number("Hex characters"),
          text("Resists collisions"),
          text("Good for"),
        ],
        rows: [
          row("CRC32", 32, "No, never meant to", "Catching accidental damage"),
          row("MD5", 128, "No, broken", "Matching old checksums"),
          row("SHA-1", 160, "No, broken", "Older systems that need it"),
          row("SHA-256", 256, "Yes", "File checksums and signatures"),
          row("SHA-512", 512, "Yes", "The same, with a longer result"),
          row("SHA3-256", 256, "Yes", "A different design from SHA-256"),
        ],
      },
    ],
    note: "None of these is right for storing passwords: use a slow hash made for it, such as Argon2 or bcrypt.",
  };
}

function postQuantum(): CategoryComparisonContent {
  return {
    heading: "Compare the algorithms",
    intro:
      "Sizes are in bytes, from the parameter sets these tools use. NIST security categories 1, 3 and 5 are as hard to break as AES-128, AES-192 and AES-256 key search; 2 matches a SHA-256 collision.",
    tables: [
      {
        title: "Key encapsulation",
        caption: "Key encapsulation sizes in bytes",
        columns: [
          code("Algorithm"),
          number("Standard"),
          number("Category"),
          number("Public key"),
          number("Private key"),
          number("Ciphertext"),
          number("Shared secret"),
        ],
        rows: kemComparison().map((r) => [
          r.name,
          r.standard,
          String(r.securityCategory),
          count(r.publicKeyBytes),
          count(r.secretKeyBytes),
          count(r.ciphertextBytes),
          count(r.sharedSecretBytes),
        ]),
      },
      {
        title: "Signatures",
        caption: "Signature sizes in bytes",
        columns: [
          code("Algorithm"),
          number("Standard"),
          number("Category"),
          number("Public key"),
          number("Private key"),
          number("Signature"),
        ],
        rows: signatureComparison().map((r) => [
          r.name,
          r.standard,
          String(r.securityCategory),
          count(r.publicKeyBytes),
          count(r.secretKeyBytes),
          count(r.signatureBytes),
        ]),
      },
    ],
    note: "SLH-DSA’s “s” sets give smaller signatures, its “f” sets faster signing. X-Wing pairs ML-KEM-768 with X25519 and is still an IETF draft.",
  };
}

function pdf(): CategoryComparisonContent {
  // Page sizes in points, 72 to the inch.
  const pixels = (width: number, height: number, dpi: Dpi) => {
    const { scale } = renderScale(width, height, dpi);
    const size = pageCanvasSize({
      width: width * scale,
      height: height * scale,
    });
    return `${count(size.width)} × ${count(size.height)}`;
  };
  const resolution = (dpi: Dpi, use: string) => [
    `${dpi} DPI`,
    pixels(595.28, 841.89, dpi),
    pixels(612, 792, dpi),
    use,
  ];
  return {
    heading: "Compare the quality settings",
    intro:
      "Most PDF tools here copy pages across unchanged. Compressing a PDF or turning it into images is where you choose between quality and file size.",
    tables: [
      {
        title: "Compression",
        caption: "What each PDF compression level does to images",
        columns: [text("Level"), text("Images"), text("Good for")],
        rows: [
          ["Lossless", "Left as they are", "Text, forms and anything to print"],
          [
            "Balanced",
            `Saved as JPEG at quality ${jpegQuality("balanced")}`,
            "Email and sharing",
          ],
          [
            "Strong",
            `Saved as JPEG at quality ${jpegQuality("strong")}`,
            "Photos and scans, when size matters most",
          ],
        ],
      },
      {
        title: "PDF to image",
        caption: "Image size in pixels at each resolution",
        columns: [
          text("Resolution"),
          number("A4 page"),
          number("US Letter page"),
          text("Good for"),
        ],
        rows: [
          resolution(72, "Thumbnails and the web"),
          resolution(150, "Reading on a screen"),
          resolution(300, "Printing"),
        ],
      },
    ],
    note: "Page sizes are in pixels. Compression keeps a new image only when it comes out smaller than the original.",
  };
}

function data(): CategoryComparisonContent {
  return {
    heading: "Compare the formats",
    intro:
      "The same data can move between these formats, but they don't all hold the same things. Check what the target supports before you convert.",
    tables: [
      {
        title: "What each format holds",
        caption: "Features of each data format",
        columns: [
          text("Format"),
          text("Nested data"),
          text("Comments"),
          text("Numbers and true/false"),
          text("Seen in"),
        ],
        rows: [
          ["JSON", "Yes", "No", "Yes", "APIs and app settings"],
          ["YAML", "Yes", "Yes", "Yes", "Kubernetes, Docker Compose and CI"],
          ["XML", "Yes", "Yes", "No, all text", "Documents, feeds and SOAP"],
          ["CSV", "No, one table", "No", "No, all text", "Spreadsheets"],
        ],
      },
    ],
    note: "Turning YAML into JSON drops its comments, because JSON has nowhere to keep them.",
  };
}

function textTools(): CategoryComparisonContent {
  const sample = "user account id";
  const row = (
    name: string,
    style: Parameters<typeof convertCaseMultiline>[1],
    use: string,
  ) => [name, convertCaseMultiline(sample, style), use];
  return {
    heading: "Compare the naming styles",
    intro:
      "Programming languages and file formats each have a usual way to join words into one name. The Case Converter switches between them.",
    tables: [
      {
        title: "The same name in each style",
        caption: "One name written in each naming style",
        columns: [text("Style"), code("Example"), text("Usual for")],
        rows: [
          row("camelCase", "camel", "JavaScript and Java variables"),
          row("PascalCase", "pascal", "Classes and React components"),
          row("snake_case", "snake", "Python variables and SQL columns"),
          row("kebab-case", "kebab", "Web addresses and CSS classes"),
          row("CONSTANT_CASE", "constant", "Constants, environment variables"),
          row("Title Case", "title", "Headings"),
        ],
      },
    ],
    note: "These are conventions, not rules: follow the style a project already uses.",
  };
}

const DNS_RECORD_USES: Record<DnsRecordType, string> = {
  A: "The domain's IPv4 address",
  AAAA: "The domain's IPv6 address",
  CNAME: "Another name this one is an alias of",
  MX: "The servers that receive its email",
  TXT: "Text such as SPF, DMARC and site verification",
  NS: "The name servers that answer for it",
  SOA: "The zone's main server, serial number and timers",
  CAA: "Who may issue TLS certificates for it",
};

function network(): CategoryComparisonContent {
  const subnet = (prefix: number, use: string) => {
    const { info } = parseCidr(`10.0.0.0/${prefix}`);
    if (!info) throw new Error(`No subnet for /${prefix}`);
    return [
      `/${prefix}`,
      info.netmask,
      count(info.totalHostCount),
      count(info.usableHostCount),
      use,
    ];
  };
  return {
    heading: "Compare subnets and DNS records",
    intro:
      "The number after the slash is how many bits are fixed, so each step up halves the subnet. A DNS record's type says what kind of answer it holds.",
    tables: [
      {
        title: "IPv4 subnets",
        caption: "Size of common IPv4 subnets",
        columns: [
          code("Prefix"),
          code("Netmask"),
          number("Addresses"),
          number("Usable"),
          text("Typical use"),
        ],
        rows: [
          subnet(8, "The whole 10.0.0.0 private range"),
          subnet(16, "A cloud network (VPC)"),
          subnet(24, "An office or home network"),
          subnet(28, "A small group of servers"),
          subnet(30, "A link between two routers"),
          subnet(31, "The same link with no address wasted"),
          subnet(32, "A single host"),
        ],
      },
      {
        title: "DNS records",
        caption: "What each DNS record type holds",
        columns: [code("Type"), text("Holds")],
        rows: DNS_RECORD_TYPES.map(({ type }) => [type, DNS_RECORD_USES[type]]),
      },
    ],
    note: "Usable leaves out the network and broadcast addresses, which /31 and /32 don't have. Cloud providers reserve a few more in every subnet.",
  };
}

function time(): CategoryComparisonContent {
  const moment = formatTimestamp(new Date("2026-01-01T09:30:00Z"));
  return {
    heading: "Compare the formats",
    intro:
      "One moment can be written many ways. A Unix timestamp is the same everywhere; a cron schedule runs in whatever time zone its server uses.",
    tables: [
      {
        title: "The same moment in each format",
        caption: "One moment written in each time format",
        columns: [text("Format"), code("Example"), text("Seen in")],
        rows: [
          ["Unix seconds", String(moment.unix), "APIs, databases and JWTs"],
          ["Unix milliseconds", String(moment.unixMs), "JavaScript and Java"],
          ["ISO 8601", moment.iso8601, "JSON and logs"],
          ["UTC date", moment.utc, "HTTP headers"],
        ],
      },
      {
        title: "Common cron schedules",
        caption: "Cron expressions for common schedules",
        columns: [code("Expression"), text("Runs")],
        rows: cronPresets.map(({ expression, name }) => [expression, name]),
      },
    ],
    note: "Cron fields are minute, hour, day of the month, month and day of the week, in that order.",
  };
}

const COMPARISONS: Record<
  SidebarToolCategory,
  () => CategoryComparisonContent
> = {
  Generators: generators,
  "Encode / Decode": encodeDecode,
  Crypto: crypto,
  "Post-Quantum Crypto": postQuantum,
  PDF: pdf,
  Data: data,
  Text: textTools,
  Network: network,
  Time: time,
};

export function categoryComparison(
  category: SidebarToolCategory,
): CategoryComparisonContent {
  return COMPARISONS[category]();
}
