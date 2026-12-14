"use client";

import { faArrowLeft } from "@fortawesome/free-solid-svg-icons/faArrowLeft";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons/faArrowRight";
import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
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
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  ACCEPTED_IMAGE_TYPES,
  buildImagePdf,
  canEmbedJpeg,
  imagesPdfFileName,
  layoutPage,
  MAX_IMAGE_PIXELS,
  MAX_IMAGES,
  MAX_PREPARED_BYTES,
  type PageSize,
  type PdfImage,
  readJpegInfo,
  readRasterSize,
  rgbaToRgbOnWhite,
} from "@/lib/images-to-pdf";
import { formatBytes, MAX_PDF_BYTES } from "@/lib/qpdf";
import { toolName } from "@/lib/tools";

const sizeOptions: { value: PageSize; label: string }[] = [
  { value: "fit", label: "Fit image" },
  { value: "a4", label: "A4" },
  { value: "letter", label: "Letter" },
];

/**
 * Largest canvas the raw path draws. Safari caps a canvas at about 16 MP and
 * fails silently — a blank page — past it, so bigger images are scaled down
 * to this first, and the reader is told.
 */
const MAX_CANVAS_PIXELS = 16_000_000;

/**
 * What a decoded bitmap may actually come to. The browser rounds the height
 * it infers from a requested width, so a bitmap aimed at the budget can land
 * a row over; 1% is that slack, and still under Safari's 16,777,216.
 */
const CANVAS_PIXEL_CEILING = MAX_CANVAS_PIXELS * 1.01;

/** Quality for a JPEG that had to be decoded (rotated or CMYK) and re-saved. */
const REENCODE_QUALITY = 0.92;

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

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  // "deflate" here is the zlib wrapper, which is exactly what FlateDecode is.
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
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

/**
 * Turn one file into something the PDF writer can embed.
 *
 * A plain upright JPEG goes in untouched. Everything else is decoded by the
 * browser — which applies EXIF orientation, so phone photos come out the
 * right way up — and drawn to a canvas. A decoded JPEG is saved as JPEG again,
 * since deflating a photograph's pixels would multiply its size; anything
 * else is deflated losslessly.
 */
async function prepareImage(
  file: File,
): Promise<{ image: PdfImage; reduced: boolean }> {
  const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const isJpeg = header[0] === 0xff && header[1] === 0xd8;
  const bytes = isJpeg ? new Uint8Array(await file.arrayBuffer()) : null;
  const info = bytes ? readJpegInfo(bytes) : null;
  const unreadable = `${file.name} could not be read as an image. It may be damaged or incomplete; JPG, PNG, WebP, GIF and BMP are supported.`;
  // A JPEG without an end marker is refused. Whether it lost only that
  // marker or half its picture cannot be told without decoding the entropy
  // data, and decoders "recover" a cut-off scan by painting the rest grey —
  // a successful-looking PDF with part of the photo missing. One with no
  // image data at all, which Chromium decodes as a flat grey picture, is
  // refused for the same reason.
  if (isJpeg && !info?.hasScanData) throw new Error(unreadable);
  if (isJpeg && !info?.complete) {
    throw new Error(
      `${file.name} looks cut off — it ends before its image data does, so part of the picture may be missing. Download or export it again and add the new copy.`,
    );
  }

  if (bytes && info && canEmbedJpeg(info)) {
    return {
      image: {
        kind: "jpeg",
        bytes,
        width: info.width,
        height: info.height,
        components: info.components as 1 | 3,
      },
      reduced: false,
    };
  }

  // EXIF orientations 5–8 transpose the decoded dimensions.
  const natural = info
    ? info.orientation >= 5
      ? { width: info.height, height: info.width }
      : info
    : readRasterSize(header);
  if (!natural || natural.width <= 0 || natural.height <= 0) {
    throw new Error(unreadable);
  }
  const pixels = natural.width * natural.height;
  if (pixels > MAX_IMAGE_PIXELS) {
    throw new Error(
      `${file.name} is ${natural.width} × ${natural.height} pixels, more than the ${MAX_IMAGE_PIXELS / 1_000_000} megapixels this tool will decode in a browser tab. Scale it down first.`,
    );
  }

  // Past the canvas limit, have the browser decode straight to a smaller
  // bitmap, giving only the width so the decoded aspect ratio is kept. That
  // width has to be the *oriented* width: PNG and WebP may carry an EXIF
  // rotation their header size does not reflect, and sizing a quarter-turned
  // image by its stored width allocates a bitmap several times the budget
  // before anything can check it. So for those formats a 64-pixel-wide probe
  // decode, which the browser orients the same way, says which way up the
  // image comes out. A JPEG's orientation is already known from its header.
  const reduced = pixels > MAX_CANVAS_PIXELS;
  const shrink = reduced ? Math.sqrt(MAX_CANVAS_PIXELS / pixels) : 1;
  let bitmap: ImageBitmap;
  try {
    let orientedWidth = natural.width;
    if (reduced && !info && natural.width !== natural.height) {
      const probe = await createImageBitmap(file, { resizeWidth: 64 });
      const probeLandscape = probe.width > probe.height;
      probe.close();
      if (probeLandscape !== natural.width > natural.height) {
        orientedWidth = natural.height;
      }
    }
    bitmap = await createImageBitmap(
      file,
      reduced
        ? {
            resizeWidth: Math.max(1, Math.floor(orientedWidth * shrink)),
            resizeQuality: "high",
          }
        : undefined,
    );
  } catch {
    throw new Error(unreadable);
  }

  if (bitmap.width * bitmap.height > CANVAS_PIXEL_CEILING) {
    bitmap.close();
    throw new Error(`${file.name} could not be scaled to fit the canvas.`);
  }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not create a canvas.");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    if (info !== null) {
      // A JPEG that needed decoding: keep it a JPEG.
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", REENCODE_QUALITY),
      );
      if (!blob) throw new Error(`${file.name} could not be encoded.`);
      return {
        image: {
          kind: "jpeg",
          bytes: new Uint8Array(await blob.arrayBuffer()),
          width: canvas.width,
          height: canvas.height,
          components: 3,
        },
        reduced,
      };
    }

    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return {
      image: {
        kind: "flate",
        bytes: await deflate(rgbaToRgbOnWhite(data)),
        width: canvas.width,
        height: canvas.height,
      },
      reduced,
    };
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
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
            <div>
              <ToolLabel>Your PDF</ToolLabel>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/25 px-4 py-3">
                <div className="flex flex-col">
                  <span className="font-mono text-sm text-foreground">
                    {result.name}
                  </span>
                  <ToolMeta>
                    {result.pages} {result.pages === 1 ? "page" : "pages"} ·{" "}
                    {formatBytes(result.size)}
                  </ToolMeta>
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
