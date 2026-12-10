"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faFileImage } from "@fortawesome/free-solid-svg-icons/faFileImage";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faFileZipper } from "@fortawesome/free-solid-svg-icons/faFileZipper";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import JSZip from "jszip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { SegmentedControl, ToolbarGroup } from "@/components/Toolbar";
import { FileDropZone } from "@/components/tool/FileDropZone";
import { PdfPagePreview } from "@/components/tool/PdfPagePreview";
import { PdfViewerDialog } from "@/components/tool/PdfViewerDialog";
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
import { Input } from "@/components/ui/input";
import type { PdfDocumentProxy } from "@/hooks/usePdfDocument";
import { summarizePages } from "@/lib/pdf-split";
import {
  archiveFileName,
  type Dpi,
  describeImage,
  formatBytes,
  IMAGE_FORMATS,
  type ImageFormat,
  imageFileName,
  JPEG_QUALITY,
  MAX_PDF_BYTES,
  renderScale,
  resolveImagePages,
} from "@/lib/pdf-to-image";
import { encryptedMessage } from "@/lib/qpdf-transform";
import { toolName } from "@/lib/tools";

const ENCRYPTED = encryptedMessage({ verb: "convert", noun: "" });

const formatOptions: { value: ImageFormat; label: string }[] = [
  { value: "png", label: "PNG" },
  { value: "jpeg", label: "JPG" },
];

const dpiOptions: { value: `${Dpi}`; label: string }[] = [
  { value: "72", label: "72 DPI" },
  { value: "150", label: "150 DPI" },
  { value: "300", label: "300 DPI" },
];

interface RenderedImage {
  page: number;
  name: string;
  url: string;
  blob: Blob;
  width: number;
  height: number;
}

interface ConvertResult {
  images: RenderedImage[];
  /** Pages drawn below the chosen DPI to stay inside canvas limits. */
  reducedPages: number[];
}

/**
 * Draw one page onto a fresh canvas and encode it.
 *
 * The canvas is filled white first: a PDF page with no background paints
 * nothing there, which a PNG keeps as transparency and a JPEG turns black.
 */
async function renderPage(
  document: PdfDocumentProxy,
  pageNumber: number,
  dpi: number,
  format: ImageFormat,
): Promise<{ blob: Blob; width: number; height: number; reduced: boolean }> {
  const page = await document.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const { scale, reduced } = renderScale(base.width, base.height, dpi);
  const viewport = page.getViewport({ scale });

  const canvas = window.document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not create a canvas.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);

  try {
    await page.render({ canvas, canvasContext: context, viewport }).promise;
  } finally {
    page.cleanup();
  }

  const { mime } = IMAGE_FORMATS[format];
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, format === "jpeg" ? JPEG_QUALITY : undefined),
  );
  const { width, height } = canvas;
  // Release the backing store now rather than whenever GC gets to it; at
  // 300 DPI each one is tens of megabytes.
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error(`Page ${pageNumber} could not be encoded.`);
  return { blob, width, height, reduced };
}

