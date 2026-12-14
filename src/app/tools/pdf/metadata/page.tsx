"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faEraser } from "@fortawesome/free-solid-svg-icons/faEraser";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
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
import { useCheckedPdf } from "@/hooks/useCheckedPdf";
import { type PdfDocumentProxy, usePdfDocument } from "@/hooks/usePdfDocument";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  cleanedFileName,
  collectMetadataFields,
  describeRemoval,
  formatBytes,
  MAX_PDF_BYTES,
  type MetadataField,
  runStripMetadata,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-metadata";
import { encryptedMessage } from "@/lib/qpdf-transform";
import { toolName } from "@/lib/tools";

const WORDING = { verb: "clean", noun: "Metadata removal" };
const ENCRYPTED = encryptedMessage(WORDING);

interface CleanedResult {
  url: string;
  name: string;
  size: number;
  summary: string;
  warnings: string[];
}

export default function PdfMetadataTool() {
  const checked = useCheckedPdf(WORDING);
  const { file, previewFile } = checked;
  /** Null while unread; an empty list means the document carries none. */
  const [fields, setFields] = useState<MetadataField[] | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");
  const [result, setResult] = useState<CleanedResult | null>(null);
  const [resultRef, requestFocus] = useFocusResult<HTMLAnchorElement>();

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
  const resultUrlRef = useRef<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const attemptRef = useRef(0);
  /** Guards the metadata read against a newer file. */
  const readTokenRef = useRef(0);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      readTokenRef.current += 1;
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
      readTokenRef.current += 1;
      select(next);
      setFields(null);
    },
    [resetOutput, select],
  );

  const handleLoaded = useCallback(
    async (_count: number, document: PdfDocumentProxy) => {
      const token = readTokenRef.current;
      try {
        const permissions = await document.getPermissions?.();
        if (token !== readTokenRef.current) return;
        if (permissions) {
          setError(ENCRYPTED);
          return;
        }
        const metadata = await document.getMetadata?.();
        if (token !== readTokenRef.current) return;
        // Read the XMP on its own: a packet pdf.js cannot walk must not cost
        // the reader the Info fields beside it.
        let xmp: Record<string, unknown> | null = null;
        try {
          xmp = metadata?.metadata
            ? Object.fromEntries(metadata.metadata)
            : null;
        } catch {
          xmp = null;
        }
        setFields(collectMetadataFields(metadata?.info ?? {}, xmp));
      } catch {
        if (token !== readTokenRef.current) return;
        // Unreadable metadata is no reason not to strip it.
        setFields([]);
      }
    },
    [],
  );

  const handleFailed = useCallback((message: string, encrypted: boolean) => {
    setError(encrypted ? ENCRYPTED : message);
  }, []);

  const { status } = usePdfDocument(previewFile, {
    onLoaded: (count, document) => void handleLoaded(count, document),
    onFailed: handleFailed,
  });

  const handleStrip = useCallback(async () => {
    if (!previewFile || isWorking || fields === null) return;
    const file = previewFile;

    resetOutput();
    const invalidMetadata = validateRequestMetadata(file.size);
    if (invalidMetadata) {
      setError(invalidMetadata.message);
      return;
    }

    const attempt = attemptRef.current;
    const found = fields;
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

      const run = runStripMetadata(bytes);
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
        name: cleanedFileName(file.name),
        size: blob.size,
        summary: describeRemoval(found),
        warnings: response.warnings,
      });
      requestFocus();
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setIsWorking(false);
      setError(e instanceof Error ? e.message : "Could not read that file.");
    }
  }, [fields, isWorking, previewFile, resetOutput, requestFocus]);

  const shownError = error ?? checked.error;
  const shownDetail = error ? errorDetail : checked.errorDetail;

  let liveMessage = "";
  if (checked.checking) {
    liveMessage = "Checking the PDF, please wait.";
  } else if (isWorking) {
    liveMessage = "Removing metadata, please wait.";
  } else if (shownError) {
    liveMessage = `Could not clean the PDF. ${shownError}`;
  } else if (result) {
    liveMessage = `${result.summary} ${result.name} is ready to download.`;
  } else if (fields !== null) {
    liveMessage =
      fields.length === 0
        ? "PDF loaded. No document metadata found."
        : `PDF loaded. ${fields.length} metadata ${fields.length === 1 ? "field" : "fields"} found.`;
  }

  const reading =
    checked.checking || (previewFile !== null && status === "loading");
  const canRun =
    previewFile !== null && fields !== null && !shownError && !isWorking;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/metadata")}
        description="See the author, software and dates hidden in a PDF, then remove them. The document is cleaned in your browser and never uploaded."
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

          {result && (
            <AlertBox variant="success" role="presentation">
              <span>{result.summary}</span>
            </AlertBox>
          )}

          {result && result.warnings.length > 0 && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">
                qpdf repaired this file while cleaning it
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
              void handleStrip();
            }}
            className="space-y-4"
          >
            <div>
              <ToolFieldHeader label="PDF to clean">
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
            </div>

            {file && !shownError && (
              <div>
                <ToolLabel>Metadata in this file</ToolLabel>
                {reading || fields === null ? (
                  <p className="text-sm text-muted-foreground">
                    Reading the document…
                  </p>
                ) : fields.length === 0 ? (
                  <p className="rounded-md border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
                    No document metadata found. There is no title, author,
                    software or date recorded at the document level.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-md border border-border">
                    <table
                      className="w-full text-left text-sm"
                      data-slot="pdf-metadata-fields"
                    >
                      <thead className="bg-muted/40 text-xs text-muted-foreground">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-medium">
                            Field
                          </th>
                          <th scope="col" className="px-3 py-2 font-medium">
                            Value
                          </th>
                          <th scope="col" className="px-3 py-2 font-medium">
                            Stored in
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {fields.map((field) => (
                          <tr
                            key={`${field.source}:${field.label}`}
                            className="border-t border-border align-top"
                          >
                            <td className="px-3 py-2 font-medium whitespace-nowrap text-foreground">
                              {field.label}
                            </td>
                            <td className="px-3 py-2 font-mono break-all text-foreground">
                              {field.value}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                              {field.source === "info"
                                ? "Document info"
                                : "XMP"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <ToolActions>
              <Button
                type="submit"
                variant={result ? "outline" : "default"}
                disabled={!canRun}
              >
                <FontAwesomeIcon
                  icon={faEraser}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {isWorking ? "Removing..." : "Remove metadata"}
              </Button>
            </ToolActions>
          </form>

          {result && (
            <div>
              <ToolLabel>Cleaned PDF</ToolLabel>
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
        <strong className="font-semibold text-foreground">
          This removes document-level metadata only.
        </strong>{" "}
        The author name on a comment, filled-in form fields, attached files,
        metadata inside embedded images and anything written on the pages
        themselves are left as they are. Check those before sharing a sensitive
        document.
      </ToolFootnote>

      <ToolFootnote className="mt-2">
        The metadata is read with pdf.js and removed by a WebAssembly build of
        qpdf, both running on this device. No bytes are sent anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
