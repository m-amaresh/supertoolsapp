import { describe, expect, it } from "vitest";
import mlKemEncapDecap from "./__fixtures__/ml-kem/acvp-encap-decap.json";
import mlKemKeyGen from "./__fixtures__/ml-kem/acvp-keygen.json";
import mlDsa from "./__fixtures__/pq-signature/acvp-ml-dsa.json";
import interfaces from "./__fixtures__/pq-signature/acvp-signature-interfaces.json";
import {
  AcvpError,
  type AcvpVectorSet,
  acvpSample,
  formatAcvpReport,
  MAX_LISTED_PROBLEMS,
  mergeAcvp,
  parseAcvpJson,
  validateAcvp,
} from "./acvp-validator";
import {
  signatureAlgorithm,
  signatureKeyPairFromSeed,
  signMessage,
} from "./pq-signature";

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** NIST's first ML-KEM keyGen case of each set, as an expected file. */
const keyGenExpected: AcvpVectorSet = {
  vsId: 42,
  algorithm: "ML-KEM",
  mode: "keyGen",
  testGroups: mlKemKeyGen.groups.map((g) => ({
    tgId: g.tgId,
    parameterSet: g.parameterSet,
    tests: g.full.map((t) => ({
      tcId: t.tcId,
      d: t.d,
      z: t.z,
      ek: t.ek,
      dk: t.dk,
    })),
  })),
};

/** An implementation answering with exactly the outputs. */
function answersFor(expected: AcvpVectorSet, fields: string[]): AcvpVectorSet {
  return {
    vsId: expected.vsId,
    testGroups: expected.testGroups.map((g) => ({
      tgId: g.tgId,
      tests: g.tests.map((t) => ({
        tcId: t.tcId,
        ...Object.fromEntries(fields.map((f) => [f, t[f]])),
      })),
    })),
  };
}

describe("validateAcvp: ML-KEM keyGen", () => {
  it("passes correct answers, case-insensitively", () => {
    const answers = answersFor(keyGenExpected, ["ek", "dk"]);
    for (const g of answers.testGroups) {
      for (const t of g.tests) t.ek = String(t.ek).toLowerCase();
    }
    const report = validateAcvp(keyGenExpected, answers);
    expect(report.total).toBe(3);
    expect(report.counts).toEqual({
      pass: 3,
      fail: 0,
      missing: 0,
      verified: 0,
      "not-checked": 0,
    });
    expect(report.groups.map((g) => g.label)).toEqual([
      "ML-KEM-512",
      "ML-KEM-768",
      "ML-KEM-1024",
    ]);
  });

  it("reports a wrong field, a missing case and an extra answer", () => {
    const answers = answersFor(keyGenExpected, ["ek", "dk"]);
    answers.testGroups[0].tests[0].ek = "00";
    answers.testGroups[1].tests = [];
    answers.testGroups[2].tests.push({ tcId: 999, ek: "", dk: "" });
    const report = validateAcvp(keyGenExpected, answers);
    expect(report.counts.pass).toBe(1);
    expect(report.counts.fail).toBe(1);
    expect(report.counts.missing).toBe(1);
    expect(report.unmatched).toBe(1);
    expect(report.problems[0].detail).toMatch(
      /^ek: expected 4D950824EA67CEF08856F017… \(1600 chars\), got 00$/,
    );
  });

  it("reports progress up to the total", () => {
    const seen: number[] = [];
    validateAcvp(
      keyGenExpected,
      answersFor(keyGenExpected, ["ek", "dk"]),
      (done) => seen.push(done),
    );
    expect(seen.at(-1)).toBe(3);
  });
});

