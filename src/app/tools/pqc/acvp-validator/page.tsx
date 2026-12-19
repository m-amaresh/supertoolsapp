"use client";

import { faFile } from "@fortawesome/free-solid-svg-icons/faFile";
import { faFlask } from "@fortawesome/free-solid-svg-icons/faFlask";
import { faListCheck } from "@fortawesome/free-solid-svg-icons/faListCheck";
import { faStop } from "@fortawesome/free-solid-svg-icons/faStop";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { RunShortcutHint } from "@/components/tool/RunShortcutHint";
import {
  ToolAction,
  ToolActions,
  ToolEmptyState,
  ToolFieldHeader,
  UploadAction,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolMeta,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useAttempt } from "@/hooks/useAttempt";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import {
  type AcvpReport,
  acvpSample,
  type CaseStatus,
  MAX_ACVP_FILE_BYTES,
  MAX_LISTED_PROBLEMS,
} from "@/lib/acvp-validator";
import { NOBLE_POST_QUANTUM_VERSION } from "@/lib/pqc-encoding";
import { formatBytes } from "@/lib/qpdf";
import { toolName } from "@/lib/tools";
import type { ValidateResponse } from "./validate.worker";

const TOOL_PATH = "/tools/pqc/acvp-validator";

type Slot = "results" | "expected" | "prompt";

interface LoadedFile {
  name: string;
  size: number;
  text: string;
}

const SLOTS: Record<Slot, { label: string; empty: string; required: boolean }> =
  {
    results: {
      label: "Your Results to Check",
      empty:
        "Upload your implementation's answers: the ACVP response JSON it wrote for the vector set.",
      required: true,
    },
    expected: {
      label: "NIST Expected Results",
      empty:
        "Upload NIST's internalProjection.json (inputs and answers), or expectedResults.json.",
      required: true,
    },
    prompt: {
      label: "NIST Prompt (optional)",
      empty:
        "With expectedResults.json, add prompt.json: it names each group and holds the inputs that randomized signatures are verified with.",
      required: false,
    },
  };

const STATUS_LABELS: Record<CaseStatus, string> = {
  pass: "Passed",
  verified: "Verified",
  fail: "Failed",
  missing: "Missing",
  "not-checked": "Not checked",
};

