import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import acvpEncapDecap from "../../src/lib/__fixtures__/ml-kem/acvp-encap-decap.json";
import acvpMlDsa from "../../src/lib/__fixtures__/pq-signature/acvp-ml-dsa.json";
import xWingVectors from "../../src/lib/__fixtures__/x-wing/draft-11-vectors.json";

const ML_KEM_768 = acvpEncapDecap.sets.find(
  (set) => set.parameterSet === "ML-KEM-768",
);

/** Two official ML-KEM-768 public keys from NIST ACVP, to encapsulate to. */
const ML_KEM_768_PUBLIC_KEYS = (ML_KEM_768?.encapsulation ?? []).map(
  (t) => t.ek,
);

/** An official ML-KEM-768 private key and a ciphertext made for it. */
const ML_KEM_768_DECAPSULATION = ML_KEM_768?.decapsulation.find(
  (t) => t.reason === "valid decapsulation",
);

/**
 * An official ML-DSA-65 key pair from NIST ACVP, and a signature over
 * "abc" made with it here, for the Sign & Verify tool.
 */
const ML_DSA_65 = acvpMlDsa.sets.find((set) => set.parameterSet === "ML-DSA-65")
  ?.keyGenFull ?? { pk: "", sk: "" };
const ML_DSA_65_SIGNATURE = Buffer.from(
  ml_dsa65.sign(
    new TextEncoder().encode("abc"),
    Uint8Array.from(Buffer.from(ML_DSA_65.sk, "hex")),
    { extraEntropy: false },
  ),
).toString("hex");

export const TEST_CERTIFICATE = `-----BEGIN CERTIFICATE-----
MIIDFTCCAf2gAwIBAgIUeNC73z9u0sgi1sPhs1ptH6br35kwDQYJKoZIhvcNAQEL
BQAwGjEYMBYGA1UEAwwPc3VwZXJ0b29scy50ZXN0MB4XDTI2MDkwNDIxMzM1MVoX
DTI2MDkwNTIxMzM1MVowGjEYMBYGA1UEAwwPc3VwZXJ0b29scy50ZXN0MIIBIjAN
BgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtlOAyn+pQL+Rs2GvJEK3w6DXJLxb
/oPtbldiMuJfZzh0fTXcfMF90AGY9gXL55Wyj9KXEMgMaqih78YXxU9+x8JLLszN
89ETQSr2hTWUPiEPFudO1Tmc2WnMC6ArP1ruIf8SquYPAm5uIlZXT36cZO1IFH3c
TRzG49ExjWsE/4JRy5cJlfBulmLqSRczaCeeHQ6UYGZmALnuh9/UWpYd2UNODMF7
1LFGaNt8rhupc9PPEcPatn1XHsBimAngPG7PyhftKgpsN6x6nnW9c2F+L0Q4isuO
hATMm0km4cw9kfBrEc9XcutAvb3cxdHDl1Kb2y9pR5fnlt1fsIIhKrirLwIDAQAB
o1MwUTAdBgNVHQ4EFgQUwPX7THxRcRoBj3Js9VA9LaYyI1cwHwYDVR0jBBgwFoAU
wPX7THxRcRoBj3Js9VA9LaYyI1cwDwYDVR0TAQH/BAUwAwEB/zANBgkqhkiG9w0B
AQsFAAOCAQEAOOds2FZEFZUiJrG06IEukG5wm0axexVcDyeE/84USxqDZMBIC7Vc
sOYfbZqgOXcZEZG3r2pnK2MK6+ly5XUkglq5P6isguL6GnXMSZs5qmYu/z5bAAkD
vnO+gAMih3XR78HuWVfWo8y1KXdt+zxwQdu976DYvN6i74mRlYrSyOaNPRwz1I9s
XpXizhAOTkHnVMJbjkBfK/a8qBKfq11+Su74F8HIAOD5Bm6Hg2klkMXntyY6Hrkk
f+rATDQMIBJI+T5jZzm/nC2OIX37J/wbF9Bt1YTCv6sNLwDsaKyLImmg9xtfzk41
1/1JXowLAsNcFo+j6PQjTinGh2llOf7q5A==
-----END CERTIFICATE-----`;

