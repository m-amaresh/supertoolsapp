"use client";

import { faCompress } from "@fortawesome/free-solid-svg-icons/faCompress";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { SegmentedControl, ToolbarGroup } from "@/components/Toolbar";
import { PdfFileField } from "@/components/tool/PdfFileField";
import { ToolActions, ToolDownload } from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { usePdfResult } from "@/hooks/usePdfResult";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  type CompressionOutcome,
  compressedFileName,
  compressionOutcome,
  describeOutcome,
  formatBytes,
  type PdfCompressionLevel,
  runCompress,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-compress";
import { toolName } from "@/lib/tools";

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
  const output = usePdfResult<CompressedResult>();
  const { isWorking, error, errorDetail, result, resultRef } = output;
  /** Drops the result and stops a run in flight. */
  const resetOutput = output.reset;
  // With nothing to download, the notice saying so is the result.
  const [noGainRef, focusNoGain] = useFocusResult<HTMLDivElement>();

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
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
  const handleCompress = useCallback(async () => {
    if (!file || isWorking) return;

    const run = output.begin();

    // Validate metadata before allocating file bytes or starting the engine.
    const invalidMetadata = validateRequestMetadata(file.size);
    if (invalidMetadata) return run.fail(invalidMetadata.message);

    const runLevel = level;

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());

      // Ignore a read completed after an input change or unmount.
      if (!run.isCurrent()) return;

      const invalid = validateRequest(bytes);
      if (invalid) return run.fail(invalid.message);

      // Running transfers and detaches `bytes`, so take the size first.
      const inputSize = bytes.byteLength;

      const job = runCompress(runLevel, bytes);
      run.setCancel(job.cancel);
      const response = await job.promise;
      if (!response.ok) return run.fail(response.message, response.detail);

      const outcome = compressionOutcome(inputSize, response.bytes.byteLength);

      const described = {
        name: compressedFileName(file.name),
        outcome,
        level: runLevel,
        warnings: response.warnings,
      };
      // A file that came out no smaller is not offered: the original is the
      // better copy, and downloading a rewrite of it helps nobody. The
      // notice saying so is the result, and takes focus.
      if (!outcome.smaller) {
        if (run.isCurrent()) focusNoGain();
        return run.finish({ url: null, ...described });
      }
      // The result occupies the whole transferred buffer; no copy needed.
      run.succeed(
        new Blob([response.bytes.buffer as ArrayBuffer], {
          type: "application/pdf",
        }),
        (url) => ({ url, ...described }),
      );
    } catch (e) {
      run.fail(e instanceof Error ? e.message : "Could not read that file.");
    }
  }, [file, focusNoGain, isWorking, level, output]);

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
        <ToolOptionsBar
          primary={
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
          }
        ></ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {error && (
            <AlertBox variant="error" role="presentation">
              <span>{error}</span>
              {errorDetail && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-sm">
                    Engine output
                  </summary>
                  <pre className="mt-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap">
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
                <span className="mt-0.5 text-sm text-muted-foreground">
                  This file was already compact.
                  {result.level !== "strong" &&
                    " A stronger level may do better if it contains large images."}
                </span>
              )}
            </AlertBox>
          )}

          {result && !result.outcome.smaller && (
            // Focusable only from script, so the outcome takes focus without
            // joining the tab order.
            <div ref={noGainRef} tabIndex={-1} className="outline-none">
              <AlertBox variant="warn" role="presentation">
                <span className="font-medium">
                  The compressed copy is no smaller — keep your original
                </span>
                <span className="mt-0.5 text-sm text-muted-foreground">
                  {describeOutcome(result.outcome)}. The file is already about
                  as compact as qpdf can make it
                  {result.level !== "strong"
                    ? ". Try Strong if it contains large images."
                    : ". Its images are already compressed about as far as JPEG quality 50 goes, and this tool does not lower their resolution."}
                </span>
              </AlertBox>
            </div>
          )}

          {result && result.warnings.length > 0 && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">
                qpdf repaired this file while compressing it
              </span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                The compressed PDF is usable, but the original was structurally
                damaged. Check it before relying on it.
              </span>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-muted-foreground">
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
              <PdfFileField
                label="PDF to compress"
                file={file}
                canClear={Boolean(result || error)}
                onFile={selectFile}
                onClear={handleClear}
                focusChooser={focusChooser}
                inputRef={fileInputRef}
                chooserRef={chooserRef}
              />
            </div>

            <ToolActions
              hint={LEVEL_HINTS[level]}
              hintId="pdf-compress-level-hint"
            >
              {/* Steps back once a result exists so Download is the obvious
                  next action; any change clears the result and restores it. */}
              <Button
                type="submit"
                variant={result?.url ? "outline" : "default"}
                disabled={!file || isWorking}
                aria-describedby="pdf-compress-level-hint"
              >
                <FontAwesomeIcon
                  icon={faCompress}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {isWorking ? "Compressing..." : "Compress PDF"}
              </Button>
            </ToolActions>
          </form>

          {result?.url && (
            <ToolDownload
              label="Compressed PDF"
              href={result.url}
              name={result.name}
              meta={`${formatBytes(result.outcome.after)}${result.outcome.percent > 0 ? ` · ${result.outcome.percent}% smaller` : ""}`}
              linkRef={resultRef}
            />
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        <strong className="font-semibold text-foreground">
          This tool does not lower image resolution.
        </strong>{" "}
        Balanced and Strong re-encode large images as JPEG at the same
        resolution, which helps most when they were saved at high quality;
        heavily compressed scans have little left to give. Compressing also
        rewrites the file, so a digital signature on it will no longer validate
        — keep the signed original.
      </ToolFootnote>

      <ToolFootnote className="mt-2">
        Compression runs locally through a WebAssembly build of qpdf — the PDF
        is read in a Web Worker on this device and no bytes are sent anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
