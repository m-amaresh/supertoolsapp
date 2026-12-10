"use client";

import { faCompress } from "@fortawesome/free-solid-svg-icons/faCompress";
import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { SegmentedControl, ToolbarGroup } from "@/components/Toolbar";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolHint,
  ToolLabel,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
  ToolToolbar,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import {
  buildCompressArgs,
  type CompressionOutcome,
  compressedFileName,
  compressionOutcome,
  describeOutcome,
  formatBytes,
  interpretWorkerResponse,
  MAX_PDF_BYTES,
  type PdfCompressionLevel,
  type PdfCompressWorkerResponse,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-compress";
import { toolName } from "@/lib/tools";

const WORKER_URL = "/pdf/qpdf-compress-worker.js";

/** Scratch paths inside the worker's Emscripten filesystem. */
const INPUT_PATH = "in.pdf";
const OUTPUT_PATH = "out.pdf";

const levelOptions: { value: PdfCompressionLevel; label: string }[] = [
  { value: "lossless", label: "Lossless" },
  { value: "balanced", label: "Balanced" },
  { value: "strong", label: "Strong" },
];

const LEVEL_HINTS: Record<PdfCompressionLevel, string> = {
  lossless:
    "Repacks the file's internal structure and recompresses its streams. Nothing visible changes. Savings are usually modest.",
  balanced:
    "Lossless, plus large images re-encoded as JPEG at quality 75. Little visible difference for photos; text stays text.",
  strong:
    "Lossless, plus large images re-encoded as JPEG at quality 50. Smaller, with artefacts visible on close inspection.",
};

interface CompressedResult {
  /** Null when the output was no smaller, so there is nothing worth offering. */
  url: string | null;
  name: string;
  outcome: CompressionOutcome;
  level: PdfCompressionLevel;
  /** Non-fatal qpdf warnings, e.g. a repaired cross-reference table. */
  warnings: string[];
}

export default function PdfCompressTool() {
  const [file, setFile] = useState<File | null>(null);
  const [level, setLevel] = useState<PdfCompressionLevel>("balanced");
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string>("");
  const [result, setResult] = useState<CompressedResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultUrlRef = useRef<string | null>(null);
  /** Invalidates asynchronous results after any input change or unmount. */
  const attemptRef = useRef(0);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      workerRef.current?.terminate();
      workerRef.current = null;
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
    };
  }, []);

  /** Clear working state here; ignored callbacks cannot reset it later. */
  const abandonAttempt = useCallback(() => {
    attemptRef.current += 1;
    workerRef.current?.terminate();
    workerRef.current = null;
    setIsWorking(false);
  }, []);

  const resetOutput = useCallback(() => {
    abandonAttempt();
    setError(null);
    setErrorDetail("");
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
  }, [abandonAttempt]);

  const selectFile = useCallback(
    (next: File | null) => {
      setFile(next);
      resetOutput();
    },
    [resetOutput],
  );

  const handleClear = useCallback(() => {
    selectFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [selectFile]);

  /** The visible button opens the hidden input so keyboard users can reach it. */
  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInput = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      selectFile(event.target.files?.[0] ?? null);
    },
    [selectFile],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setIsDragging(false);
      const dropped = event.dataTransfer.files?.[0];
      if (dropped) selectFile(dropped);
    },
    [selectFile],
  );

  const handleCompress = useCallback(async () => {
    if (!file || isWorking) return;

    resetOutput();

    // Validate metadata before allocating file bytes or starting the engine.
    const invalidMetadata = validateRequestMetadata(file.size);
    if (invalidMetadata) {
      setError(invalidMetadata.message);
      return;
    }

    const attempt = attemptRef.current;
    const runLevel = level;
    setIsWorking(true);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());

      // Ignore a read completed after an input change or unmount.
      if (attempt !== attemptRef.current) return;

      const invalid = validateRequest(bytes);
      if (invalid) {
        setError(invalid.message);
        setIsWorking(false);
        return;
      }

      // The transfer below detaches `bytes`, so take the size first.
      const inputSize = bytes.byteLength;

      // A fresh worker drops the file's bytes after each run. qpdf's UMD
      // bundle requires a classic worker.
      workerRef.current?.terminate();
      const worker = new Worker(WORKER_URL);
      workerRef.current = worker;

      worker.onmessage = (event: MessageEvent<PdfCompressWorkerResponse>) => {
        worker.terminate();
        if (attempt !== attemptRef.current) return;
        workerRef.current = null;
        setIsWorking(false);

        const response = interpretWorkerResponse(event.data);
        if (!response.ok) {
          setError(response.message);
          setErrorDetail(response.detail);
          return;
        }

        const outcome = compressionOutcome(
          inputSize,
          response.bytes.byteLength,
        );

        // A file that came out no smaller is not offered: the original is
        // the better copy, and downloading a rewrite of it helps nobody.
        let url: string | null = null;
        if (outcome.smaller) {
          // The result occupies the whole transferred buffer; no copy needed.
          const blob = new Blob([response.bytes.buffer as ArrayBuffer], {
            type: "application/pdf",
          });
          url = URL.createObjectURL(blob);
          resultUrlRef.current = url;
        }

        setResult({
          url,
          name: compressedFileName(file.name),
          outcome,
          level: runLevel,
          warnings: response.warnings,
        });
      };

      worker.onerror = () => {
        worker.terminate();
        if (attempt !== attemptRef.current) return;
        workerRef.current = null;
        setIsWorking(false);
        setError(
          "The PDF engine failed to load. Reload the page and try again.",
        );
      };

      const args = buildCompressArgs(runLevel, INPUT_PATH, OUTPUT_PATH);
      const buffer = bytes.buffer as ArrayBuffer;
      worker.postMessage({ bytes: buffer, args }, [buffer]);
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setIsWorking(false);
      setError(e instanceof Error ? e.message : "Could not read that file.");
    }
  }, [file, isWorking, level, resetOutput]);

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void handleCompress();
    },
    [handleCompress],
  );

  // Single spoken summary. The visible alerts are `role="presentation"` so
  // this is the only thing announced.
  let liveMessage = "";
  if (isWorking) {
    liveMessage = "Compressing PDF, please wait.";
  } else if (error) {
    liveMessage = `Could not compress the PDF. ${error}`;
  } else if (result) {
    liveMessage = result.outcome.smaller
      ? `PDF compressed: ${describeOutcome(result.outcome)}. ${result.name} is ready to download.`
      : "The compressed copy was no smaller than the original, so there is nothing to download. Keep the original.";
  }

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/compress")}
        description="Shrink a PDF by repacking its structure and, optionally, re-encoding its images. Everything runs in your browser; the file is never uploaded."
      />

      <ToolCard>
        <ToolToolbar>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" onClick={openFilePicker}>
              <FontAwesomeIcon
                icon={faUpload}
                className="h-3 w-3"
                aria-hidden="true"
              />
              Choose PDF
            </Button>

            {/* Driven entirely by `openFilePicker`; kept out of the tab
                order because the buttons above are the real controls. */}
            <input
              id="pdf-upload"
              ref={fileInputRef}
              tabIndex={-1}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={handleFileInput}
            />

            {(file || result || error) && (
              <Button type="button" variant="ghost" onClick={handleClear}>
                <FontAwesomeIcon
                  icon={faXmark}
                  className="h-3 w-3"
                  aria-hidden="true"
                />
                Clear
              </Button>
            )}
          </div>
        </ToolToolbar>

        <ToolOptionsBar>
          <ToolbarGroup label="Compression">
            <SegmentedControl
              value={level}
              onChange={(value) => {
                setLevel(value);
                resetOutput();
              }}
              options={levelOptions}
              ariaLabel="Compression level"
            />
          </ToolbarGroup>
        </ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {error && (
            <AlertBox variant="error" role="presentation">
              <span>{error}</span>
              {errorDetail && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-[12px] opacity-80">
                    Engine output
                  </summary>
                  <pre className="mt-1 overflow-x-auto font-mono text-[12px] whitespace-pre-wrap">
                    {errorDetail}
                  </pre>
                </details>
              )}
            </AlertBox>
          )}

          {result?.outcome.smaller && (
            <AlertBox variant="success" role="presentation">
              <span>{describeOutcome(result.outcome)}.</span>
              {result.outcome.marginal && (
                <span className="mt-0.5 text-[12px] text-muted-foreground">
                  This file was already compact.
                  {result.level !== "strong" &&
                    " A stronger level may do better if it contains large images."}
                </span>
              )}
            </AlertBox>
          )}

          {result && !result.outcome.smaller && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">
                The compressed copy is no smaller — keep your original
              </span>
              <span className="mt-0.5 text-[12px] text-muted-foreground">
                {describeOutcome(result.outcome)}. The file is already about as
                compact as qpdf can make it
                {result.level !== "strong"
                  ? ". Try Strong if it contains large images that are not already JPEG."
                  : ". Its images are probably already JPEG, which this tool does not downsample."}
              </span>
            </AlertBox>
          )}

          {result && result.warnings.length > 0 && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">
                qpdf repaired this file while compressing it
              </span>
              <span className="mt-0.5 text-[12px] text-muted-foreground">
                The compressed PDF is usable, but the original was structurally
                damaged. Check it before relying on it.
              </span>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] text-muted-foreground">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          {/* A real form: Enter submits without a key handler. */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <ToolLabel>PDF to compress</ToolLabel>
              {/** biome-ignore lint/a11y/noStaticElementInteractions: drop zone
               * duplicates the always-available "Choose PDF" button and the
               * keyboard-reachable button inside it. */}
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center gap-2 rounded-md border border-dashed px-4 py-8 text-center transition-colors ${
                  isDragging
                    ? "border-ring bg-muted/50"
                    : "border-border bg-muted/20"
                }`}
              >
                <FontAwesomeIcon
                  icon={faFilePdf}
                  className="h-6 w-6 text-muted-foreground"
                  aria-hidden="true"
                />
                {file ? (
                  <>
                    <span className="font-mono text-[13px] text-foreground">
                      {file.name}
                    </span>
                    <ToolMeta>{formatBytes(file.size)}</ToolMeta>
                  </>
                ) : (
                  <>
                    <span className="text-[13px] text-foreground">
                      Drop a PDF here, or{" "}
                      <button
                        type="button"
                        onClick={openFilePicker}
                        className="cursor-pointer underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        choose a file
                      </button>
                    </span>
                    <ToolMeta>Up to {formatBytes(MAX_PDF_BYTES)}</ToolMeta>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-md border border-border bg-muted/25 p-4">
              <ToolHint id="pdf-compress-level-hint">
                {LEVEL_HINTS[level]}
              </ToolHint>

              {/* Steps back once a result exists so Download is the obvious
                  next action; any change clears the result and restores it. */}
              <Button
                type="submit"
                size="lg"
                variant={result?.url ? "outline" : "default"}
                disabled={!file || isWorking}
                aria-describedby="pdf-compress-level-hint"
                className="mt-4 w-full sm:w-auto"
              >
                <FontAwesomeIcon
                  icon={faCompress}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {isWorking ? "Compressing..." : "Compress PDF"}
              </Button>
            </div>
          </form>

          {result?.url && (
            <div>
              <ToolLabel>Compressed PDF</ToolLabel>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/25 px-4 py-3">
                <div className="flex flex-col">
                  <span className="font-mono text-[13px] text-foreground">
                    {result.name}
                  </span>
                  <ToolMeta>
                    {formatBytes(result.outcome.after)}
                    {result.outcome.percent > 0 &&
                      ` · ${result.outcome.percent}% smaller`}
                  </ToolMeta>
                </div>
                <Button asChild>
                  <a href={result.url} download={result.name}>
                    <FontAwesomeIcon
                      icon={faDownload}
                      className="h-3 w-3"
                      aria-hidden="true"
                    />
                    Download
                  </a>
                </Button>
              </div>
            </div>
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        <strong className="font-semibold text-foreground">
          This tool does not lower image resolution.
        </strong>{" "}
        Scanned documents whose pages are already JPEG will shrink very little.
        Compressing also rewrites the file, so a digital signature on it will no
        longer validate — keep the signed original.
      </ToolFootnote>

      <ToolFootnote className="mt-2">
        Compression runs locally through a WebAssembly build of qpdf — the PDF
        is read in a Web Worker on this device and no bytes are sent anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