/**
 * Input that drives each tool to a real result.
 *
 * The original guard only ever loaded pristine routes, which is why it stayed
 * green through a duplicated Copy button, a 26px-wide Color field and missing
 * focus movement — every one of those defects only exists once a tool has
 * output. Anything asserting on results has to fill the tool first.
 */
export interface ToolFixture {
  /** Route under test. */
  route: string;
  /** Text typed into the tool's first input to produce a result. */
  fill?: string;
  /** A second, *different* value producing a same-shaped result. */
  refill?: string;
  /** Selector to type into, when the first textarea is not the right target. */
  selector?: string;
  /** Manual tools: accessible name of the button that computes. */
  action?: string;
  /** Fields that must be set before `fill` produces anything. */
  prefill?: { selector: string; value: string }[];
  /**
   * Tools with several modes: the radio (accessible name) chosen before
   * anything is filled. Each mode worth guarding gets its own fixture.
   */
  mode?: string;
  /**
   * Manual tools whose result is hidden until revealed: the accessible name
   * of the button that takes focus after the run, instead of the result.
   */
  focusTarget?: string;
  /**
   * Why this tool is not driven to a result here. Anything listed must have a
   * dedicated test instead — a fixture that silently does nothing is how the
   * RSA focus defect passed a green suite.
   */
  cannotDrive?: string;
}