export default function AcvpValidator() {
  const [announcement, announce] = useAnnouncer();
  const [files, setFiles] = useState<Record<Slot, LoadedFile | null>>({
    results: null,
    expected: null,
    prompt: null,
  });
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<{
    report: AcvpReport;
    text: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reportRef, focusReport] = useFocusResult<HTMLElement>();
  const workerRef = useRef<Worker | null>(null);
  const readAttempt = useAttempt();

  const stop = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setRunning(false);
    setProgress(null);
  }, []);
  useEffect(() => stop, [stop]);

  // A new or removed file makes an earlier report stale: it goes.
  const setFile = useCallback(
    (slot: Slot, file: LoadedFile | null) => {
      stop();
      setReport(null);
      setError(null);
      announce("");
      setFiles((current) => ({ ...current, [slot]: file }));
    },
    [announce, stop],
  );

  const choose = useCallback(
    async (slot: Slot, file: File) => {
      const attempt = readAttempt.begin();
      if (file.size > MAX_ACVP_FILE_BYTES) {
        setError(
          `${file.name} is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_ACVP_FILE_BYTES)} per file.`,
        );
        return;
      }
      try {
        const text = await file.text();
        if (!readAttempt.isCurrent(attempt)) return;
        setFile(slot, { name: file.name, size: file.size, text });
      } catch {
        if (readAttempt.isCurrent(attempt))
          setError(`${file.name} could not be read.`);
      }
    },
    [readAttempt, setFile],
  );

  const validate = useCallback(() => {
    if (!files.results || !files.expected) {
      setError("Upload your results and NIST's expected results first.");
      return;
    }
    stop();
    setError(null);
    setReport(null);
    announce("");
    setRunning(true);
    const failed = () => {
      stop();
      setError("The validator failed to start in this browser.");
    };
    // Construction itself can throw (a blocked or unsupported worker),
    // before any error handler exists.
    let worker: Worker;
    try {
      worker = new Worker(new URL("./validate.worker.ts", import.meta.url));
    } catch {
      failed();
      return;
    }
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<ValidateResponse>) => {
      if (workerRef.current !== worker) {
        worker.terminate();
        return;
      }
      const message = event.data;
      if (message.type === "progress") {
        setProgress({ done: message.done, total: message.total });
        return;
      }
      worker.terminate();
      workerRef.current = null;
      setRunning(false);
      setProgress(null);
      if (message.type === "error") {
        setError(message.message);
        return;
      }
      setReport({ report: message.report, text: message.text });
      focusReport();
      const { counts, total } = message.report;
      announce(
        `Checked ${total} cases: ${counts.pass + counts.verified} passed, ${counts.fail} failed, ${counts.missing} missing, ${counts["not-checked"]} not checked.`,
      );
    };
    worker.onerror = () => {
      if (workerRef.current !== worker) return;
      failed();
    };
    try {
      worker.postMessage({
        results: files.results.text,
        expected: files.expected.text,
        prompt: files.prompt?.text ?? null,
      });
    } catch {
      failed();
    }
  }, [announce, files, focusReport, stop]);

  useRunShortcut(validate);

  const loadSample = useCallback(() => {
    const sample = acvpSample();
    stop();
    setReport(null);
    setError(null);
    announce(
      "Sample loaded: three ML-KEM-512 keyGen cases, with one wrong and one missing answer.",
    );
    setFiles({
      results: {
        name: "sample-results.json",
        size: sample.results.length,
        text: sample.results,
      },
      expected: {
        name: "sample-expected.json",
        size: sample.expected.length,
        text: sample.expected,
      },
      prompt: null,
    });
  }, [announce, stop]);

  const fileSection = (slot: Slot) => {
    const file = files[slot];
    const { label, empty } = SLOTS[slot];
    return (
      <section key={slot}>
        <ToolFieldHeader label={label}>
          <UploadAction onChange={(chosen) => choose(slot, chosen)} />
          {file && (
            <ToolAction
              icon={faXmark}
              onClick={() => setFile(slot, null)}
              aria-label={`Clear ${label}`}
            >
              Clear
            </ToolAction>
          )}
        </ToolFieldHeader>
        <ToolEmptyState icon={faFile}>
          {file ? `${file.name} · ${formatBytes(file.size)}` : empty}
        </ToolEmptyState>
      </section>
    );
  };

  const summary = report?.report;
  const allGood =
    summary &&
    summary.counts.fail === 0 &&
    summary.counts.missing === 0 &&
    summary.counts["not-checked"] === 0;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(TOOL_PATH)}
        description="Check your ML-KEM, ML-DSA or SLH-DSA implementation's answers against NIST's ACVP test vectors, in your browser"
      />

      <ToolCard>
        <ToolStatusStack>
          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
          {running && (
            <AlertBox variant="warn">
              <span>
                Validating…
                {progress
                  ? ` ${progress.done.toLocaleString("en-US")} of ${progress.total.toLocaleString("en-US")} cases`
                  : " reading the files"}
              </span>
            </AlertBox>
          )}
          {summary &&
            (allGood ? (
              <AlertBox variant="success" role="presentation">
                <span>
                  All {summary.total.toLocaleString("en-US")} cases match NIST's
                  expected results.
                </span>
              </AlertBox>
            ) : (
              <AlertBox variant="warn" role="presentation">
                <span>
                  {summary.counts.fail.toLocaleString("en-US")} failed,{" "}
                  {summary.counts.missing.toLocaleString("en-US")} missing and{" "}
                  {summary.counts["not-checked"].toLocaleString("en-US")} not
                  checked, of {summary.total.toLocaleString("en-US")} cases.
                </span>
              </AlertBox>
            ))}
        </ToolStatusStack>

        <ToolBody>
          {fileSection("results")}
          {fileSection("expected")}
          {fileSection("prompt")}

          <ToolActions hint="ML-KEM keyGen and encapDecap; ML-DSA and SLH-DSA keyGen, sigGen and sigVer. Files stay in this tab.">
            <Button
              type="button"
              onClick={validate}
              aria-busy={running}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={faListCheck}
                className="h-3 w-3"
                aria-hidden="true"
              />
              {running ? "Validating…" : "Validate"}
              <RunShortcutHint />
            </Button>
            {running ? (
              <ToolAction icon={faStop} onClick={stop}>
                Stop
              </ToolAction>
            ) : (
              <ToolAction icon={faFlask} onClick={loadSample}>
                Load sample
              </ToolAction>
            )}
          </ToolActions>

          {summary && report ? (
            <section
              ref={reportRef}
              tabIndex={-1}
              aria-label="Validation report"
              className="space-y-4 rounded-md focus:outline-2 focus:outline-offset-2 focus:outline-ring"
            >
              <ToolFieldHeader label="Validation Report">
                <ToolMeta>
                  {summary.algorithm} {summary.mode}
                  {summary.vsId !== undefined ? ` · vsId ${summary.vsId}` : ""}
                </ToolMeta>
                <CopyButton text={report.text} />
              </ToolFieldHeader>
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Results by test group</caption>
                  <thead className="bg-muted/40 text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Group
                      </th>
                      {(
                        ["pass", "fail", "missing", "not-checked"] as const
                      ).map((status) => (
                        <th
                          key={status}
                          scope="col"
                          className="px-3 py-2 text-right font-medium"
                        >
                          {status === "pass" ? "Passed" : STATUS_LABELS[status]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {summary.groups.map((group) => (
                      <tr key={group.tgId} className="border-t border-border">
                        <th scope="row" className="px-3 py-2 font-normal">
                          <span className="font-mono">tgId {group.tgId}</span>{" "}
                          <span className="text-muted-foreground">
                            {group.label}
                          </span>
                        </th>
                        <td className="px-3 py-2 text-right font-mono">
                          {group.counts.pass + group.counts.verified}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {group.counts.fail}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {group.counts.missing}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {group.counts["not-checked"]}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {summary.problems.length > 0 && (
                <div>
                  <p className="mb-2 text-sm text-muted-foreground">
                    {summary.problems.length === MAX_LISTED_PROBLEMS
                      ? `The first ${MAX_LISTED_PROBLEMS} cases to look at:`
                      : "Cases to look at:"}
                  </p>
                  <ul className="space-y-1 font-mono text-sm">
                    {summary.problems.map((p) => (
                      <li key={`${p.tgId}:${p.tcId}`} className="break-all">
                        tgId {p.tgId} tcId {p.tcId}:{" "}
                        <span className="font-medium">
                          {STATUS_LABELS[p.status]}
                        </span>
                        {p.detail ? (
                          <span className="text-muted-foreground">
                            {" "}
                            — {p.detail}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {summary.unmatched > 0 && (
                <p className="text-sm text-muted-foreground">
                  {summary.unmatched.toLocaleString("en-US")} answers in your
                  results match no expected case.
                </p>
              )}
            </section>
          ) : (
            <ToolEmptyState icon={faListCheck}>
              Click Validate to check your results against NIST's
            </ToolEmptyState>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Compares each answer with NIST's expected value; randomized signatures,
        which never match byte for byte, are verified with{" "}
        <code className="font-mono">@noble/post-quantum</code>{" "}
        {NOBLE_POST_QUANTUM_VERSION} instead, whose authors report a self-audit
        (of version 0.6.1) and no independent audit. A case it cannot check (no
        inputs to verify with, or a pre-hash weaker than the parameter set) is
        reported as not checked, never as passed. This is a development aid, not
        NIST validation: only an accredited lab can run official CAVP testing.
        Files up to {formatBytes(MAX_ACVP_FILE_BYTES)} stay in this tab.
      </ToolFootnote>
    </ToolPage>
  );
}
