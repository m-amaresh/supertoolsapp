"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faFileLines } from "@fortawesome/free-solid-svg-icons/faFileLines";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarCheckbox } from "@/components/Toolbar";
import { FileDropZone } from "@/components/tool/FileDropZone";
import {
  ToolAction,
  ToolActions,
  ToolEmptyState,
  ToolFieldHeader,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useCheckedPdf } from "@/hooks/useCheckedPdf";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  countWords,
  extractPages,
  formatBytes,
  hasNoText,
  joinPages,
  MAX_PDF_BYTES,
  textFileName,
} from "@/lib/pdf-text";
import { toolName } from "@/lib/tools";

const WORDING = { verb: "extract text from", noun: "Text extraction" };

export default function PdfToTextTool() {
  const checked = useCheckedPdf(WORDING);
  const { file, previewFile, select } = checked;
  const [loadError, setLoadError] = useState<string | null>(null);
  const { status, pageCount, documentRef } = usePdfDocument(previewFile, {
    onFailed: (message) => setLoadError(message),
  });

  const [markers, setMarkers] = useState(true);
  const [pages, setPages] = useState<string[] | null>(null);
  const [extractedFrom, setExtractedFrom] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attemptRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
  const [resultRef, focusResultOnNextRender] =
    useFocusResult<HTMLTextAreaElement>();

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
    };
  }, []);

  const selectFile = useCallback(
    (next: File | null) => {
      attemptRef.current += 1;
      setPages(null);
      setProgress(null);
      setError(null);
      setLoadError(null);
      select(next);
    },
    [select],
  );

  const text = useMemo(
    () => (pages ? joinPages(pages, markers) : ""),
    [markers, pages],
  );
  const empty = pages !== null && hasNoText(pages);

  // The download is built from what is on screen, and released when that
  // changes or the page goes.
  const downloadUrl = useMemo(
    () =>
      pages && !empty
        ? URL.createObjectURL(new Blob([text], { type: "text/plain" }))
        : null,
    [empty, pages, text],
  );
  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const handleExtract = useCallback(async () => {
    const document = documentRef.current;
    if (!document || !previewFile || progress !== null) return;
    attemptRef.current += 1;
    const attempt = attemptRef.current;
    setError(null);
    setPages(null);
    setProgress(`Reading page 1 of ${document.numPages}…`);
    try {
      const extracted = await extractPages(document, {
        isCancelled: () => attempt !== attemptRef.current,
        onProgress: (done, total) => {
          if (attempt === attemptRef.current && done < total) {
            setProgress(`Reading page ${done + 1} of ${total}…`);
          }
        },
      });
      if (attempt !== attemptRef.current) return;
      setPages(extracted);
      setExtractedFrom(previewFile.name);
      setProgress(null);
      if (!hasNoText(extracted)) focusResultOnNextRender();
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setProgress(null);
      setError(
        e instanceof Error
          ? `The text could not be read: ${e.message}`
          : "The text could not be read.",
      );
    }
  }, [documentRef, focusResultOnNextRender, previewFile, progress]);

  const shownError = error ?? loadError ?? checked.error;
  const ready = status === "ready" && previewFile !== null;
  const words = useMemo(() => countWords(text), [text]);

  let liveMessage = "";
  if (checked.checking) liveMessage = "Checking the PDF, please wait.";
  else if (progress) liveMessage = "Extracting text, please wait.";
  else if (shownError) liveMessage = `Could not extract text. ${shownError}`;
  else if (empty) liveMessage = "No text found. This PDF looks scanned.";
  else if (pages)
    liveMessage = `Text extracted: ${words.toLocaleString()} words from ${pages.length} ${pages.length === 1 ? "page" : "pages"}.`;
  else if (ready)
    liveMessage = `PDF loaded. ${pageCount} ${pageCount === 1 ? "page" : "pages"}.`;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/to-text")}
        description="Pull the text out of a PDF to copy, search or save as a .txt file. The document is read in your browser and never uploaded."
      />

      <ToolCard>
        <ToolOptionsBar>
          <ToolbarCheckbox
            checked={markers}
            onChange={setMarkers}
            label="Page markers"
          />
        </ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {shownError && (
            <AlertBox variant="error" role="presentation">
              <span>{shownError}</span>
              {!error && !loadError && checked.errorDetail && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-sm">
                    Engine output
                  </summary>
                  <pre className="mt-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap">
                    {checked.errorDetail}
                  </pre>
                </details>
              )}
            </AlertBox>
          )}
          {empty && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">No text found</span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                This PDF has no text layer, so its pages are most likely scanned
                images. Reading text out of images needs OCR, which this tool
                does not do.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleExtract();
            }}
            className="space-y-4"
          >
            <div>
              <ToolFieldHeader label="PDF to read">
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
                meta={`Up to ${formatBytes(MAX_PDF_BYTES)} · text PDFs only, no OCR`}
              >
                {file && (
                  <>
                    <span className="font-mono text-sm text-foreground">
                      {file.name}
                    </span>
                    <ToolMeta>
                      {formatBytes(file.size)}
                      {ready &&
                        ` · ${pageCount} ${pageCount === 1 ? "page" : "pages"}`}
                    </ToolMeta>
                  </>
                )}
              </FileDropZone>
            </div>

            <ToolActions hint={progress ?? undefined}>
              <Button
                type="submit"
                variant={pages ? "outline" : "default"}
                disabled={!ready || progress !== null}
              >
                <FontAwesomeIcon
                  icon={faFileLines}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {progress ? "Extracting..." : "Extract text"}
              </Button>
            </ToolActions>
          </form>

          {pages && !empty ? (
            <section>
              <ToolFieldHeader label="Extracted Text" htmlFor="pdf-text-output">
                <ToolMeta className="mr-1">
                  {words.toLocaleString()} words
                </ToolMeta>
                {downloadUrl && (
                  <Button asChild variant="ghost" size="sm">
                    <a
                      href={downloadUrl}
                      download={textFileName(extractedFrom)}
                    >
                      <FontAwesomeIcon
                        icon={faDownload}
                        className="h-3 w-3"
                        aria-hidden="true"
                      />
                      Download
                    </a>
                  </Button>
                )}
                <CopyButton text={text} />
              </ToolFieldHeader>
              <Textarea
                id="pdf-text-output"
                ref={resultRef}
                readOnly
                value={text}
                rows={16}
                className="field-sizing-content max-h-[40rem] min-h-40 font-mono"
              />
            </section>
          ) : (
            !empty && (
              <ToolEmptyState icon={faFileLines}>
                Click Extract text to read the PDF
              </ToolEmptyState>
            )
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        Reads the text the PDF itself contains, in the order it was written into
        each page. That is usually reading order, but columns and tables can
        come out interleaved. OCR is not supported: scanned pages are images
        with no text to read, and the tool says so rather than returning an
        empty file. Password-protected PDFs must be unlocked first. Everything
        runs locally with pdf.js; no bytes are sent anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
