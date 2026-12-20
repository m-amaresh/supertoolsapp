import { bytesToHex, hexToBytes } from "./bytes";
import { ML_KEM_512, mlKemKeyPairFromSeed } from "./ml-kem";
import {
  SIGNATURE_ALGORITHMS,
  type SignatureAlgorithmName,
  SignatureError,
  verifySignatureVariant,
} from "./pq-signature";

/**
 * Checks an implementation's answers to a NIST ACVP vector set against the
 * expected results: ML-KEM (keyGen, encapDecap), ML-DSA and SLH-DSA
 * (keyGen, sigGen, sigVer). Outputs are compared field by field; a
 * randomized signature, which cannot match byte for byte, is verified
 * with @noble/post-quantum instead.
 */

export interface AcvpTest {
  tcId: number;
  [field: string]: unknown;
}

export interface AcvpGroup {
  tgId: number;
  tests: AcvpTest[];
  [field: string]: unknown;
}

export interface AcvpVectorSet {
  vsId?: number;
  algorithm?: string;
  mode?: string;
  revision?: string;
  testGroups: AcvpGroup[];
}

export class AcvpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AcvpError";
  }
}

/** The largest JSON file the validator reads. */
export const MAX_ACVP_FILE_BYTES = 64 * 1024 * 1024;
/** Problems listed in full; the counts cover the rest. */
export const MAX_LISTED_PROBLEMS = 200;

/**
 * An ACVP JSON file: a vector set object, or ACVP's envelope array
 * ([{ acvVersion }, { vsId, testGroups }]). Throws `AcvpError`.
 */
export function parseAcvpJson(text: string, what: string): AcvpVectorSet {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new AcvpError(`${what} is not valid JSON.`);
  }
  const candidates = Array.isArray(data) ? data : [data];
  const set = candidates.find(
    (item): item is AcvpVectorSet =>
      typeof item === "object" &&
      item !== null &&
      Array.isArray((item as AcvpVectorSet).testGroups),
  );
  if (!set) {
    throw new AcvpError(`${what} has no testGroups: is it an ACVP file?`);
  }
  for (const group of set.testGroups) {
    if (
      typeof group !== "object" ||
      group === null ||
      typeof group.tgId !== "number" ||
      !Array.isArray(group.tests) ||
      group.tests.some(
        (t) =>
          typeof t !== "object" || t === null || typeof t.tcId !== "number",
      )
    ) {
      throw new AcvpError(
        `${what} has a test group without a numeric tgId, or a test without a numeric tcId.`,
      );
    }
  }
  // One entry per group and per case: a repeated ID would let one answer
  // hide another, or count one answer twice.
  const groupIds = new Set<number>();
  for (const group of set.testGroups) {
    if (groupIds.has(group.tgId)) {
      throw new AcvpError(`${what} has tgId ${group.tgId} twice.`);
    }
    groupIds.add(group.tgId);
    const caseIds = new Set<number>();
    for (const test of group.tests) {
      if (caseIds.has(test.tcId)) {
        throw new AcvpError(
          `${what} has tcId ${test.tcId} twice in tgId ${group.tgId}.`,
        );
      }
      caseIds.add(test.tcId);
    }
  }
  return set;
}

/**
 * Refuses two files that name different vector sets. A detail left out of
 * either file (response files often carry only vsId) is not a conflict.
 */
function checkSameSet(
  a: AcvpVectorSet,
  aName: string,
  b: AcvpVectorSet,
  bName: string,
): void {
  for (const field of ["vsId", "algorithm", "mode"] as const) {
    const x = a[field];
    const y = b[field];
    if (x !== undefined && y !== undefined && x !== y) {
      const name = (v: unknown) => (field === "vsId" ? `vsId ${v}` : v);
      throw new AcvpError(
        `${aName} is for ${name(x)}, but ${bName} is for ${name(y)}: they are not the same vector set.`,
      );
    }
  }
}

function caseKeys(set: AcvpVectorSet): string[] {
  return set.testGroups.flatMap((g) =>
    g.tests.map((t) => `${g.tgId}:${t.tcId}`),
  );
}

function describeKey(key: string): string {
  const [tgId, tcId] = key.split(":");
  return `tgId ${tgId}, tcId ${tcId}`;
}

/**
 * NIST's prompt.json (inputs and group details) with expectedResults.json
 * (outputs) laid over it, matched by tgId and tcId, giving what
 * internalProjection.json holds.
 */
