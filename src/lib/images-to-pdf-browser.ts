import {
  CANVAS_PIXEL_CEILING,
  imageResizeWidth,
  type PdfImage,
  planImage,
  rgbaToRgbOnWhite,
  unreadableImage,
} from "./images-to-pdf";

/** Quality for a JPEG that had to be decoded (rotated or CMYK) and re-saved. */
const REENCODE_QUALITY = 0.92;

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  // "deflate" here is the zlib wrapper, which is exactly what FlateDecode is.
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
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
export async function prepareImage(
  file: File,
): Promise<{ image: PdfImage; reduced: boolean }> {
  const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const isJpeg = header[0] === 0xff && header[1] === 0xd8;
  const plan = planImage(
    file.name,
    isJpeg ? new Uint8Array(await file.arrayBuffer()) : header,
  );
  if (plan.kind === "embed") return { image: plan.image, reduced: false };
  const { reduced } = plan;
  let bitmap: ImageBitmap;
  try {
    let landscape: boolean | undefined;
    if (plan.probe) {
      const probe = await createImageBitmap(file, { resizeWidth: 64 });
      landscape = probe.width > probe.height;
      probe.close();
    }
    bitmap = await createImageBitmap(
      file,
      reduced
        ? {
            resizeWidth: imageResizeWidth(plan, landscape),
            resizeQuality: "high",
          }
        : undefined,
    );
  } catch {
    throw new Error(unreadableImage(file.name));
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
    if (plan.kind === "jpeg") {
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