export const TOOL_FIXTURES: ToolFixture[] = [
  { route: "/tools/data/baseconv", fill: "42", refill: "43" },
  {
    route: "/tools/data/color",
    selector: "#color-input",
    fill: "#ff6600",
    refill: "#ff6601",
  },
  { route: "/tools/data/csv", fill: "a,b\n1,2", refill: "a,b\n1,3" },
  { route: "/tools/data/json", fill: '{"a":1}', refill: '{"a":2}' },
  { route: "/tools/data/yaml", fill: '{"a":1}', refill: '{"a":2}' },
  {
    route: "/tools/data/xml",
    fill: "<a><b>1</b></a>",
    refill: "<a><b>2</b></a>",
  },
  { route: "/tools/encode/base32", fill: "abc", refill: "abd" },
  { route: "/tools/encode/base58", fill: "abc", refill: "abd" },
  { route: "/tools/encode/base64", fill: "abc", refill: "abd" },
  { route: "/tools/encode/crc32", fill: "abc", refill: "abd" },
  { route: "/tools/encode/escape", fill: "<b>", refill: "<i>" },
  { route: "/tools/encode/hash", fill: "abc", refill: "abd" },
  { route: "/tools/encode/hex", fill: "abc", refill: "abd" },
  {
    route: "/tools/encode/asn1",
    selector: "#asn1-input",
    fill: "30 0b 06 09 60 86 48 01 65 03 04 03 11",
    refill: "30 0b 06 09 60 86 48 01 65 03 04 03 12",
  },
  {
    route: "/tools/encode/jwt",
    fill: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.sig",
    refill: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIyIn0.sig",
  },
  { route: "/tools/encode/url", fill: "a b", refill: "a c" },
  {
    route: "/tools/encode/url-parser",
    selector: "#url-parser-input",
    fill: "https://x.com/a?b=1",
    refill: "https://y.com/a?b=1",
  },
  { route: "/tools/ids/qrcode", fill: "abc", refill: "abd" },
  { route: "/tools/ids/uuid", action: "Generate" },
  { route: "/tools/ids/uuid", mode: "UUID v7", action: "Generate" },
  { route: "/tools/ids/password", action: "Generate" },
  { route: "/tools/text/lorem", action: "Generate" },
  { route: "/tools/pqc/ml-kem-keygen", action: "Generate" },
  {
    route: "/tools/pqc/ml-kem-encapsulation",
    selector: "#ml-kem-public-key-input",
    fill: ML_KEM_768_PUBLIC_KEYS[0],
    refill: ML_KEM_768_PUBLIC_KEYS[1],
    action: "Encapsulate",
  },
  {
    route: "/tools/pqc/ml-kem-encapsulation",
    mode: "Decapsulate",
    prefill: [
      {
        selector: "#ml-kem-private-key-input",
        value: ML_KEM_768_DECAPSULATION?.dk ?? "",
      },
    ],
    selector: "#ml-kem-ciphertext-input",
    fill: ML_KEM_768_DECAPSULATION?.c,
    // Another ciphertext of the same size: implicit rejection still
    // decapsulates it, to another secret.
    refill: `${ML_KEM_768_DECAPSULATION?.c.startsWith("0") ? "1" : "0"}${ML_KEM_768_DECAPSULATION?.c.slice(1)}`,
    action: "Decapsulate",
    // The shared secret is hidden; focus goes to the button that shows it.
    focusTarget: "Reveal shared secret",
  },
  // Every step at once, ending on Alice's shared secret.
  { route: "/tools/pqc/ml-kem-key-exchange", action: "Run All Steps" },
  { route: "/tools/pqc/ml-dsa-keygen", action: "Generate" },
  {
    route: "/tools/pqc/sign-verify",
    prefill: [{ selector: "#sig-private-key", value: ML_DSA_65.sk }],
    selector: "#sig-message",
    fill: "abc",
    refill: "abd",
    action: "Sign",
  },
  {
    route: "/tools/pqc/sign-verify",
    mode: "Verify",
    prefill: [
      { selector: "#sig-public-key", value: ML_DSA_65.pk },
      { selector: "#sig-signature-input", value: ML_DSA_65_SIGNATURE },
    ],
    selector: "#sig-message",
    fill: "abc",
    refill: "abd",
    action: "Verify",
  },
  {
    route: "/tools/pqc/x-wing",
    selector: "#xwing-public-key-input",
    fill: xWingVectors.vectors[0].pk,
    refill: xWingVectors.vectors[1].pk,
    action: "Encapsulate",
  },
  {
    route: "/tools/pqc/x-wing",
    mode: "Decapsulate",
    prefill: [
      {
        selector: "#xwing-private-key-input",
        value: xWingVectors.vectors[0].sk,
      },
    ],
    selector: "#xwing-ciphertext-input",
    fill: xWingVectors.vectors[0].ct,
    refill: xWingVectors.vectors[1].ct,
    action: "Decapsulate",
    focusTarget: "Reveal shared secret",
  },
  {
    route: "/tools/pqc/acvp-validator",
    cannotDrive:
      "Needs uploaded ACVP files, or Load sample and then Validate; tests/e2e/acvp-validator.test.ts drives it, at phone widths too.",
  },
  { route: "/tools/text/case", fill: "hello", refill: "world" },
  {
    route: "/tools/text/lines",
    selector: "#lines-input",
    fill: "b\na\nb",
    refill: "c\na\nc",
  },
  {
    route: "/tools/text/count",
    selector: "#count-input",
    fill: "hello world",
    refill: "hello there world",
  },
  {
    route: "/tools/data/json-to-ts",
    selector: "#json-ts-input",
    fill: '{"id":1}',
    refill: '{"name":"x"}',
  },
  {
    route: "/tools/data/sql",
    selector: "#sql-input",
    fill: "select a from t",
    refill: "select b from t",
  },
  {
    // A pattern must exist before a test string can produce a result.
    route: "/tools/text/regex",
    selector: "#regex-test-string",
    prefill: [{ selector: "#regex-pattern", value: "l+" }],
    fill: "hello",
    refill: "hellllo",
  },
  { route: "/tools/network/cidr", fill: "10.0.0.0/24", refill: "10.0.1.0/24" },
  {
    route: "/tools/network/dns",
    cannotDrive:
      "A lookup goes to a public resolver; tests/e2e/dns.test.ts drives it against a mocked resolver, at phone widths too.",
  },
  { route: "/tools/time/cron", fill: "* * * * *", refill: "0 * * * *" },
  {
    route: "/tools/time/timezone",
    selector: "#tz-datetime",
    fill: "2026-12-13T09:30",
    refill: "2026-12-13T10:30",
  },
  {
    // The start date is today, set on mount; the end date drives the result.
    route: "/tools/time/date-diff",
    selector: "#date-end",
    fill: "2030-01-01",
    refill: "2031-01-01",
  },
  {
    route: "/tools/encode/totp",
    selector: "#totp-secret",
    fill: "JBSWY3DPEHPK3PXP",
    refill: "GEZDGNBVGY3TQOJQ",
  },
  { route: "/tools/time/timestamp", fill: "1704067200", refill: "1704067201" },

  // Manual tools. These were missing entirely, which is why an RSA focus
  // defect survived a green run.
  {
    route: "/tools/encode/aes",
    prefill: [{ selector: "#aes-passphrase", value: "correct horse battery" }],
    selector: "#aes-input",
    fill: "hello world",
    action: "Encrypt",
  },
  {
    route: "/tools/encode/rsa",
    cannotDrive:
      "signing needs a real PKCS#8 private key; driven with a generated key in rsa-focus.test.ts",
  },
  {
    // Verify mode with a token and the HS256 secret it was signed with, so the
    // result is a real "Signature verified", not a missing-input error.
    route: "/tools/encode/jwt-verify",
    prefill: [
      {
        selector: "#jwt-verify-key",
        value: "e2e-fixture-secret-of-at-least-32-bytes",
      },
    ],
    selector: "#jwt-verify-token",
    fill: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJlMmUifQ.PeS17l2Mo3DS-UZHYWaBv1lDaPJ9XXxF7eNSa40Wsq8",
    action: "Verify",
  },
  {
    route: "/tools/encode/tls-cert",
    selector: "#tls-cert-input",
    // A throwaway self-signed certificate. A malformed blob only reaches the
    // error path, which would not exercise the result region at all.
    fill: TEST_CERTIFICATE,
    action: "Analyze",
  },
  {
    route: "/tools/text/diff",
    fill: "alpha\nbravo",
    action: "Compare",
  },
  {
    route: "/tools/pdf/unlock",
    cannotDrive:
      "needs a real encrypted PDF and a Web Worker; the attempt lifecycle is covered by pdf-lifecycle.test.ts instead",
  },
  {
    route: "/tools/pdf/encrypt",
    cannotDrive:
      "needs a real PDF set on a file input and a Web Worker; the qpdf argument contract is driven against the real engine in pdf-encrypt-engine.test.ts instead",
  },
  {
    route: "/tools/pdf/merge",
    cannotDrive:
      "needs several real PDFs set on a file input, which this fixture cannot do; driven to a real result in pdf-merge.test.ts instead",
  },
  {
    route: "/tools/pdf/split",
    cannotDrive:
      "needs a real PDF set on a file input and a Web Worker; driven to a real result, and to a real ZIP, in pdf-split.test.ts instead",
  },
  {
    route: "/tools/pdf/compress",
    cannotDrive:
      "needs a real PDF set on a file input and a Web Worker; the qpdf argument contract is driven against the real engine in pdf-compress-engine.test.ts instead",
  },
  {
    route: "/tools/pdf/rotate",
    cannotDrive:
      "needs real files set on a file input; driven to a real result in pdf-rotate.test.ts instead",
  },
  {
    route: "/tools/pdf/to-image",
    cannotDrive:
      "needs real files set on a file input; driven to a real result in pdf-to-image.test.ts instead",
  },
  {
    route: "/tools/pdf/from-images",
    cannotDrive:
      "needs real files set on a file input; driven to a real result in pdf-from-images.test.ts instead",
  },
  {
    route: "/tools/pdf/metadata",
    cannotDrive:
      "needs real files set on a file input; driven to a real result in pdf-metadata.test.ts instead",
  },
  {
    route: "/tools/pdf/organize",
    cannotDrive:
      "needs a real PDF set on a file input; driven to a real result in pdf-organize.test.ts instead",
  },
  {
    route: "/tools/pdf/to-text",
    cannotDrive:
      "needs a real PDF set on a file input; driven to a real result in pdf-to-text.test.ts instead",
  },
  {
    route: "/tools/pdf/flatten",
    cannotDrive:
      "needs a real form PDF set on a file input; driven to a real result in pdf-flatten.test.ts instead",
  },
  {
    route: "/tools/pdf/page-numbers",
    cannotDrive:
      "needs a real PDF set on a file input; driven to a real result in pdf-stamp.test.ts instead",
  },
  {
    route: "/tools/pdf/watermark",
    cannotDrive:
      "needs a real PDF set on a file input; driven to a real result in pdf-stamp.test.ts instead",
  },
  {
    route: "/tools/pdf/compare",
    cannotDrive:
      "needs two real PDFs set on file inputs; driven to a real result in pdf-compare.test.ts instead",
  },
];