export function mergeAcvp(
  prompt: AcvpVectorSet,
  expected: AcvpVectorSet,
): AcvpVectorSet {
  checkSameSet(
    prompt,
    "The prompt file",
    expected,
    "the expected results file",
  );
  const promptKeys = new Set(caseKeys(prompt));
  const expectedKeys = caseKeys(expected);
  const extra = expectedKeys.find((key) => !promptKeys.has(key));
  if (extra) {
    throw new AcvpError(
      `${describeKey(extra)} is in the expected results but not the prompt: are they from the same vector set?`,
    );
  }
  const expectedSet = new Set(expectedKeys);
  const absent = [...promptKeys].find((key) => !expectedSet.has(key));
  if (absent) {
    throw new AcvpError(
      `${describeKey(absent)} is in the prompt but not the expected results: are they from the same vector set?`,
    );
  }
  const expectedTests = new Map<string, AcvpTest>();
  const expectedGroups = new Map<number, AcvpGroup>();
  for (const group of expected.testGroups) {
    expectedGroups.set(group.tgId, group);
    for (const test of group.tests) {
      expectedTests.set(`${group.tgId}:${test.tcId}`, test);
    }
  }
  return {
    ...prompt,
    ...expected,
    testGroups: prompt.testGroups.map((group) => ({
      ...group,
      ...(expectedGroups.get(group.tgId) ?? {}),
      tests: group.tests.map((test) => ({
        ...test,
        ...(expectedTests.get(`${group.tgId}:${test.tcId}`) ?? {}),
      })),
    })),
  };
}

type Mode =
  "ML-KEM keyGen" | "ML-KEM encapDecap" | "keyGen" | "sigGen" | "sigVer";

function modeOf(set: AcvpVectorSet): Mode {
  const { algorithm, mode } = set;
  if (algorithm === "ML-KEM" && (mode === "keyGen" || mode === "encapDecap")) {
    return `ML-KEM ${mode}`;
  }
  if (
    (algorithm === "ML-DSA" || algorithm === "SLH-DSA") &&
    (mode === "keyGen" || mode === "sigGen" || mode === "sigVer")
  ) {
    return mode;
  }
  throw new AcvpError(
    algorithm && mode
      ? `${algorithm} ${mode} is not supported: the validator covers ML-KEM keyGen and encapDecap, and ML-DSA and SLH-DSA keyGen, sigGen and sigVer.`
      : "The expected results do not name their algorithm and mode.",
  );
}

/** Fields an implementation answers for a group; null when unknown. */
function outputFields(mode: Mode, group: AcvpGroup): string[] | null {
  switch (mode) {
    case "ML-KEM keyGen":
      return ["ek", "dk"];
    case "ML-KEM encapDecap":
      switch (group.function) {
        case "encapsulation":
          return ["c", "k"];
        case "decapsulation":
          return ["k"];
        case "encapsulationKeyCheck":
        case "decapsulationKeyCheck":
          return ["testPassed"];
        default:
          return null;
      }
    case "keyGen":
      return ["pk", "sk"];
    case "sigGen":
      return ["signature"];
    case "sigVer":
      return ["testPassed"];
  }
}

export type CaseStatus =
  "pass" | "fail" | "missing" | "verified" | "not-checked";

export interface CaseResult {
  tgId: number;
  tcId: number;
  status: CaseStatus;
  /** Why it failed or was not checked. */
  detail?: string;
}

export interface GroupSummary {
  tgId: number;
  /** "ML-DSA-65 · external · pure · deterministic", as far as known. */
  label: string;
  counts: Record<CaseStatus, number>;
}

export interface AcvpReport {
  algorithm: string;
  mode: string;
  vsId?: number;
  total: number;
  counts: Record<CaseStatus, number>;
  groups: GroupSummary[];
  /** Failures, missing answers and unchecked cases, up to the listing cap. */
  problems: CaseResult[];
  /** Answers in the results file for no expected case. */
  unmatched: number;
}

const emptyCounts = (): Record<CaseStatus, number> => ({
  pass: 0,
  fail: 0,
  missing: 0,
  verified: 0,
  "not-checked": 0,
});

function groupLabel(group: AcvpGroup): string {
  const parts = [
    group.parameterSet,
    group.function,
    group.signatureInterface,
    group.preHash && group.preHash !== "none" ? group.preHash : undefined,
    group.externalMu === true ? "external μ" : undefined,
    group.deterministic === true
      ? "deterministic"
      : group.deterministic === false
        ? "randomized"
        : undefined,
  ].filter((part): part is string => typeof part === "string");
  return parts.length ? parts.join(" · ") : `Group ${group.tgId}`;
}

/** The JSON type an output field holds. */
function outputType(field: string): "boolean" | "string" {
  return field === "testPassed" ? "boolean" : "string";
}

/**
 * The fields compared for a case. Refuses expected results that lack one,
 * or hold the wrong type: comparing two absent values would pass.
 */
