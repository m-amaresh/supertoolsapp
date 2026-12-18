import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import encapDecap from "../../src/lib/__fixtures__/ml-kem/acvp-encap-decap.json";
import {
  CLIPBOARD_PERMISSIONS,
  contextOptions,
  launchBrowser,
} from "./browser";
import { type RunningServer, startProductionServer } from "./server";

const ROUTE = "/tools/pqc/acvp-validator";
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

/** NIST's ML-KEM decapsulation and key-check cases, as one vector set. */
const expectedEncapDecap = {
  vsId: 42,
  algorithm: "ML-KEM",
  mode: "encapDecap",
  revision: "FIPS203",
  testGroups: encapDecap.sets.flatMap((s, i) => [
    {
      tgId: 10 + i,
      parameterSet: s.parameterSet,
      function: "decapsulation",
      tests: s.decapsulation.map(({ tcId, dk, c, k }) => ({ tcId, dk, c, k })),
    },
    {
      tgId: 20 + i,
      parameterSet: s.parameterSet,
      function: "decapsulationKeyCheck",
      tests: s.decapsulationKeyCheck.map(({ tcId, dk, testPassed }) => ({
        tcId,
        dk,
        testPassed,
      })),
    },
  ]),
};

/** A correct implementation's answers: only the outputs. */
const correctAnswers = [
  { acvVersion: "1.0" },
  {
    vsId: 42,
    testGroups: expectedEncapDecap.testGroups.map((g) => ({
      tgId: g.tgId,
      tests: g.tests.map((t) =>
        "k" in t
          ? { tcId: t.tcId, k: String(t.k).toLowerCase() }
          : {
              tcId: t.tcId,
              testPassed: (t as { testPassed: boolean }).testPassed,
            },
      ),
    })),
  },
];

