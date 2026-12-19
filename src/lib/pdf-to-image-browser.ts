import type { PdfDocumentProxy } from "@/hooks/usePdfDocument";
import {
  IMAGE_FORMATS,
  type ImageFormat,
  JPEG_QUALITY,
  pageCanvasSize,
  renderScale,
  withResolution,
} from "./pdf-to-image";

/**
 * Draw one page onto a fresh canvas and encode it.
 *
 * The canvas is filled white first: a PDF page with no background paints
 * nothing there, which a PNG keeps as transparency and a JPEG turns black.
 */
export async function renderPage(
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
  const { width, height } = pageCanvasSize(viewport);
  canvas.width = width;
  canvas.height = height;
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
  const encoded = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, format === "jpeg" ? JPEG_QUALITY : undefined),
  );
  // Release the backing store now rather than whenever GC gets to it; at
  // 300 DPI each one is tens of megabytes.
  canvas.width = 0;
  canvas.height = 0;
  if (!encoded) throw new Error(`Page ${pageNumber} could not be encoded.`);

  // Record the resolution actually drawn — lower than asked for when the
  // canvas cap applied — so print software sizes the image correctly.
  const bytes = withResolution(
    new Uint8Array(await encoded.arrayBuffer()),
    format,
    scale * 72,
  );
  const blob = new Blob([bytes as BlobPart], { type: mime });
  return { blob, width, height, reduced };
}
