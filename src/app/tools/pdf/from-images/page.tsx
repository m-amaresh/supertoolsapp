"use client";

import { faArrowLeft } from "@fortawesome/free-solid-svg-icons/faArrowLeft";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons/faArrowRight";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faImage } from "@fortawesome/free-solid-svg-icons/faImage";
import { faImages } from "@fortawesome/free-solid-svg-icons/faImages";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { SegmentedControl, ToolbarGroup } from "@/components/Toolbar";
import { FileDropZone } from "@/components/tool/FileDropZone";
import {
  ToolAction,
  ToolActions,
  ToolDownload,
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
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  ACCEPTED_IMAGE_TYPES,
  buildImagePdf,
  imagesPdfFileName,
  layoutPage,
  MAX_IMAGE_PIXELS,
  MAX_IMAGES,
  MAX_PREPARED_BYTES,
  type PageSize,
  type PdfImage,
  readJpegInfo,
  readRasterSize,
} from "@/lib/images-to-pdf";
import { prepareImage } from "@/lib/images-to-pdf-browser";
import { formatBytes, MAX_PDF_BYTES } from "@/lib/qpdf";
import { toolName } from "@/lib/tools";

const sizeOptions: { value: PageSize; label: string }[] = [
  { value: "fit", label: "Fit image" },
  { value: "a4", label: "A4" },
  { value: "letter", label: "Letter" },
];

interface QueuedImage {
  id: number;
  file: File;
}

interface BuiltResult {
  url: string;
  name: string;
  size: number;
  pages: number;
  /** Images scaled down to fit the browser's canvas limit. */
  reduced: string[];
}