describe("validateAcvp: ML-KEM encapDecap", () => {
  const expected: AcvpVectorSet = {
    algorithm: "ML-KEM",
    mode: "encapDecap",
    testGroups: mlKemEncapDecap.sets.flatMap((s, i) => [
      {
        tgId: 10 + i,
        parameterSet: s.parameterSet,
        function: "decapsulation",
        tests: s.decapsulation.map((t) => ({
          tcId: t.tcId,
          dk: t.dk,
          c: t.c,
          k: t.k,
        })),
      },
      {
        tgId: 20 + i,
        parameterSet: s.parameterSet,
        function: "encapsulationKeyCheck",
        tests: s.encapsulationKeyCheck.map((t) => ({
          tcId: t.tcId,
          ek: t.ek,
          testPassed: t.testPassed,
        })),
      },
    ]),
  };

  it("compares only each function's outputs", () => {
    const answers: AcvpVectorSet = {
      testGroups: expected.testGroups.map((g) => ({
        tgId: g.tgId,
        tests: g.tests.map((t) =>
          g.function === "decapsulation"
            ? { tcId: t.tcId, k: t.k }
            : { tcId: t.tcId, testPassed: t.testPassed },
        ),
      })),
    };
    const report = validateAcvp(expected, answers);
    expect(report.counts.pass).toBe(report.total);
    // A key check that says "passed" for a bad key fails.
    const wrong = clone(answers);
    const check = wrong.testGroups.find((g) => g.tgId === 20);
    const bad = check?.tests.find((t) => t.testPassed === true);
    if (bad) bad.testPassed = false;
    expect(validateAcvp(expected, wrong).counts.fail).toBe(1);
  });

  it("compares every given field when the group's function is unknown", () => {
    // expectedResults.json alone: outputs only, no group details.
    const outputsOnly: AcvpVectorSet = {
      algorithm: "ML-KEM",
      mode: "encapDecap",
      testGroups: [{ tgId: 1, tests: [{ tcId: 1, c: "AA", k: "BB" }] }],
    };
    const answers = {
      testGroups: [{ tgId: 1, tests: [{ tcId: 1, c: "aa", k: "bc" }] }],
    };
    const report = validateAcvp(outputsOnly, answers);
    expect(report.problems[0].detail).toBe("k: expected BB, got bc");
  });
});

