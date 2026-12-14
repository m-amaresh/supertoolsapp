"use client";

import { faArrowLeft } from "@fortawesome/free-solid-svg-icons/faArrowLeft";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons/faArrowRight";
import { faClone } from "@fortawesome/free-solid-svg-icons/faClone";
import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faFloppyDisk } from "@fortawesome/free-solid-svg-icons/faFloppyDisk";
import { faRotateLeft } from "@fortawesome/free-solid-svg-icons/faRotateLeft";
import { faRotateRight } from "@fortawesome/free-solid-svg-icons/faRotateRight";
import { faTrashCan } from "@fortawesome/free-solid-svg-icons/faTrashCan";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { FileDropZone } from "@/components/tool/FileDropZone";
import { PdfPageCanvas } from "@/components/tool/PdfPageCanvas";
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
  ToolLabel,
  ToolLiveRegion,
  ToolMeta,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { useCheckedPdf } from "@/hooks/useCheckedPdf";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  deletePage,
  describeOrganize,
  duplicatePage,
  formatBytes,
  initialPages,
  isUnchanged,
  MAX_ORGANIZE_PAGES,
  MAX_PDF_BYTES,
  movePage,
  type OrganizedPage,
  organizedFileName,
  rotatePage,
  runOrganize,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-organize";
import { rotationTransform, THUMBNAIL_WIDTH } from "@/lib/pdf-preview";
import { toolName } from "@/lib/tools";

const WORDING = { verb: "organize", noun: "Organizing" };

interface OrganizedResult {
  url: string;
  name: string;
  size: number;
  summary: string;
  warnings: string[];
}

type PageAction =
  | "earlier"
  | "later"
  | "rotate-left"
  | "rotate-right"
  | "duplicate"
  | "delete";

