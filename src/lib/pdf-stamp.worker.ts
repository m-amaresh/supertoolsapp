import { prepareStamp, type StampOptions } from "./pdf-stamp";

// A separate bundled worker keeps parsing and layout cancellable. Only the
// classic transform worker loads WASM or writes the output PDF.
self.onmessage = ({
  data,
}: MessageEvent<{ bytes: Uint8Array; options: StampOptions }>) => {
  try {
    const result = prepareStamp(data.bytes, data.options);
    self.postMessage(result, {
      transfer: result.ok ? [result.update.buffer] : [],
    });
  } catch (error) {
    self.postMessage({
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not prepare the PDF for stamping.",
    });
  }
};