describe("validateAcvp: ML-DSA", () => {
  const set = mlDsa.sets.find((s) => s.parameterSet === "ML-DSA-44");
  if (!set) throw new Error("No ML-DSA-44 vectors");

  it("checks sigVer verdicts", () => {
    const expected: AcvpVectorSet = {
      algorithm: "ML-DSA",
      mode: "sigVer",
      testGroups: [
        {
          tgId: 1,
          parameterSet: "ML-DSA-44",
          signatureInterface: "external",
          preHash: "pure",
          tests: set.sigVer.map((t) => ({ ...t })),
        },
      ],
    };
    const answers = answersFor(expected, ["testPassed"]);
    expect(validateAcvp(expected, answers).counts.pass).toBe(set.sigVer.length);
  });

  it("compares deterministic signatures byte for byte", () => {
    const a = signatureAlgorithm("ML-DSA-44");
    const t = set.sigGen[0];
    const { signature } = signMessage(
      a,
      Buffer.from(t.message, "hex"),
      Buffer.from(t.sk, "hex"),
      { context: Buffer.from(t.context, "hex"), deterministic: true },
    );
    const expected: AcvpVectorSet = {
      algorithm: "ML-DSA",
      mode: "sigGen",
      testGroups: [
        {
          tgId: 1,
          parameterSet: "ML-DSA-44",
          deterministic: true,
          signatureInterface: "external",
          preHash: "pure",
          tests: [{ tcId: 1, signature: hex(signature).toUpperCase() }],
        },
      ],
    };
    const answers = {
      testGroups: [
        { tgId: 1, tests: [{ tcId: 1, signature: hex(signature) }] },
      ],
    };
    expect(validateAcvp(expected, answers).counts.pass).toBe(1);
  });

  describe("randomized signatures", () => {
    const a = signatureAlgorithm("ML-DSA-44");
    const pair = signatureKeyPairFromSeed(a, new Uint8Array(32).fill(4));
    const message = Uint8Array.from([1, 2, 3]);
    const context = Uint8Array.from([9]);
    const { signature } = signMessage(a, message, pair.secretKey, { context });
    const expected: AcvpVectorSet = {
      algorithm: "ML-DSA",
      mode: "sigGen",
      testGroups: [
        {
          tgId: 7,
          parameterSet: "ML-DSA-44",
          deterministic: false,
          signatureInterface: "external",
          preHash: "pure",
          tests: [
            {
              tcId: 1,
              pk: hex(pair.publicKey),
              message: hex(message),
              context: hex(context),
              // NIST's own random signature: never equal to the answer.
              signature: "00",
            },
          ],
        },
      ],
    };

    it("verifies a valid one instead of comparing", () => {
      const answers = {
        testGroups: [
          { tgId: 7, tests: [{ tcId: 1, signature: hex(signature) }] },
        ],
      };
      const report = validateAcvp(expected, answers);
      expect(report.counts.verified).toBe(1);
      expect(report.groups[0].label).toBe(
        "ML-DSA-44 · external · pure · randomized",
      );
    });

    it("fails one that does not verify", () => {
      const bad = signature.slice();
      bad[10] ^= 1;
      const answers = {
        testGroups: [{ tgId: 7, tests: [{ tcId: 1, signature: hex(bad) }] }],
      };
      expect(validateAcvp(expected, answers).problems[0]).toEqual({
        tgId: 7,
        tcId: 1,
        status: "fail",
        detail: "The signature does not verify.",
      });
    });

    it("says what is needed when the inputs are absent", () => {
      const outputsOnly = clone(expected);
      delete outputsOnly.testGroups[0].tests[0].pk;
      const answers = {
        testGroups: [
          { tgId: 7, tests: [{ tcId: 1, signature: hex(signature) }] },
        ],
      };
      expect(validateAcvp(outputsOnly, answers).problems[0].detail).toMatch(
        /add prompt\.json, or use internalProjection\.json/,
      );
      // Without the group details, randomness is unknown: not checked.
      const noDetails = clone(expected);
      delete noDetails.testGroups[0].deterministic;
      expect(validateAcvp(noDetails, answers).counts["not-checked"]).toBe(1);
    });
  });

  it("does not check a pre-hash the library refuses, rather than failing it", () => {
    const weak = interfaces.cases.find((c) => c.hashAlg === "SHA3-224");
    if (!weak) throw new Error("No weak pre-hash case");
    const expected: AcvpVectorSet = {
      algorithm: "ML-DSA",
      mode: "sigGen",
      testGroups: [
        {
          tgId: 3,
          parameterSet: "ML-DSA-44",
          deterministic: false,
          signatureInterface: "external",
          preHash: "preHash",
          tests: [
            {
              tcId: 1,
              pk: weak.pk,
              message: weak.message,
              context: weak.context,
              hashAlg: weak.hashAlg,
            },
          ],
        },
      ],
    };
    const answers = {
      testGroups: [
        { tgId: 3, tests: [{ tcId: 1, signature: weak.signature }] },
      ],
    };
    const report = validateAcvp(expected, answers);
    expect(report.counts["not-checked"]).toBe(1);
    expect(report.problems[0].detail).toMatch(/weaker than the parameter set/);
  });
});

describe("parseAcvpJson and mergeAcvp", () => {
  it("reads ACVP's envelope array and a plain vector set", () => {
    const set = { vsId: 1, testGroups: [{ tgId: 1, tests: [{ tcId: 1 }] }] };
    expect(
      parseAcvpJson(JSON.stringify([{ acvVersion: "1.0" }, set]), "x"),
    ).toEqual(set);
    expect(parseAcvpJson(JSON.stringify(set), "x")).toEqual(set);
  });

  it.each([
    ["{", /not valid JSON/],
    ["{}", /no testGroups/],
    ['{"testGroups":[{"tgId":"1","tests":[]}]}', /numeric tgId/],
    ['{"testGroups":[{"tgId":1,"tests":[{}]}]}', /numeric tcId/],
  ])("refuses %s", (text, message) => {
    expect(() => parseAcvpJson(text, "The file")).toThrow(message);
  });

  it("lays expected results over the prompt by tgId and tcId", () => {
    const prompt = {
      algorithm: "ML-KEM",
      mode: "encapDecap",
      testGroups: [
        { tgId: 1, function: "decapsulation", tests: [{ tcId: 5, c: "AA" }] },
      ],
    };
    const expected = {
      testGroups: [{ tgId: 1, tests: [{ tcId: 5, k: "BB" }] }],
    };
    expect(mergeAcvp(prompt, expected).testGroups[0]).toEqual({
      tgId: 1,
      function: "decapsulation",
      tests: [{ tcId: 5, c: "AA", k: "BB" }],
    });
  });

  it("refuses an algorithm or mode it does not cover", () => {
    const set = { algorithm: "ACVP-AES-GCM", mode: "encrypt", testGroups: [] };
    expect(() => validateAcvp(set, set)).toThrow(AcvpError);
    expect(() => validateAcvp({ testGroups: [] }, { testGroups: [] })).toThrow(
      /do not name their algorithm and mode/,
    );
  });
});

