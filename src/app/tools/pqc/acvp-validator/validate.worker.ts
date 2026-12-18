import {
  AcvpError,
  type AcvpReport,
  formatAcvpReport,
  mergeAcvp,
  parseAcvpJson,
  validateAcvp,
} from "@/lib/acvp-validator";

/**
 * Validation off the main thread: NIST's files run to tens of megabytes of
 * JSON, and randomized signatures are verified one by one. One worker per
 * run, terminated when it answers or the run is stopped.
 */

export type ValidateRequest = {
  results: string;
  expected: string;
  prompt: string | null;
};

export type ValidateResponse =
  | { type: "progress"; done: number; total: number }
  | { type: "done"; report: AcvpReport; text: string }
  | { type: "error"; message: string };

function isRequest(value: unknown): value is ValidateRequest {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.results === "string" &&
    typeof r.expected === "string" &&
    (r.prompt === null || typeof r.prompt === "string")
  );
}

self.onmessage = (event: MessageEvent<unknown>) => {
  // Dedicated workers hear only from their creator; refuse anything else.
  if (event.origin !== "" && event.origin !== self.location.origin) return;
  if (!isRequest(event.data)) {
    self.postMessage({
      type: "error",
      message: "Invalid request payload",
    } satisfies ValidateResponse);
    return;
  }
  const { results, expected, prompt } = event.data;
  try {
    const answers = parseAcvpJson(results, "Your results file");
    let reference = parseAcvpJson(expected, "The expected results file");
    if (prompt !== null) {
      reference = mergeAcvp(
        parseAcvpJson(prompt, "The prompt file"),
        reference,
      );
    }
    let last = 0;
    const report = validateAcvp(reference, answers, (done, total) => {
      const now = performance.now();
      if (now - last > 100 || done === total) {
        last = now;
        self.postMessage({
          type: "progress",
          done,
          total,
        } satisfies ValidateResponse);
      }
    });
    self.postMessage({
      type: "done",
      report,
      text: formatAcvpReport(report),
    } satisfies ValidateResponse);
  } catch (e) {
    self.postMessage({
      type: "error",
      message:
        e instanceof AcvpError
          ? e.message
          : "Validation failed. Check that the files are ACVP JSON.",
    } satisfies ValidateResponse);
  }
};