export default function PdfToImageTool() {
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [format, setFormat] = useState<ImageFormat>("png");
  const [dpi, setDpi] = useState<`${Dpi}`>("150");
  const [spec, setSpec] = useState("");
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConvertResult | null>(null);
  const [viewerPage, setViewerPage] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const documentRef = useRef<PdfDocumentProxy | null>(null);
  const urlsRef = useRef<string[]>([]);
  const attemptRef = useRef(0);
  /** Guards the permission check against a newer file. */
  const loadTokenRef = useRef(0);

  const revokeUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      loadTokenRef.current += 1;
      for (const url of urlsRef.current) URL.revokeObjectURL(url);
    };
  }, []);

  const resetOutput = useCallback(() => {
    attemptRef.current += 1;
    setProgress(null);
    setError(null);
    revokeUrls();
    setResult(null);
  }, [revokeUrls]);

  const selectFile = useCallback(
    (next: File | null) => {
      resetOutput();
      loadTokenRef.current += 1;
      documentRef.current = null;
      setFile(next);
      setPageCount(null);
      setViewerPage(null);
    },
    [resetOutput],
  );

  const handleLoaded = useCallback(
    async (count: number, document: PdfDocumentProxy) => {
      const token = loadTokenRef.current;
      // pdf.js opens a document with only an owner password and would happily
      // draw it. The other PDF tools refuse any protected file, and turning a
      // copy-restricted document into images is exactly what its flags
      // forbid, so this one does too.
      const permissions = await document.getPermissions?.().catch(() => null);
      if (token !== loadTokenRef.current) return;
      if (permissions) {
        setError(ENCRYPTED);
        return;
      }
      documentRef.current = document;
      setPageCount(count);
    },
    [],
  );

  const handleFailed = useCallback((message: string, encrypted: boolean) => {
    setError(encrypted ? ENCRYPTED : message);
  }, []);

  const selection = useMemo(() => {
    if (pageCount === null) return null;
    return resolveImagePages(spec, pageCount);
  }, [pageCount, spec]);

  const isWorking = progress !== null;

  const handleConvert = useCallback(async () => {
    const document = documentRef.current;
    if (!file || !document || isWorking || !selection?.ok || !pageCount) {
      return;
    }

    resetOutput();
    const attempt = attemptRef.current;
    const pages = selection.pages;
    const runFormat = format;
    const runDpi = Number(dpi);
    const images: RenderedImage[] = [];
    const reducedPages: number[] = [];
    setProgress({ done: 0, total: pages.length });

    try {
      for (const [index, pageNumber] of pages.entries()) {
        const drawn = await renderPage(document, pageNumber, runDpi, runFormat);
        if (attempt !== attemptRef.current) return;
        const url = URL.createObjectURL(drawn.blob);
        urlsRef.current.push(url);
        images.push({
          page: pageNumber,
          name: imageFileName(file.name, pageNumber, pageCount, runFormat),
          url,
          blob: drawn.blob,
          width: drawn.width,
          height: drawn.height,
        });
        if (drawn.reduced) reducedPages.push(pageNumber);
        setProgress({ done: index + 1, total: pages.length });
      }
      setProgress(null);
      setResult({ images, reducedPages });
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setProgress(null);
      setError(
        e instanceof Error ? e.message : "A page could not be rendered.",
      );
    }
  }, [dpi, file, format, isWorking, pageCount, resetOutput, selection]);

  /** Stored, not deflated: PNG and JPEG are already compressed. */
  const downloadArchive = useCallback(async () => {
    if (!file || !result || isZipping) return;
    setIsZipping(true);
    const attempt = attemptRef.current;
    try {
      const zip = new JSZip();
      for (const image of result.images) zip.file(image.name, image.blob);
      const blob = await zip.generateAsync({
        type: "blob",
        compression: "STORE",
      });
      if (attempt !== attemptRef.current) return;
      const url = URL.createObjectURL(blob);
      urlsRef.current.push(url);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = archiveFileName(file.name);
      anchor.style.display = "none";
      window.document.body.appendChild(anchor);
      anchor.click();
      window.document.body.removeChild(anchor);
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setError(e instanceof Error ? e.message : "Could not build the archive.");
    } finally {
      setIsZipping(false);
    }
  }, [file, isZipping, result]);

  let liveMessage = "";
  if (progress) {
    liveMessage = `Rendering page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}, please wait.`;
  } else if (error) {
    liveMessage = `Could not convert the PDF. ${error}`;
  } else if (result) {
    const count = result.images.length;
    liveMessage = `${count} ${count === 1 ? "image" : "images"} ready to download.`;
  } else if (pageCount !== null) {
    liveMessage = `PDF loaded. ${pageCount} ${pageCount === 1 ? "page" : "pages"}.`;
  }

  const highlighted =
    selection?.ok && spec.trim() !== "" ? selection.pages : null;
  const listed = highlighted ? summarizePages(highlighted) : null;
  const canRun =
    file !== null && pageCount !== null && selection?.ok === true && !error;
  const totalBytes =
    result?.images.reduce((sum, image) => sum + image.blob.size, 0) ?? 0;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/to-image")}
        description="Turn PDF pages into PNG or JPG images at the resolution you need. Pages are drawn in your browser and never uploaded."
      />

      <ToolCard>
        <ToolToolbar>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => fileInputRef.current?.click()}
            >
              <FontAwesomeIcon
                icon={faUpload}
                className="h-3 w-3"
                aria-hidden="true"
              />
              Choose PDF
            </Button>
            {(file || result || error) && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => selectFile(null)}
              >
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
          <ToolbarGroup label="Format">
            <SegmentedControl
              value={format}
              onChange={(value) => {
                setFormat(value);
                resetOutput();
              }}
              options={formatOptions}
              ariaLabel="Image format"
            />
          </ToolbarGroup>
          <ToolbarGroup label="Resolution">
            <SegmentedControl
              value={dpi}
              onChange={(value) => {
                setDpi(value);
                resetOutput();
              }}
              options={dpiOptions}
              ariaLabel="Resolution"
            />
          </ToolbarGroup>
        </ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {error && (
            <AlertBox variant="error" role="presentation">
              <span>{error}</span>
            </AlertBox>
          )}

          {result && (
            <AlertBox variant="success" role="presentation">
              <span>
                {result.images.length}{" "}
                {result.images.length === 1 ? "image" : "images"} ready ·{" "}
                {formatBytes(totalBytes)}
              </span>
            </AlertBox>
          )}

          {result && result.reducedPages.length > 0 && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">
                Some pages were drawn below {dpi} DPI
              </span>
              <span className="mt-0.5 text-[12px] text-muted-foreground">
                Page {result.reducedPages.join(", ")}{" "}
                {result.reducedPages.length === 1 ? "is" : "are"} too large to
                draw at that resolution in a browser, so{" "}
                {result.reducedPages.length === 1 ? "it was" : "they were"}{" "}
                drawn at the largest size the canvas allows.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleConvert();
            }}
            className="space-y-4"
          >
            <div>
              <ToolLabel>PDF to convert</ToolLabel>
              <FileDropZone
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
                    <span className="font-mono text-[13px] text-foreground">
                      {file.name}
                    </span>
                    <ToolMeta>{formatBytes(file.size)}</ToolMeta>
                  </>
                )}
              </FileDropZone>

              <PdfPagePreview
                file={file}
                selected={highlighted}
                selectionHint="Highlighted pages will be converted."
                onLoaded={(count, document) =>
                  void handleLoaded(count, document)
                }
                onFailed={handleFailed}
                onOpenPage={setViewerPage}
                className="mt-3"
              />
            </div>

            <div className="rounded-md border border-border bg-muted/25 p-4">
              <ToolLabel htmlFor="pdf-image-range">Pages</ToolLabel>
              <Input
                id="pdf-image-range"
                value={spec}
                onChange={(event) => {
                  setSpec(event.target.value);
                  resetOutput();
                }}
                placeholder="All pages"
                disabled={pageCount === null}
                spellCheck={false}
                autoComplete="off"
                aria-describedby="pdf-image-range-hint"
                aria-invalid={selection?.ok === false}
                className="h-10 bg-background font-mono"
              />
              <ToolHint id="pdf-image-range-hint">
                {selection && !selection.ok
                  ? selection.message
                  : listed
                    ? `Converts pages ${listed}.`
                    : selection?.ok
                      ? `Converts ${selection.pages.length} ${selection.pages.length === 1 ? "page" : "pages"}, one image each.`
                      : "Leave empty for every page, or type a range such as 1-3, 7."}
              </ToolHint>

              <Button
                type="submit"
                size="lg"
                variant={result ? "outline" : "default"}
                disabled={!canRun || isWorking}
                className="mt-4 w-full sm:w-auto"
              >
                <FontAwesomeIcon
                  icon={faFileImage}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {progress
                  ? `Rendering ${Math.min(progress.done + 1, progress.total)} of ${progress.total}...`
                  : "Convert to images"}
              </Button>
            </div>
          </form>

          {result && (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <ToolLabel className="mb-0">Images</ToolLabel>
                {result.images.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void downloadArchive()}
                    disabled={isZipping}
                  >
                    <FontAwesomeIcon
                      icon={faFileZipper}
                      className="h-3 w-3"
                      aria-hidden="true"
                    />
                    {isZipping ? "Building ZIP..." : "Download all as ZIP"}
                  </Button>
                )}
              </div>
              <ul
                className="max-h-[420px] divide-y divide-border overflow-y-auto rounded-md border border-border bg-muted/25"
                data-slot="pdf-image-results"
              >
                {result.images.map((image) => (
                  <li
                    key={image.name}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-mono text-[13px] text-foreground">
                        {image.name}
                      </span>
                      <ToolMeta className="text-[12px]">
                        {describeImage(image.width, image.height)} ·{" "}
                        {formatBytes(image.blob.size)}
                      </ToolMeta>
                    </div>
                    <Button asChild variant="ghost" size="sm">
                      <a
                        href={image.url}
                        download={image.name}
                        aria-label={`Download page ${image.page}`}
                      >
                        <FontAwesomeIcon
                          icon={faDownload}
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                        Download
                      </a>
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        PNG keeps text edges crisp and suits documents and diagrams; JPG makes
        much smaller files from photographs. 150 DPI is plenty for a screen, 300
        DPI for print. Pages are drawn by pdf.js on this device, and no bytes
        are sent anywhere.
      </ToolFootnote>

      <PdfViewerDialog
        file={viewerPage !== null ? file : null}
        initialPage={viewerPage ?? 1}
        onClose={() => setViewerPage(null)}
      />
    </ToolPage>
  );
}
