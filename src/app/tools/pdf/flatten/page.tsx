"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faStamp } from "@fortawesome/free-solid-svg-icons/faStamp";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { FileDropZone } from "@/components/tool/FileDropZone";
import {
  ToolAction,
  ToolActions,
  ToolFieldHeader,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLabel,
  ToolLiveRegion,
  ToolMeta,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  describeFlatten,
  flattenedFileName,
  formatBytes,
  MAX_PDF_BYTES,
  runFlatten,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-flatten";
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
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");
  const [result, setResult] = useState<FlattenedResult | null>(null);
  const [resultRef, requestFocus] = useFocusResult<HTMLAnchorElement>();

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
  const resultUrlRef = useRef<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  /** Invalidates asynchronous results after any input change or unmount. */
  const attemptRef = useRef(0);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      cancelRef.current?.();
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const resetOutput = useCallback(() => {
    attemptRef.current += 1;
    cancelRef.current?.();
    cancelRef.current = null;
    setIsWorking(false);
    setError(null);
    setErrorDetail("");
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
  }, []);

  const selectFile = useCallback(
    (next: File | null) => {
      resetOutput();
      setFile(next);
      if (next) {
        const invalid = validateRequestMetadata(next.size);
        if (invalid) setError(invalid.message);
      }
    },
    [resetOutput],
  );

  const handleFlatten = useCallback(async () => {
    if (!file || isWorking) return;
    resetOutput();
    const invalidMetadata = validateRequestMetadata(file.size);
    if (invalidMetadata) {
      setError(invalidMetadata.message);
      return;
    }

    const attempt = attemptRef.current;
    setIsWorking(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (attempt !== attemptRef.current) return;
      const invalid = validateRequest(bytes);
      if (invalid) {
        setError(invalid.message);
        setIsWorking(false);
        return;
      }

      const run = runFlatten(bytes);
      cancelRef.current = run.cancel;
      const response = await run.promise;
      if (attempt !== attemptRef.current) return;
      cancelRef.current = null;
      setIsWorking(false);

      if (!response.ok) {
        setError(response.message);
        setErrorDetail(response.detail);
        return;
      }

      const blob = new Blob([response.bytes.buffer as ArrayBuffer], {
        type: "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      setResult({
        url,
        name: flattenedFileName(file.name),
        size: blob.size,
        summary: describeFlatten(response.info),
        warnings: response.warnings,
      });
      requestFocus();
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setIsWorking(false);
      setError(e instanceof Error ? e.message : "Could not read that file.");
    }
  }, [file, isWorking, resetOutput, requestFocus]);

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
              <ToolFieldHeader label="PDF to flatten">
                {file && (
                  <ToolAction
                    icon={faUpload}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Replace
                  </ToolAction>
                )}
                {(file || result || error) && (
                  <ToolAction
                    icon={faXmark}
                    onClick={() => {
                      selectFile(null);
                      focusChooser();
                    }}
                  >
                    Clear
                  </ToolAction>
                )}
              </ToolFieldHeader>
              <FileDropZone
                chooserRef={chooserRef}
                inputRef={fileInputRef}
                accept="application/pdf,.pdf"
                onFiles={([first]) => selectFile(first ?? null)}
                icon={faFilePdf}
                prompt="Drop a PDF here, or"
                linkText="choose a file"
                meta={`Up to ${formatBytes(MAX_PDF_BYTES)}`}
              >
                {file && (
                  <>
                    <span className="font-mono text-sm text-foreground">
                      {file.name}
                    </span>
                    <ToolMeta>{formatBytes(file.size)}</ToolMeta>
                  </>
                )}
              </FileDropZone>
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
            <div>
              <ToolLabel>Flattened PDF</ToolLabel>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/25 px-4 py-3">
                <div className="flex flex-col">
                  <span className="font-mono text-sm text-foreground">
                    {result.name}
                  </span>
                  <ToolMeta>{formatBytes(result.size)}</ToolMeta>
                </div>
                <Button asChild>
                  <a ref={resultRef} href={result.url} download={result.name}>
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