function ImageThumbnail({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let thumb: string | null = null;
    // A JPEG with an unusually large header can still be converted, but
    // skip its preview instead of reading a full file just for a thumbnail.
    void file
      .slice(0, 128 * 1024)
      .arrayBuffer()
      .then((buffer) => {
        if (cancelled) return;
        const bytes = new Uint8Array(buffer);
        const size = readRasterSize(bytes) ?? readJpegInfo(bytes);
        if (
          size &&
          size.width > 0 &&
          size.height > 0 &&
          size.width * size.height <= MAX_IMAGE_PIXELS
        ) {
          thumb = URL.createObjectURL(file);
          setUrl(thumb);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (thumb) URL.revokeObjectURL(thumb);
    };
  }, [file]);

  // No preview when the size could not be read cheaply from the first 128 KB
  // (a JPEG with very large header segments, say) or exceeds the decode
  // limit. The image itself is unaffected; say so with an icon, not a gap.
  if (!url) {
    return (
      <FontAwesomeIcon
        icon={faImage}
        className="h-8 w-8 text-muted-foreground/60"
        aria-hidden="true"
      />
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: this URL refers to a local file.
    <img
      src={url}
      alt=""
      loading="lazy"
      className="max-h-full max-w-full object-contain"
    />
  );
}

export default function ImagesToPdfTool() {
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [pageSize, setPageSize] = useState<PageSize>("fit");
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<BuiltResult | null>(null);
  const [resultRef, requestFocus] = useFocusResult<HTMLAnchorElement>();

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
  const nextIdRef = useRef(1);
  const resultUrlRef = useRef<string | null>(null);
  const attemptRef = useRef(0);
  const activeRunRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const resetOutput = useCallback(() => {
    attemptRef.current += 1;
    setProgress(null);
    setError(null);
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
  }, []);

  const addFiles = useCallback(
    (files: File[]) => {
      resetOutput();
      setNotice(null);
      const usable = files.filter(
        (file) =>
          file.type.startsWith("image/") ||
          /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name),
      );
      const skipped = files.length - usable.length;
      const room = Math.max(0, MAX_IMAGES - images.length);
      const taken = usable.slice(0, room);
      const messages: string[] = [];
      if (skipped > 0) {
        messages.push(
          `${skipped} ${skipped === 1 ? "file was" : "files were"} not an image and ${skipped === 1 ? "was" : "were"} skipped.`,
        );
      }
      if (taken.length < usable.length) {
        messages.push(`Only the first ${MAX_IMAGES} images are used.`);
      }
      setNotice(messages.length > 0 ? messages.join(" ") : null);
      const added = taken.map((file) => ({
        id: nextIdRef.current++,
        file,
      }));
      setImages((current) => [...current, ...added].slice(0, MAX_IMAGES));
    },
    [images.length, resetOutput],
  );

  const move = useCallback(
    (from: number, to: number) => {
      resetOutput();
      setImages((current) => {
        if (to < 0 || to >= current.length) return current;
        const next = [...current];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return next;
      });
    },
    [resetOutput],
  );

  const remove = useCallback(
    (id: number) => {
      resetOutput();
      setImages((current) => current.filter((image) => image.id !== id));
    },
    [resetOutput],
  );

  const clearAll = useCallback(() => {
    resetOutput();
    setNotice(null);
    setImages([]);
  }, [resetOutput]);

  const totalBytes = images.reduce((sum, image) => sum + image.file.size, 0);
  const isWorking = progress !== null;

  const handleBuild = useCallback(async () => {
    if (images.length === 0 || isWorking) return;
    resetOutput();

    if (totalBytes > MAX_PDF_BYTES) {
      setError(
        `These images add up to ${formatBytes(totalBytes)}. The limit is ${formatBytes(MAX_PDF_BYTES)} so the browser tab stays responsive.`,
      );
      return;
    }

    const attempt = attemptRef.current;
    const queue = images;
    const size = pageSize;
    setProgress({ done: 0, total: queue.length });
    await activeRunRef.current;
    if (attempt !== attemptRef.current) return;

    let finish = () => {};
    activeRunRef.current = new Promise<void>((resolve) => {
      finish = resolve;
    });

    try {
      const pages: {
        image: PdfImage;
        layout: ReturnType<typeof layoutPage>;
      }[] = [];
      const reduced: string[] = [];
      let preparedBytes = 0;
      for (const [index, queued] of queue.entries()) {
        const prepared = await prepareImage(queued.file);
        if (attempt !== attemptRef.current) return;
        preparedBytes += prepared.image.bytes.length;
        if (preparedBytes > MAX_PREPARED_BYTES) {
          throw new Error(
            `The images come to more than ${formatBytes(MAX_PREPARED_BYTES)} once prepared, by ${queued.file.name}. Build the PDF from fewer images at a time.`,
          );
        }
        if (prepared.reduced) reduced.push(queued.file.name);
        pages.push({
          image: prepared.image,
          layout: layoutPage(prepared.image.width, prepared.image.height, size),
        });
        setProgress({ done: index + 1, total: queue.length });
      }

      const bytes = buildImagePdf(pages);
      const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      setProgress(null);
      setResult({
        url,
        name: imagesPdfFileName(queue.map((image) => image.file.name)),
        size: blob.size,
        pages: pages.length,
        reduced,
      });
      requestFocus();
    } catch (e) {
      if (attempt !== attemptRef.current) return;
      setProgress(null);
      setError(e instanceof Error ? e.message : "The PDF could not be built.");
    } finally {
      activeRunRef.current = null;
      finish();
    }
  }, [images, isWorking, pageSize, resetOutput, totalBytes, requestFocus]);

  let liveMessage = "";
  if (progress) {
    liveMessage = `Adding image ${Math.min(progress.done + 1, progress.total)} of ${progress.total}, please wait.`;
  } else if (error) {
    liveMessage = `Could not build the PDF. ${error}`;
  } else if (result) {
    liveMessage = `PDF built with ${result.pages} ${result.pages === 1 ? "page" : "pages"}. ${result.name} is ready to download.`;
  } else if (images.length > 0) {
    liveMessage = `${images.length} ${images.length === 1 ? "image" : "images"} queued.`;
  }

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/from-images")}
        description="Combine photos, scans and screenshots into one PDF, a page per image. Everything is built in your browser and never uploaded."
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Page size">
              <SegmentedControl
                value={pageSize}
                onChange={(value) => {
                  setPageSize(value);
                  resetOutput();
                }}
                options={sizeOptions}
                ariaLabel="Page size"
              />
            </ToolbarGroup>
          }
        ></ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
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
          {result && (
            <AlertBox variant="success" role="presentation">
              <span>
                PDF built: {result.pages}{" "}
                {result.pages === 1 ? "page" : "pages"},{" "}
                {formatBytes(result.size)}.
              </span>
            </AlertBox>
          )}
          {result && result.reduced.length > 0 && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">Some images were scaled down</span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                {result.reduced.join(", ")}{" "}
                {result.reduced.length === 1 ? "was" : "were"} larger than a
                browser can draw (about 16 megapixels), so{" "}
                {result.reduced.length === 1 ? "it was" : "they were"} reduced
                to fit.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleBuild();
            }}
            className="space-y-4"
          >
            <div>
              <ToolFieldHeader label="Images, in page order">
                {images.length > 0 && (
                  <ToolAction
                    icon={faUpload}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Add more
                  </ToolAction>
                )}
                {(images.length > 0 || result || error) && (
                  <ToolAction
                    icon={faXmark}
                    onClick={() => {
                      clearAll();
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
                accept={ACCEPTED_IMAGE_TYPES}
                multiple
                onFiles={addFiles}
                icon={faImages}
                prompt="Drop images here, or"
                linkText="choose files"
                meta={`JPG, PNG, WebP, GIF or BMP · up to ${MAX_IMAGES} images`}
              />

              {images.length > 0 && (
                <ol
                  className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3"
                  data-slot="image-queue"
                >
                  {images.map((image, index) => (
                    <li
                      key={image.id}
                      className="flex flex-col items-center gap-2 rounded-md border border-border bg-background p-2"
                      data-file={image.file.name}
                    >
                      <div className="flex h-[120px] w-full items-center justify-center overflow-hidden rounded-sm bg-muted/30">
                        <ImageThumbnail file={image.file} />
                      </div>
                      <div className="flex w-full min-w-0 flex-col items-center text-center">
                        <span className="font-mono text-xs text-muted-foreground">
                          Page {index + 1}
                        </span>
                        <span
                          className="block w-full truncate font-mono text-xs text-foreground"
                          title={image.file.name}
                        >
                          {image.file.name}
                        </span>
                        <ToolMeta className="text-xs">
                          {formatBytes(image.file.size)}
                        </ToolMeta>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={index === 0}
                          onClick={() => move(index, index - 1)}
                          aria-label={`Move ${image.file.name} earlier`}
                        >
                          <FontAwesomeIcon
                            icon={faArrowLeft}
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={index === images.length - 1}
                          onClick={() => move(index, index + 1)}
                          aria-label={`Move ${image.file.name} later`}
                        >
                          <FontAwesomeIcon
                            icon={faArrowRight}
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => remove(image.id)}
                          aria-label={`Remove ${image.file.name}`}
                        >
                          <FontAwesomeIcon
                            icon={faXmark}
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {images.length > 0 && (
                <ToolMeta className="mt-2 block text-xs">
                  {images.length} {images.length === 1 ? "image" : "images"} ·{" "}
                  {formatBytes(totalBytes)}
                </ToolMeta>
              )}
            </div>

            <ToolActions>
              <Button
                type="submit"
                variant={result ? "outline" : "default"}
                disabled={images.length === 0 || isWorking}
              >
                <FontAwesomeIcon
                  icon={faFilePdf}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {progress
                  ? `Adding ${Math.min(progress.done + 1, progress.total)} of ${progress.total}...`
                  : "Create PDF"}
              </Button>
            </ToolActions>
          </form>

          {result && (
            <ToolDownload
              label="Your PDF"
              href={result.url}
              name={result.name}
              meta={`${result.pages} ${result.pages === 1 ? "page" : "pages"} · ${formatBytes(result.size)}`}
              linkRef={resultRef}
            />
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        Upright RGB and grayscale JPGs are embedded unchanged. Rotated and CMYK
        JPGs are re-encoded after decoding. Other formats are stored losslessly,
        scaled down only past about 16 megapixels; transparent areas become
        white. &ldquo;Fit image&rdquo; makes each page the size of its picture;
        A4 and Letter turn to match each image and leave a half-inch margin.
      </ToolFootnote>

      <ToolFootnote className="mt-2">
        The PDF is assembled on this device. No image is sent anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