describe("formatAcvpReport", () => {
  it("summarises, then lists problems", () => {
    const answers = answersFor(keyGenExpected, ["ek", "dk"]);
    answers.testGroups[0].tests = [];
    const text = formatAcvpReport(validateAcvp(keyGenExpected, answers));
    expect(text.split("\n").slice(0, 2)).toEqual([
      "ML-KEM keyGen (vsId 42): 3 cases",
      "passed 2, verified 0, failed 0, missing 1, not checked 0",
    ]);
    expect(text).toContain(
      "tgId 1 ML-KEM-512: pass 0, fail 0, missing 1, not checked 0",
    );
    expect(text).toContain("tgId 1 tcId 1: missing — No answer for this case.");
  });

  it("lists at most 200 problems but counts them all", () => {
    const many: AcvpVectorSet = {
      algorithm: "ML-DSA",
      mode: "sigVer",
      testGroups: [
        {
          tgId: 1,
          tests: Array.from({ length: 250 }, (_, i) => ({
            tcId: i,
            testPassed: true,
          })),
        },
      ],
    };
    const report = validateAcvp(many, { testGroups: [] });
    expect(report.counts.missing).toBe(250);
    expect(report.problems).toHaveLength(MAX_LISTED_PROBLEMS);
  });
});

describe("acvpSample", () => {
  it("shows a pass, a failure and a missing answer", () => {
    const { expected, results } = acvpSample();
    const report = validateAcvp(
      parseAcvpJson(expected, "expected"),
      parseAcvpJson(results, "results"),
    );
    expect(report.counts).toEqual({
      pass: 1,
      fail: 1,
      missing: 1,
      verified: 0,
      "not-checked": 0,
    });
    expect(report.problems.map((p) => p.status)).toEqual(["fail", "missing"]);
  });
});

describe("validateAcvp: never passes what it did not compare", () => {
  const sigVer = (
    tests: AcvpVectorSet["testGroups"][number]["tests"],
    vsId?: number,
  ) =>
    ({
      vsId,
      algorithm: "ML-DSA",
      mode: "sigVer",
      testGroups: [{ tgId: 1, parameterSet: "ML-DSA-44", tests }],
    }) as AcvpVectorSet;

  it("refuses answers for a different vector set", () => {
    const expected = sigVer([{ tcId: 1, testPassed: true }], 10);
    const answers = sigVer([{ tcId: 1, testPassed: true }], 20);
    expect(() => validateAcvp(expected, answers)).toThrow(/vsId 20.*vsId 10/);
  });

  it("refuses answers that name another algorithm or mode", () => {
    const expected = sigVer([{ tcId: 1, testPassed: true }]);
    const answers = { ...expected, mode: "sigGen" };
    expect(() => validateAcvp(expected, answers)).toThrow(/sigGen/);
  });

  it("still accepts answers that leave out the set's details", () => {
    const expected = sigVer([{ tcId: 1, testPassed: true }], 10);
    const answers = {
      testGroups: [{ tgId: 1, tests: [{ tcId: 1, testPassed: true }] }],
    };
    expect(validateAcvp(expected, answers).counts.pass).toBe(1);
  });

  it("refuses expected results without the output a case needs", () => {
    const expected = sigVer([{ tcId: 1 }]);
    const answers = sigVer([{ tcId: 1 }]);
    expect(() => validateAcvp(expected, answers)).toThrow(
      /expected results have no testPassed for tgId 1, tcId 1/,
    );
  });

  it("refuses empty expected outputs instead of passing empty answers", () => {
    const expected = clone(keyGenExpected);
    const first = expected.testGroups[0].tests[0];
    first.ek = "";
    first.dk = "";
    const answers = answersFor(expected, ["ek", "dk"]);
    expect(() => validateAcvp(expected, answers)).toThrow(
      /expected results' ek for tgId \d+, tcId \d+ is empty/,
    );
  });

  it("refuses an expected output of the wrong type", () => {
    const expected = sigVer([{ tcId: 1, testPassed: "true" }]);
    const answers = sigVer([{ tcId: 1, testPassed: "true" }]);
    expect(() => validateAcvp(expected, answers)).toThrow(/testPassed/);
  });

  it("refuses expected results with no outputs at all for an unknown function", () => {
    const expected: AcvpVectorSet = {
      algorithm: "ML-KEM",
      mode: "encapDecap",
      testGroups: [{ tgId: 1, tests: [{ tcId: 1 }] }],
    };
    expect(() => validateAcvp(expected, expected)).toThrow(
      /no outputs for tgId 1, tcId 1/,
    );
  });

  it("counts an answer without the output as missing, not passed", () => {
    const expected = sigVer([{ tcId: 1, testPassed: true }]);
    const report = validateAcvp(expected, sigVer([{ tcId: 1 }]));
    expect(report.counts.pass).toBe(0);
    expect(report.counts.missing).toBe(1);
    expect(report.problems[0].detail).toBe("No testPassed in the answer.");
  });

  it("fails an answer of the wrong type", () => {
    const expected = sigVer([{ tcId: 1, testPassed: true }]);
    const report = validateAcvp(
      expected,
      sigVer([{ tcId: 1, testPassed: "true" }]),
    );
    expect(report.counts.fail).toBe(1);
  });
});