describe("NIST ACVP test vector validator", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
    });
    await context.grantPermissions(CLIPBOARD_PERMISSIONS);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await page.goto(`${server.baseUrl}${ROUTE}`, { waitUntil: "networkidle" });
  });

  const validate = () =>
    page.getByRole("button", { name: /^Validat(e|ing)/ }).click();
  const alerts = (role: "alert" | "presentation") =>
    page.locator(`[data-slot="card"] [role="${role}"]`);

  async function upload(label: string, name: string, data: unknown) {
    await page
      .locator('[data-slot="field-header"]', { hasText: label })
      .locator('input[type="file"]')
      .setInputFiles({
        name,
        mimeType: "application/json",
        buffer: Buffer.from(
          typeof data === "string" ? data : JSON.stringify(data),
        ),
      });
    // The file's own summary line, "name · size".
    const summary = new RegExp(`^${name.replace(".", "\\.")} · `);
    await expect.poll(() => page.getByText(summary).count()).toBe(1);
  }

  it("runs the sample: one pass, one failure, one missing answer", async () => {
    await page
      .getByRole("button", { name: "Load sample", exact: true })
      .click();
    await validate();
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
      )
      .toBe("Validation report");
    expect(await alerts("presentation").textContent()).toBe(
      "1 failed, 1 missing and 0 not checked, of 3 cases.",
    );
    const report = page.getByRole("region", { name: "Validation report" });
    expect(await report.textContent()).toMatch(
      /tgId 1 tcId 1: Failed — ek: expected/,
    );
    expect(await report.textContent()).toMatch(/tgId 1 tcId 3: Missing/);
    await page.getByRole("button", { name: "Copy to clipboard" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
      /^ML-KEM keyGen \(vsId 1\): 3 cases\npassed 1, verified 0, failed 1, missing 1, not checked 0/,
    );
    const live = page.locator('[data-slot="card"] [aria-live="polite"]');
    await expect.poll(() => live.textContent()).toMatch(/Checked 3 cases/);
    expect(pageErrors).toEqual([]);
  });

  it("passes correct answers to NIST's ML-KEM decapsulation and key checks", async () => {
    await upload("Your Results", "results.json", correctAnswers);
    await upload(
      "NIST Expected Results",
      "internalProjection.json",
      expectedEncapDecap,
    );
    await validate();
    await expect
      .poll(() => alerts("presentation").textContent())
      .toBe("All 60 cases match NIST's expected results.");
    expect(await page.locator("tbody tr").count()).toBe(6);
  });

  it("verifies a randomized signature instead of comparing it", async () => {
    const keys = ml_dsa44.keygen();
    const message = new Uint8Array([1, 2, 3]);
    const expected = {
      vsId: 7,
      algorithm: "ML-DSA",
      mode: "sigGen",
      testGroups: [
        {
          tgId: 1,
          parameterSet: "ML-DSA-44",
          deterministic: false,
          signatureInterface: "external",
          preHash: "pure",
          tests: [
            {
              tcId: 1,
              pk: hex(keys.publicKey),
              message: hex(message),
              context: "",
              signature: "00",
            },
          ],
        },
      ],
    };
    const results = {
      vsId: 7,
      testGroups: [
        {
          tgId: 1,
          tests: [
            { tcId: 1, signature: hex(ml_dsa44.sign(message, keys.secretKey)) },
          ],
        },
      ],
    };
    await upload("Your Results", "results.json", results);
    await upload("NIST Expected Results", "internalProjection.json", expected);
    await validate();
    await expect
      .poll(() => alerts("presentation").textContent())
      .toBe("All 1 cases match NIST's expected results.");
    expect(await page.locator("tbody").textContent()).toMatch(/randomized/);
  });

  it("says when a file is not ACVP JSON, and Clear withdraws the report", async () => {
    await upload("Your Results", "results.json", "{ not json");
    await upload("NIST Expected Results", "expected.json", expectedEncapDecap);
    await validate();
    await expect
      .poll(() => alerts("alert").textContent())
      .toBe("Your results file is not valid JSON.");

    await upload("Your Results", "results.json", correctAnswers);
    await validate();
    await expect.poll(() => page.locator("tbody tr").count()).toBe(6);
    await page
      .getByRole("button", { name: "Clear NIST Expected Results" })
      .click();
    expect(await page.locator("tbody tr").count()).toBe(0);
    await validate();
    expect(await alerts("alert").textContent()).toMatch(/Upload your results/);
  });

  it("fits narrow phones with a report, with every target at least 24px", async () => {
    const phone = await browser.newContext(
      contextOptions({
        viewport: { width: 375, height: 812 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      }),
    );
    const small = await phone.newPage();
    try {
      await small.goto(`${server.baseUrl}${ROUTE}`, {
        waitUntil: "networkidle",
      });
      await small
        .getByRole("button", { name: "Load sample", exact: true })
        .click();
      await small.getByRole("button", { name: /^Validate/ }).click();
      await expect.poll(() => small.locator("tbody tr").count()).toBe(1);
      for (const width of [375, 360, 320]) {
        await small.setViewportSize({ width, height: 812 });
        const problems = await small.evaluate(() => {
          const card = document.querySelector('[data-slot="card"]');
          const out: string[] = [];
          for (const el of card?.querySelectorAll<HTMLElement>("*") ?? []) {
            const cs = getComputedStyle(el);
            if (
              el.scrollWidth > el.clientWidth + 1 &&
              el.clientWidth > 0 &&
              cs.overflowX !== "auto" &&
              cs.overflowX !== "scroll" &&
              !el.classList.contains("sr-only")
            ) {
              out.push(
                `overflow ${el.tagName} ${el.scrollWidth}>${el.clientWidth}`,
              );
            }
          }
          for (const el of card?.querySelectorAll<HTMLElement>("button") ??
            []) {
            const b = el.getBoundingClientRect();
            if (b.width && (b.width < 24 || b.height < 24)) {
              out.push(`small ${el.textContent}`);
            }
          }
          return out;
        });
        expect(problems, `at ${width}px`).toEqual([]);
      }
    } finally {
      await phone.close();
    }
  });
});
