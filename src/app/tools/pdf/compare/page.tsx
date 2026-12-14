"use client";

import { faCodeCompare } from "@fortawesome/free-solid-svg-icons/faCodeCompare";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { ToolbarCheckbox } from "@/components/Toolbar";
import { DiffView } from "@/components/tool/DiffView";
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
import { useCheckedPdf } from "@/hooks/useCheckedPdf";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { useFocusResult } from "@/hooks/useRunShortcut";
import type { DiffLine, DiffOptions } from "@/lib/diff";
import {
  comparePdfText,
  extractPages,
  formatBytes,
  hasNoText,
  MAX_PDF_BYTES,
} from "@/lib/pdf-text";
import { toolName } from "@/lib/tools";

const WORDING = { verb: "compare", noun: "Comparison" };

/** One side of the comparison: its file, its check, its open document. */
function usePdfSide(onChange: () => void) {
  const checked = useCheckedPdf(WORDING);
  const [loadError, setLoadError] = useState<string | null>(null);
  const document = usePdfDocument(checked.previewFile, {
    onFailed: (message) => setLoadError(message),
  });
  const { select } = checked;
  const choose = useCallback(
    (file: File | null) => {
      onChange();
      setLoadError(null);
      select(file);
    },
    [onChange, select],
  );
  return {
    ...checked,
    choose,
    error: loadError ?? checked.error,
    ready: document.status === "ready" && checked.previewFile !== null,
    pageCount: document.pageCount,
    documentRef: document.documentRef,
  };
}

type Side = ReturnType<typeof usePdfSide>;