function requiredOutputs(
  fields: string[] | null,
  group: AcvpGroup,
  test: AcvpTest,
): string[] {
  const names =
    fields ?? Object.keys(test).filter((f) => f !== "tcId" && f !== "deferred");
  const where = `tgId ${group.tgId}, tcId ${test.tcId}`;
  if (names.length === 0) {
    throw new AcvpError(
      `The expected results have no outputs for ${where}: is it expectedResults.json or internalProjection.json?`,
    );
  }
  for (const name of names) {
    if (test[name] === undefined) {
      throw new AcvpError(
        `The expected results have no ${name} for ${where}: is it expectedResults.json or internalProjection.json?`,
      );
    }
    if (fields && typeof test[name] !== outputType(name)) {
      throw new AcvpError(
        `The expected results' ${name} for ${where} is not a ${outputType(name)}.`,
      );
    }
    // An empty expected value would pass an empty answer without checking
    // anything: every output ACVP defines is non-empty hex.
    if (test[name] === "") {
      throw new AcvpError(
        `The expected results' ${name} for ${where} is empty.`,
      );
    }
  }
  return names;
}

function sameValue(expected: unknown, actual: unknown): boolean {
  if (typeof expected === "string" && typeof actual === "string") {
    return expected.toLowerCase() === actual.toLowerCase();
  }
  return expected === actual;
}

function shortValue(value: unknown): string {
  if (value === undefined) return "nothing";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 24
    ? `${text.slice(0, 24)}… (${text.length} chars)`
    : text;
}

function hexField(
  test: Record<string, unknown>,
  name: string,
): Uint8Array | undefined {
  const value = test[name];
  if (typeof value !== "string") return undefined;
  try {
    return hexToBytes(value);
  } catch {
    return undefined;
  }
}

/** A randomized signature: verified rather than compared. */
function checkRandomized(
  group: AcvpGroup,
  expected: AcvpTest,
  actual: AcvpTest,
): Pick<CaseResult, "status" | "detail"> {
  const algorithm = SIGNATURE_ALGORITHMS.find(
    (a) => a.name === (group.parameterSet as SignatureAlgorithmName),
  );
  const signature = hexField(actual, "signature");
  const publicKey = hexField(expected, "pk") ?? hexField(group, "pk");
  const message = hexField(expected, "message") ?? hexField(expected, "mu");
  if (!algorithm) {
    return {
      status: "not-checked",
      detail: `Unknown parameter set ${String(group.parameterSet)}.`,
    };
  }
  if (actual.signature === undefined) {
    return { status: "missing", detail: "No signature in the answer." };
  }
  if (!signature) {
    return { status: "fail", detail: "The signature is not hex." };
  }
  if (!publicKey || !message) {
    return {
      status: "not-checked",
      detail:
        "A randomized signature is verified with the public key and message; add prompt.json, or use internalProjection.json.",
    };
  }
  try {
    const valid = verifySignatureVariant(
      algorithm,
      {
        signatureInterface:
          group.signatureInterface === "internal" ? "internal" : "external",
        preHash: group.preHash as "pure" | "preHash" | "none" | undefined,
        hashAlg:
          typeof expected.hashAlg === "string" ? expected.hashAlg : undefined,
        externalMu: group.externalMu === true,
      },
      signature,
      message,
      publicKey,
      hexField(expected, "context") ?? new Uint8Array(0),
    );
    return valid
      ? { status: "verified" }
      : { status: "fail", detail: "The signature does not verify." };
  } catch (e) {
    if (e instanceof SignatureError) {
      return { status: "not-checked", detail: e.message };
    }
    throw e;
  }
}

/**
 * Compares `results` (the implementation's answers) with `expected` (NIST's
 * expected results, ideally merged with the prompt), case by case.
 * `onProgress` is called now and then with cases done and the total.
 * Throws `AcvpError` for an unsupported algorithm or mode.
 */