export default function PdfOrganizeTool() {
  const checked = useCheckedPdf(WORDING);
  const { file, previewFile, select } = checked;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pages, setPages] = useState<OrganizedPage[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [tooLong, setTooLong] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");
  const [result, setResult] = useState<OrganizedResult | null>(null);
  const [resultRef, requestFocus] = useFocusResult<HTMLAnchorElement>();
  const [viewerPage, setViewerPage] = useState<number | null>(null);

  const { status, documentRef } = usePdfDocument(previewFile, {
    onLoaded: (count) => {
      setPageCount(count);
      setTooLong(count > MAX_ORGANIZE_PAGES);
      setPages(count > MAX_ORGANIZE_PAGES ? [] : initialPages(count));
    },
    onFailed: (message) => setLoadError(message),
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
  const gridRef = useRef<HTMLOListElement>(null);
  const resultUrlRef = useRef<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  /** Invalidates asynchronous results after any edit, new file or unmount. */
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
      setPages([]);
      setPageCount(0);
      setTooLong(false);
      setLoadError(null);
      setViewerPage(null);
      setAnnouncement("");
      select(next);
    },
    [resetOutput, select],
  );

  /** Put focus on a page's control after the grid re-renders. */
  const focusControl = useCallback((id: string, action: PageAction) => {
    requestAnimationFrame(() => {
      gridRef.current
        ?.querySelector<HTMLButtonElement>(
          `[data-page-id="${id}"] [data-action="${action}"]`,
        )
        ?.focus();
    });
  }, []);

  const act = useCallback(
    (index: number, action: PageAction) => {
      const page = pages[index];
      if (!page) return;
      resetOutput();
      const position = index + 1;
      let next = pages;
      let message = "";
      switch (action) {
        case "earlier":
        case "later": {
          const to = action === "earlier" ? index - 1 : index + 1;
          next = movePage(pages, index, to);
          message = `Page moved to position ${to + 1} of ${pages.length}.`;
          // The pressed button is disabled at either end; keep focus usable.
          if (to === 0) focusControl(page.id, "later");
          else if (to === pages.length - 1) focusControl(page.id, "earlier");
          break;
        }
        case "rotate-left":
        case "rotate-right": {
          next = rotatePage(pages, index, action === "rotate-left" ? -1 : 1);
          const turned = next[index].rotation;
          message = `Page ${position} ${turned === 0 ? "back upright" : `turned ${turned}° clockwise`}.`;
          break;
        }
        case "duplicate":
          next = duplicatePage(pages, index);
          message = `Page ${position} duplicated. ${next.length} pages.`;
          break;
        case "delete": {
          if (pages.length === 1) return;
          next = deletePage(pages, index);
          message = `Page ${position} deleted. ${next.length} pages left.`;
          const neighbour = next[Math.min(index, next.length - 1)];
          if (neighbour) focusControl(neighbour.id, "delete");
          break;
        }
      }
      setPages(next);
      setAnnouncement(message);
    },
    [focusControl, pages, resetOutput],
  );

  const reset = useCallback(() => {
    resetOutput();
    setPages(initialPages(pageCount));
    setAnnouncement("Pages reset to the original order.");
  }, [pageCount, resetOutput]);

  const handleSave = useCallback(async () => {
    if (!previewFile || isWorking || pages.length === 0) return;
    const source = previewFile;
    resetOutput();
    const invalidMetadata = validateRequestMetadata(source.size);
    if (invalidMetadata) {
      setError(invalidMetadata.message);
      return;
    }
    const attempt = attemptRef.current;
    const plan = pages;
    setIsWorking(true);
    try {
      const bytes = new Uint8Array(await source.arrayBuffer());
      if (attempt !== attemptRef.current) return;
      const invalid = validateRequest(bytes);
      if (invalid) {
        setError(invalid.message);
        setIsWorking(false);
        return;
      }
      const run = runOrganize(plan, bytes);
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
        name: organizedFileName(source.name),
        size: blob.size,
        summary: describeOrganize(plan, pageCount),
        warnings: response.warnings,
      });
      requestFocus();
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setIsWorking(false);
      setError(e instanceof Error ? e.message : "Could not read that file.");
    }
  }, [isWorking, pageCount, pages, previewFile, resetOutput, requestFocus]);

  const shownError = error ?? loadError ?? checked.error;
  const shownDetail = error
    ? errorDetail
    : loadError
      ? ""
      : checked.errorDetail;
  const ready = status === "ready" && pages.length > 0;
  const unchanged = isUnchanged(pages, pageCount);

  let liveMessage = announcement;
  if (checked.checking) liveMessage = "Checking the PDF, please wait.";
  else if (isWorking) liveMessage = "Saving the PDF, please wait.";
  else if (shownError)
    liveMessage = `Could not organize the PDF. ${shownError}`;
  else if (result)
    liveMessage = `${result.summary} ${result.name} is ready to download.`;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/organize")}
        description="Reorder, rotate, duplicate and delete pages, then save a new PDF. The document is rearranged in your browser and never uploaded."
      />

      <ToolCard>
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
          {tooLong && (
            <AlertBox variant="warn" role="presentation">
              <span>
                This PDF has {pageCount} pages. The organizer works on up to{" "}
                {MAX_ORGANIZE_PAGES}, so every page can be shown and moved. Use
                the PDF Splitter to extract the part you need first.
              </span>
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
                qpdf reported problems while saving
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
              void handleSave();
            }}
            className="space-y-4"
          >
            <div>
              <ToolFieldHeader label="PDF to organize">
                {file && (
                  <ToolAction
                    icon={faUpload}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Replace
                  </ToolAction>
                )}
                {(file || shownError) && (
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
                meta={`Up to ${formatBytes(MAX_PDF_BYTES)} and ${MAX_ORGANIZE_PAGES} pages`}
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

            {status === "loading" && (
              <ToolMeta className="block">Reading pages…</ToolMeta>
            )}

            {ready && (
              <section aria-label="Pages">
                <ToolFieldHeader label="Pages">
                  <ToolMeta className="mr-1">
                    {pages.length} {pages.length === 1 ? "page" : "pages"}
                    {pages.length !== pageCount && ` (was ${pageCount})`}
                  </ToolMeta>
                  {!unchanged && (
                    <ToolAction icon={faRotateLeft} onClick={reset}>
                      Reset
                    </ToolAction>
                  )}
                </ToolFieldHeader>
                <ol
                  ref={gridRef}
                  className="grid max-h-[560px] grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3 overflow-y-auto rounded-md border border-border bg-muted/20 p-3"
                  data-slot="organize-grid"
                >
                  {pages.map((page, index) => (
                    <li
                      key={page.id}
                      data-page-id={page.id}
                      data-source={page.source}
                      data-rotation={page.rotation}
                      className="flex flex-col items-center gap-2 rounded-md border border-border bg-background p-2"
                    >
                      <button
                        type="button"
                        onClick={() => setViewerPage(page.source)}
                        aria-label={`Open original page ${page.source}`}
                        className="flex cursor-pointer items-center justify-center overflow-hidden rounded-sm border border-border bg-background hover:border-ring/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        style={{
                          width: THUMBNAIL_WIDTH,
                          height: THUMBNAIL_WIDTH * 1.3,
                        }}
                      >
                        <div
                          className="transition-transform duration-200 motion-reduce:transition-none"
                          style={
                            page.rotation !== 0
                              ? { transform: rotationTransform(page.rotation) }
                              : undefined
                          }
                        >
                          <PdfPageCanvas
                            documentRef={documentRef}
                            pageNumber={page.source}
                          />
                        </div>
                      </button>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        <span className="font-semibold text-foreground">
                          {index + 1}
                        </span>
                        {page.source !== index + 1 && ` · was ${page.source}`}
                        {page.rotation !== 0 && ` · ${page.rotation}°`}
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        <PageButton
                          action="earlier"
                          icon={faArrowLeft}
                          label={`Move page ${index + 1} earlier`}
                          disabled={index === 0}
                          onClick={() => act(index, "earlier")}
                        />
                        <PageButton
                          action="rotate-left"
                          icon={faRotateLeft}
                          label={`Rotate page ${index + 1} left`}
                          onClick={() => act(index, "rotate-left")}
                        />
                        <PageButton
                          action="duplicate"
                          icon={faClone}
                          label={`Duplicate page ${index + 1}`}
                          onClick={() => act(index, "duplicate")}
                        />
                        <PageButton
                          action="later"
                          icon={faArrowRight}
                          label={`Move page ${index + 1} later`}
                          disabled={index === pages.length - 1}
                          onClick={() => act(index, "later")}
                        />
                        <PageButton
                          action="rotate-right"
                          icon={faRotateRight}
                          label={`Rotate page ${index + 1} right`}
                          onClick={() => act(index, "rotate-right")}
                        />
                        <PageButton
                          action="delete"
                          icon={faTrashCan}
                          label={`Delete page ${index + 1}`}
                          disabled={pages.length === 1}
                          onClick={() => act(index, "delete")}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <ToolActions
              hint={ready && unchanged ? "Change a page to save" : undefined}
            >
              <Button
                type="submit"
                variant={result ? "outline" : "default"}
                disabled={!ready || unchanged || isWorking}
              >
                <FontAwesomeIcon
                  icon={faFloppyDisk}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {isWorking ? "Saving..." : "Save PDF"}
              </Button>
            </ToolActions>
          </form>

          {result && (
            <div>
              <ToolLabel>Organized PDF</ToolLabel>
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
        Pages are copied, not redrawn: text, images, links and form fields come
        through untouched, and a rotation is added to each page&apos;s current
        orientation exactly as the thumbnails show it. Bookmarks that pointed at
        a deleted page no longer lead anywhere. Password-protected PDFs must be
        unlocked first. It runs locally through a WebAssembly build of qpdf, and
        no bytes are sent anywhere.
      </ToolFootnote>

      <PdfViewerDialog
        file={viewerPage !== null ? previewFile : null}
        initialPage={viewerPage ?? 1}
        onClose={() => setViewerPage(null)}
      />
    </ToolPage>
  );
}

function PageButton({
  action,
  icon,
  label,
  disabled,
  onClick,
}: {
  action: PageAction;
  icon: typeof faArrowLeft;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      data-action={action}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <FontAwesomeIcon icon={icon} className="h-3 w-3" aria-hidden="true" />
    </Button>
  );
}