function PdfSlot({
  id,
  label,
  side,
}: {
  id: string;
  label: string;
  side: Side;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
  return (
    <div className="min-w-0">
      <ToolFieldHeader label={label}>
        {(side.file || side.error) && (
          <ToolAction
            icon={faXmark}
            onClick={() => {
              side.choose(null);
              focusChooser();
            }}
          >
            Clear
          </ToolAction>
        )}
      </ToolFieldHeader>
      <FileDropZone
        chooserRef={chooserRef}
        inputRef={inputRef}
        accept="application/pdf,.pdf"
        onFiles={([first]) => side.choose(first ?? null)}
        icon={faFilePdf}
        prompt="Drop a PDF here, or"
        linkText="choose a file"
        meta={`Up to ${formatBytes(MAX_PDF_BYTES)} · text PDFs only, no OCR`}
      >
        {side.file && (
          <>
            <span
              className="block max-w-full truncate font-mono text-sm text-foreground"
              data-slot={`${id}-name`}
            >
              {side.file.name}
            </span>
            <ToolMeta>
              {formatBytes(side.file.size)}
              {side.ready &&
                ` · ${side.pageCount} ${side.pageCount === 1 ? "page" : "pages"}`}
            </ToolMeta>
          </>
        )}
      </FileDropZone>
    </div>
  );
}

export default function PdfCompareTool() {
  const [options, setOptions] = useState<DiffOptions>({
    ignoreWhitespace: true,
    ignoreCase: false,
    trimLines: true,
  });
  const [diff, setDiff] = useState<DiffLine[] | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const attemptRef = useRef(0);
  const [resultRef, focusResultOnNextRender] = useFocusResult<HTMLDivElement>();

  /** Any change to a file or option discards the comparison on screen. */
  const invalidate = useCallback(() => {
    attemptRef.current += 1;
    setDiff(null);
    setIsWorking(false);
    setError(null);
    setNotice(null);
  }, []);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
    };
  }, []);

  const original = usePdfSide(invalidate);
  const changed = usePdfSide(invalidate);

  const setOption = (key: keyof DiffOptions) => (value: boolean) => {
    invalidate();
    setOptions((current) => ({ ...current, [key]: value }));
  };

  const handleCompare = useCallback(async () => {
    const left = original.documentRef.current;
    const right = changed.documentRef.current;
    if (!left || !right || isWorking) return;
    invalidate();
    const attempt = attemptRef.current;
    const isCancelled = () => attempt !== attemptRef.current;
    setIsWorking(true);
    try {
      const [leftPages, rightPages] = await Promise.all([
        extractPages(left, { isCancelled }),
        extractPages(right, { isCancelled }),
      ]);
      if (isCancelled()) return;
      setIsWorking(false);
      const blank = [
        hasNoText(leftPages) && "the original",
        hasNoText(rightPages) && "the changed PDF",
      ].filter(Boolean);
      if (blank.length > 0) {
        setNotice(
          `No text found in ${blank.join(" or ")}. Scanned pages are images, and OCR is not supported, so there is no text to compare.`,
        );
      }
      const result = comparePdfText(leftPages, rightPages, options);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setDiff(result.lines);
      focusResultOnNextRender();
    } catch (e) {
      if (isCancelled()) return;
      setIsWorking(false);
      setError(
        e instanceof Error
          ? `The text could not be read: ${e.message}`
          : "The text could not be read.",
      );
    }
  }, [
    changed.documentRef,
    focusResultOnNextRender,
    invalidate,
    isWorking,
    options,
    original.documentRef,
  ]);

  const canCompare = original.ready && changed.ready && !isWorking;
  const sideErrors = [
    original.error && `Original: ${original.error}`,
    changed.error && `Changed: ${changed.error}`,
  ].filter((message): message is string => Boolean(message));

  let liveMessage = "";
  if (original.checking || changed.checking)
    liveMessage = "Checking the PDF, please wait.";
  else if (isWorking) liveMessage = "Comparing, please wait.";
  else if (error) liveMessage = `Could not compare. ${error}`;
  else if (sideErrors.length > 0)
    liveMessage = `Could not compare. ${sideErrors.join(" ")}`;
  else if (diff) {
    const added = diff.filter((l) => l.type === "added").length;
    const removed = diff.filter((l) => l.type === "removed").length;
    liveMessage =
      added + removed === 0
        ? "The text of both PDFs is identical."
        : `${added} ${added === 1 ? "line" : "lines"} added, ${removed} removed.`;
  }

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/compare")}
        description="See what changed in the text between two versions of a PDF, line by line. Both files are read in your browser and never uploaded."
      />

      <ToolCard>
        <ToolOptionsBar>
          <ToolbarCheckbox
            checked={options.ignoreWhitespace}
            onChange={setOption("ignoreWhitespace")}
            label="Ignore whitespace"
          />
          <ToolbarCheckbox
            checked={options.ignoreCase}
            onChange={setOption("ignoreCase")}
            label="Ignore case"
          />
        </ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {sideErrors.map((message) => (
            <AlertBox key={message} variant="error" role="presentation">
              <span>{message}</span>
            </AlertBox>
          ))}
          {error && (
            <AlertBox variant="error" role="presentation">
              <span>{error}</span>
            </AlertBox>
          )}
          {notice && (
            <AlertBox variant="warn" role="presentation">
              <span>{notice}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleCompare();
            }}
            className="space-y-4"
          >
            <div className="grid gap-4 md:grid-cols-2">
              <PdfSlot
                id="compare-original"
                label="Original PDF"
                side={original}
              />
              <PdfSlot
                id="compare-changed"
                label="Changed PDF"
                side={changed}
              />
            </div>
            <ToolActions>
              <Button
                type="submit"
                variant={diff ? "outline" : "default"}
                disabled={!canCompare}
              >
                <FontAwesomeIcon
                  icon={faCodeCompare}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {isWorking ? "Comparing..." : "Compare"}
              </Button>
            </ToolActions>
          </form>
        </ToolBody>

        {diff ? (
          <DiffView
            diff={diff}
            resultRef={resultRef}
            label="Text Changes"
            identicalText="The text of both PDFs is identical"
            emptyText="Neither PDF contains any text"
          />
        ) : (
          <ToolEmptyState icon={faCodeCompare} className="mx-4 mb-4">
            Add both PDFs and click Compare
          </ToolEmptyState>
        )}
      </ToolCard>

      <ToolFootnote>
        Compares the text each PDF contains, line by line, ignoring where the
        page breaks fall. Changes to images, fonts, colours or layout are not
        detected. OCR is not supported, so scanned pages have no text to
        compare. Each document is limited to 5,000 lines, or about 3,100 each
        when both are long. Everything runs locally with pdf.js; no bytes are
        sent anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
