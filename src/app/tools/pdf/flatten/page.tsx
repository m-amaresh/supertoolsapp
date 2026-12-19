"use client";

import { faStamp } from "@fortawesome/free-solid-svg-icons/faStamp";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { PdfFileField } from "@/components/tool/PdfFileField";
import { ToolActions, ToolDownload } from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { usePdfResult } from "@/hooks/usePdfResult";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  describeFlatten,
  flattenedFileName,
  runFlatten,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-flatten";
import { formatBytes } from "@/lib/qpdf";
import { toolName } from "@/lib/tools";

interface FlattenedResult {
  url: string;
  name: string;
  size: number;
  summary: string;
  warnings: string[];
}

export default function PdfFlattenTool() {
  const [file, setFile] = useState<File | null>(null);
  const output = usePdfResult<FlattenedResult>();
  const { isWorking, error, errorDetail, result, resultRef, showError } =
    output;
  const resetOutput = output.reset;

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();

  const selectFile = useCallback(
    (next: File | null) => {
      resetOutput();
      setFile(next);
      if (next) {
        const invalid = validateRequestMetadata(next.size);
        if (invalid) showError(invalid.message);
      }
    },
    [resetOutput, showError],
  );

  const handleFlatten = useCallback(async () => {
    if (!file || isWorking) return;
    const run = output.begin();
    const invalidMetadata = validateRequestMetadata(file.size);
    if (invalidMetadata) return run.fail(invalidMetadata.message);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!run.isCurrent()) return;
      const invalid = validateRequest(bytes);
      if (invalid) return run.fail(invalid.message);

      const job = runFlatten(bytes);
      run.setCancel(job.cancel);
      const response = await job.promise;

      if (!response.ok) return run.fail(response.message, response.detail);

      run.succeed(
        new Blob([response.bytes.buffer as ArrayBuffer], {
          type: "application/pdf",
        }),
        (url, size) => ({
          url,
          name: flattenedFileName(file.name),
          size,
          summary: describeFlatten(response.info),
          warnings: response.warnings,
        }),
      );
    } catch (e) {
      run.fail(e instanceof Error ? e.message : "Could not read that file.");
    }
  }, [file, isWorking, output]);

  let liveMessage = "";
  if (isWorking) {
    liveMessage = "Flattening the PDF, please wait.";
  } else if (error) {
    liveMessage = `Could not flatten the PDF. ${error}`;
  } else if (result) {
    liveMessage = `${result.summary} ${result.name} is ready to download.`;
  }

  const canRun = file !== null && !isWorking && !error;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/flatten")}
        description="Turn filled form fields and drawable annotations into page content. Review the result before sharing. The file never leaves your browser."
      />

      <ToolCard>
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

          {result && (
            <AlertBox variant="success" role="presentation">
              <span>{result.summary}</span>
            </AlertBox>
          )}

          {result && result.warnings.length > 0 && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">
                qpdf reported problems while flattening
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
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleFlatten();
            }}
            className="space-y-4"
          >
            <div>
              <PdfFileField
                label="PDF to flatten"
                file={file}
                canClear={Boolean(result || error)}
                onFile={selectFile}
                onClear={() => selectFile(null)}
                focusChooser={focusChooser}
                inputRef={fileInputRef}
                chooserRef={chooserRef}
              />
            </div>

            <ToolActions>
              <Button
                type="submit"
                variant={result ? "outline" : "default"}
                disabled={!canRun}
              >
                <FontAwesomeIcon
                  icon={faStamp}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {isWorking ? "Flattening..." : "Flatten PDF"}
              </Button>
            </ToolActions>
          </form>

          {result && (
            <ToolDownload
              label="Flattened PDF"
              href={result.url}
              name={result.name}
              meta={formatBytes(result.size)}
              linkRef={resultRef}
            />
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        Flattened fields become page content. Missing appearances can trigger a
        redraw of all text and choice fields. The tool stops if it detects risks
        such as revealing a password, clipping text or losing a selection. Font
        measurements are estimates and can reject a field that would fit. Some
        comments can stay editable and some links can stop working. Check the
        result before sharing it and keep the original. Password-protected PDFs
        must be unlocked first. It runs locally through a WebAssembly build of
        qpdf, and no bytes are sent anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