export function validateAcvp(
  expected: AcvpVectorSet,
  results: AcvpVectorSet,
  onProgress?: (done: number, total: number) => void,
): AcvpReport {
  const mode = modeOf(expected);
  checkSameSet(
    results,
    "Your results file",
    expected,
    "the expected results file",
  );
  const answers = new Map<string, AcvpTest>();
  for (const group of results.testGroups) {
    for (const test of group.tests) {
      answers.set(`${group.tgId}:${test.tcId}`, test);
    }
  }
  const total = expected.testGroups.reduce((n, g) => n + g.tests.length, 0);
  const counts = emptyCounts();
  const groups: GroupSummary[] = [];
  const problems: CaseResult[] = [];
  let done = 0;
  let matched = 0;

  for (const group of expected.testGroups) {
    const summary: GroupSummary = {
      tgId: group.tgId,
      label: groupLabel(group),
      counts: emptyCounts(),
    };
    groups.push(summary);
    const fields = outputFields(mode, group);
    for (const test of group.tests) {
      const key = `${group.tgId}:${test.tcId}`;
      const answer = answers.get(key);
      let result: CaseResult;
      if (!answer) {
        result = {
          tgId: group.tgId,
          tcId: test.tcId,
          status: "missing",
          detail: "No answer for this case.",
        };
      } else {
        matched++;
        if (mode === "sigGen" && group.deterministic === undefined) {
          result = {
            tgId: group.tgId,
            tcId: test.tcId,
            status: "not-checked",
            detail:
              "Whether this group signs deterministically is in prompt.json: add it, or use internalProjection.json.",
          };
        } else if (mode === "sigGen" && group.deterministic === false) {
          result = {
            tgId: group.tgId,
            tcId: test.tcId,
            ...checkRandomized(group, test, answer),
          };
        } else {
          const names = requiredOutputs(fields, group, test);
          const absent = names.filter((f) => answer[f] === undefined);
          const wrong = names.filter((f) => !sameValue(test[f], answer[f]));
          result = absent.length
            ? {
                tgId: group.tgId,
                tcId: test.tcId,
                status: "missing",
                detail: `No ${absent.join(", ")} in the answer.`,
              }
            : wrong.length
              ? {
                  tgId: group.tgId,
                  tcId: test.tcId,
                  status: "fail",
                  detail: wrong
                    .map(
                      (f) =>
                        `${f}: expected ${shortValue(test[f])}, got ${shortValue(answer[f])}`,
                    )
                    .join("; "),
                }
              : { tgId: group.tgId, tcId: test.tcId, status: "pass" };
        }
      }
      counts[result.status]++;
      summary.counts[result.status]++;
      if (
        result.status !== "pass" &&
        result.status !== "verified" &&
        problems.length < MAX_LISTED_PROBLEMS
      ) {
        problems.push(result);
      }
      done++;
      if (onProgress && done % 25 === 0) onProgress(done, total);
    }
  }
  onProgress?.(total, total);
  return {
    algorithm: expected.algorithm ?? "",
    mode: expected.mode ?? "",
    vsId: expected.vsId,
    total,
    counts,
    groups,
    problems,
    unmatched: answers.size - matched,
  };
}

/** The report as plain text, for Copy. */
export function formatAcvpReport(report: AcvpReport): string {
  const { counts } = report;
  const lines = [
    `${report.algorithm} ${report.mode}${report.vsId !== undefined ? ` (vsId ${report.vsId})` : ""}: ${report.total} cases`,
    `passed ${counts.pass}, verified ${counts.verified}, failed ${counts.fail}, missing ${counts.missing}, not checked ${counts["not-checked"]}`,
  ];
  if (report.unmatched) {
    lines.push(`${report.unmatched} answers match no expected case`);
  }
  lines.push("");
  for (const group of report.groups) {
    const c = group.counts;
    lines.push(
      `tgId ${group.tgId} ${group.label}: pass ${c.pass + c.verified}, fail ${c.fail}, missing ${c.missing}, not checked ${c["not-checked"]}`,
    );
  }
  if (report.problems.length) {
    lines.push("");
    for (const p of report.problems) {
      lines.push(
        `tgId ${p.tgId} tcId ${p.tcId}: ${p.status}${p.detail ? ` — ${p.detail}` : ""}`,
      );
    }
  }
  return lines.join("\n");
}

/**
 * A small example to try the validator: three ML-KEM-512 keyGen cases made
 * here from fixed seeds (not NIST's files), and an implementation's answers
 * with one wrong key and one case left out.
 */
export function acvpSample(): { expected: string; results: string } {
  const seeds = [1, 2, 3].map((n) => new Uint8Array(64).fill(n));
  const tests = seeds.map((seed, i) => {
    const { publicKey, secretKey } = mlKemKeyPairFromSeed(ML_KEM_512, seed);
    return {
      tcId: i + 1,
      d: bytesToHex(seed.subarray(0, 32)).toUpperCase(),
      z: bytesToHex(seed.subarray(32)).toUpperCase(),
      ek: bytesToHex(publicKey).toUpperCase(),
      dk: bytesToHex(secretKey).toUpperCase(),
    };
  });
  const expected = {
    vsId: 1,
    algorithm: "ML-KEM",
    mode: "keyGen",
    revision: "FIPS203",
    testGroups: [
      { tgId: 1, testType: "AFT", parameterSet: "ML-KEM-512", tests },
    ],
  };
  const answers = tests
    .slice(0, 2)
    .map(({ tcId, ek, dk }) => ({ tcId, ek, dk }));
  // One wrong answer: the last byte of the first public key.
  answers[0].ek = `${answers[0].ek.slice(0, -2)}${answers[0].ek.endsWith("00") ? "01" : "00"}`;
  const results = [
    { acvVersion: "1.0" },
    { vsId: 1, testGroups: [{ tgId: 1, tests: answers }] },
  ];
  return {
    expected: JSON.stringify(expected, null, 2),
    results: JSON.stringify(results, null, 2),
  };
}