describe("parseAcvpJson: one answer per case", () => {
  it("refuses a case given twice, so a wrong answer cannot hide", () => {
    const text = JSON.stringify({
      testGroups: [
        {
          tgId: 1,
          tests: [
            { tcId: 1, testPassed: false },
            { tcId: 1, testPassed: true },
          ],
        },
      ],
    });
    expect(() => parseAcvpJson(text, "Your results file")).toThrow(
      "Your results file has tcId 1 twice in tgId 1.",
    );
  });

  it("refuses a group given twice", () => {
    const text = JSON.stringify({
      testGroups: [
        { tgId: 1, tests: [{ tcId: 1 }] },
        { tgId: 1, tests: [{ tcId: 2 }] },
      ],
    });
    expect(() => parseAcvpJson(text, "The file")).toThrow(
      "The file has tgId 1 twice.",
    );
  });
});

describe("mergeAcvp: the prompt and expected results must be one set", () => {
  const prompt = (vsId: number, tcIds: number[]): AcvpVectorSet => ({
    vsId,
    algorithm: "ML-DSA",
    mode: "sigVer",
    testGroups: [
      {
        tgId: 1,
        parameterSet: "ML-DSA-44",
        tests: tcIds.map((tcId) => ({ tcId })),
      },
    ],
  });
  const expected = (vsId: number, tcIds: number[]): AcvpVectorSet => ({
    vsId,
    testGroups: [
      { tgId: 1, tests: tcIds.map((tcId) => ({ tcId, testPassed: true })) },
    ],
  });

  it("refuses files from different vector sets", () => {
    expect(() => mergeAcvp(prompt(9, [1]), expected(7, [1]))).toThrow(
      /vsId 9.*vsId 7/,
    );
  });

  it("refuses files naming different algorithms", () => {
    const other = { ...expected(9, [1]), algorithm: "ML-KEM" };
    expect(() => mergeAcvp(prompt(9, [1]), other)).toThrow(/ML-KEM/);
  });

  it("refuses expected cases the prompt does not have", () => {
    expect(() => mergeAcvp(prompt(9, [1]), expected(9, [1, 2]))).toThrow(
      /tgId 1, tcId 2 is in the expected results but not the prompt/,
    );
  });

  it("refuses prompt cases with no expected result", () => {
    expect(() => mergeAcvp(prompt(9, [1, 2]), expected(9, [1]))).toThrow(
      /tgId 1, tcId 2 is in the prompt but not the expected results/,
    );
  });

  it("merges matching files", () => {
    const merged = mergeAcvp(prompt(9, [1, 2]), expected(9, [1, 2]));
    expect(merged.testGroups[0].tests).toEqual([
      { tcId: 1, testPassed: true },
      { tcId: 2, testPassed: true },
    ]);
    expect(merged.algorithm).toBe("ML-DSA");
  });
});
