"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faRotateRight } from "@fortawesome/free-solid-svg-icons/faRotateRight";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { SegmentedControl, ToolbarGroup } from "@/components/Toolbar";
import { FileDropZone } from "@/components/tool/FileDropZone";
import { PdfPagePreview } from "@/components/tool/PdfPagePreview";
import { PdfViewerDialog } from "@/components/tool/PdfViewerDialog";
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
  ToolHint,
  ToolLabel,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCheckedPdf } from "@/hooks/useCheckedPdf";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  describeRotation,
  formatBytes,
  MAX_PDF_BYTES,
  type RotateDirection,
  type RotateScope,
  resolveRotatePages,
  rotatedFileName,
  rotationDegrees,
  runRotate,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-rotate";
import { summarizePages } from "@/lib/pdf-split";
import { toolName } from "@/lib/tools";

const WORDING = { verb: "rotate", noun: "Rotation" };

const directionOptions: { value: RotateDirection; label: string }[] = [
  { value: "right", label: "90° right" },
  { value: "half", label: "180°" },
  { value: "left", label: "90° left" },
];

const scopeOptions: { value: RotateScope; label: string }[] = [
  { value: "all", label: "All pages" },
  { value: "range", label: "Some pages" },
];

interface RotatedResult {
  url: string;
  name: string;
  size: number;
  summary: string;
  warnings: string[];
}

export default function PdfRotateTool() {
  const checked = useCheckedPdf(WORDING);
  const { file, previewFile } = checked;
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [direction, setDirection] = useState<RotateDirection>("right");
  const [scope, setScope] = useState<RotateScope>("all");
  const [spec, setSpec] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");
  const [result, setResult] = useState<RotatedResult | null>(null);
  const [resultRef, requestFocus] = useFocusResult<HTMLAnchorElement>();
  const [viewerPage, setViewerPage] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
  const specInputRef = useRef<HTMLInputElement>(null);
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

  const { select } = checked;
  const selectFile = useCallback(
    (next: File | null) => {
      resetOutput();
      select(next);
      setPageCount(null);
      setViewerPage(null);
    },
    [resetOutput, select],
  );

  const handleLoaded = useCallback((count: number) => {
    setPageCount(count);
  }, []);

  const handleFailed = useCallback((message: string) => {
    setError(message);
  }, []);

  // Once a range is wanted and the document is open, put the cursor there.
  useEffect(() => {
    if (scope === "range" && pageCount !== null) specInputRef.current?.focus();
  }, [scope, pageCount]);

  const selection = useMemo(() => {
    if (pageCount === null) return null;
    return resolveRotatePages(scope, spec, pageCount);
  }, [pageCount, scope, spec]);

  const handleRotate = useCallback(async () => {
    if (!previewFile || isWorking || pageCount === null || !selection?.ok) {
      return;
    }
    const file = previewFile;

    resetOutput();
    const invalidMetadata = validateRequestMetadata(file.size);
    if (invalidMetadata) {
      setError(invalidMetadata.message);
      return;
    }

    const attempt = attemptRef.current;
    const pages = selection.pages;
    const runDirection = direction;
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

      const run = runRotate(runDirection, pages, pageCount, bytes);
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
        name: rotatedFileName(file.name),
        size: blob.size,
        summary: describeRotation(runDirection, pages.length, pageCount),
        warnings: response.warnings,
      });
      requestFocus();
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setIsWorking(false);
      setError(e instanceof Error ? e.message : "Could not read that file.");
    }
  }, [
    direction,
    isWorking,
    pageCount,
    previewFile,
    resetOutput,
    selection,
    requestFocus,
  ]);

  const shownError = error ?? checked.error;
  const shownDetail = error ? errorDetail : checked.errorDetail;

  let liveMessage = "";
  if (checked.checking) {
    liveMessage = "Checking the PDF, please wait.";
  } else if (isWorking) {
    liveMessage = "Rotating pages, please wait.";
  } else if (shownError) {
    liveMessage = `Could not rotate the PDF. ${shownError}`;
  } else if (result) {
    liveMessage = `${result.summary} ${result.name} is ready to download.`;
  } else if (pageCount !== null) {
    liveMessage = `PDF loaded. ${pageCount} ${pageCount === 1 ? "page" : "pages"}.`;
  }

  const listed =
    selection?.ok && scope === "range" ? summarizePages(selection.pages) : null;
  const canRun = previewFile !== null && selection?.ok === true && !isWorking;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/rotate")}
        description="Turn every page of a PDF, or just the ones that came out sideways. The document is rotated in your browser and never uploaded."
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Turn">
              <SegmentedControl
                value={direction}
                onChange={(value) => {
                  setDirection(value);
                  resetOutput();
                }}
                options={directionOptions}
                ariaLabel="Rotation"
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Pages">
            <SegmentedControl
              value={scope}
              onChange={(value) => {
                setScope(value);
                resetOutput();
              }}
              options={scopeOptions}
              ariaLabel="Pages to rotate"
            />
          </ToolbarGroup>
        </ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {shownError && (
            <AlertBox variant="error" role="presentation">
              <span>{shownError}</span>
              {shownDetail && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-sm">
                    Engine output
                  </summary>
                  <pre className="mt-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap">
                    {shownDetail}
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
                qpdf repaired this file while rotating it
              </span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                The rotated PDF is usable, but the original was structurally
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
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleRotate();
            }}
            className="space-y-4"
          >
            <div>
              <ToolFieldHeader label="PDF to rotate">
                {file && (
                  <ToolAction
                    icon={faUpload}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Replace
                  </ToolAction>
                )}
                {(file || result || shownError) && (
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

              <PdfPagePreview
                file={previewFile}
                selected={selection?.ok ? selection.pages : null}
                rotation={rotationDegrees(direction)}
                selectionHint="Highlighted pages will turn as shown."
                onLoaded={handleLoaded}
                onFailed={handleFailed}
                onOpenPage={setViewerPage}
                className="mt-3"
              />
            </div>

            {scope === "range" && (
              <div className="rounded-md border border-border bg-muted/25 p-4">
                <div>
                  <ToolLabel htmlFor="pdf-rotate-range">
                    Pages to turn
                  </ToolLabel>
                  <Input
                    id="pdf-rotate-range"
                    ref={specInputRef}
                    value={spec}
                    onChange={(event) => {
                      setSpec(event.target.value);
                      resetOutput();
                    }}
                    placeholder="e.g. 1-3, 7, r1"
                    disabled={pageCount === null}
                    spellCheck={false}
                    autoComplete="off"
                    aria-describedby="pdf-rotate-range-hint"
                    aria-invalid={selection?.ok === false && spec.trim() !== ""}
                    className="h-10 bg-background font-mono"
                  />
                  <ToolHint id="pdf-rotate-range-hint">
                    {selection && !selection.ok && spec.trim() !== ""
                      ? selection.message
                      : listed
                        ? `Turns pages ${listed}.`
                        : selection?.ok
                          ? `Turns ${selection.pages.length} pages.`
                          : "Ranges such as 2-6, lists such as 1,3,5, z for the last page and rN to count from the end."}
                  </ToolHint>
                </div>
              </div>
            )}

            <ToolActions>
              <Button
                type="submit"
                variant={result ? "outline" : "default"}
                disabled={!canRun}
              >
                <FontAwesomeIcon
                  icon={faRotateRight}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {isWorking ? "Rotating..." : "Rotate PDF"}
              </Button>
            </ToolActions>
          </form>

          {result && (
            <div>
              <ToolLabel>Rotated PDF</ToolLabel>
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
        Rotation is added to each page&apos;s current orientation, exactly as
        the thumbnails show it, and nothing on the page is re-drawn: text,
        images and links come through untouched. It runs locally through a
        WebAssembly build of qpdf, and no bytes are sent anywhere.
      </ToolFootnote>

      <PdfViewerDialog
        file={viewerPage !== null ? previewFile : null}
        initialPage={viewerPage ?? 1}
        onClose={() => setViewerPage(null)}
      />
    </ToolPage>
  );
}
