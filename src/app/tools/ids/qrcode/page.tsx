"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faQrcode } from "@fortawesome/free-solid-svg-icons/faQrcode";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { ToolbarGroup, ToolbarSelect } from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import { ToolEmptyState, ToolFieldHeader } from "@/components/tool/ToolFields";
import { ToolPresets } from "@/components/tool/ToolPresets";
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
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useAttempt } from "@/hooks/useAttempt";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useLiveResult } from "@/hooks/useLiveResult";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import {
  generateQrPngDataUrl,
  generateQrPreview,
  type QrErrorCorrection,
  type QrPreview,
  qrErrorCorrectionOptions,
  qrPresets,
} from "@/lib/qrcode";
import { toolName } from "@/lib/tools";
import { errorMessage } from "@/lib/utils";

interface QrResult {
  preview?: QrPreview;
  error?: string;
}

const qrFailure = (error: unknown): QrResult => ({
  error: errorMessage(error, "Failed to generate QR code"),
});

export default function QrCodeGenerator() {
  const [input, setInput] = useState("");
  const [errorCorrection, setErrorCorrection] =
    useState<QrErrorCorrection>("M");
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const pngAttempt = useAttempt();
  const compute = useCallback(
    async (): Promise<QrResult> => ({
      preview: await generateQrPreview(input, { errorCorrection }),
    }),
    [input, errorCorrection],
  );
  const { preview, error } =
    useLiveResult(input ? compute : null, {
      onError: qrFailure,
      delayMs: 0,
      key: errorCorrection,
    }).value ?? {};
  const [image, setImage] = useState<{
    preview: QrPreview;
    url: string;
  } | null>(null);
  useEffect(() => {
    pngAttempt.invalidate();
    setIsExportingPng(false);
    setExportError(null);
    if (!preview) {
      setImage(null);
      return;
    }
    const url = URL.createObjectURL(
      new Blob([preview.svg], { type: "image/svg+xml" }),
    );
    setImage({ preview, url });
    return () => URL.revokeObjectURL(url);
  }, [preview, pngAttempt]);
  const announcement = useAnnouncement(
    preview
      ? `QR code generated, ${preview.size} by ${preview.size} modules.`
      : "",
    500,
    preview,
  );
  const {
    paste: handlePaste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(input, setInput);

  // Back can show this page as it was left. The text may be a Wi-Fi password,
  // so it, its code and a PNG still being drawn go first.
  useWipeOnPageHide(() => {
    cancelPaste();
    pngAttempt.invalidate();
    setIsExportingPng(false);
    setExportError(null);
    setInput("");
  });

  const downloadPng = useCallback(async () => {
    if (!input) return;
    const token = pngAttempt.begin();
    setExportError(null);
    setIsExportingPng(true);
    try {
      const png = await generateQrPngDataUrl(input, {
        errorCorrection,
        scale: 12,
      });
      if (pngAttempt.isCurrent(token)) triggerDownload(png, "qrcode.png");
    } catch (e) {
      if (pngAttempt.isCurrent(token))
        setExportError(
          e instanceof Error ? e.message : "Failed to render PNG download",
        );
    } finally {
      if (pngAttempt.isCurrent(token)) setIsExportingPng(false);
    }
  }, [input, errorCorrection, pngAttempt]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/ids/qrcode")}
        description="Encode URLs, Wi-Fi credentials, vCards, or any text into a scannable QR code"
      />

      <ToolCard>
        <ToolOptionsBar>
          <ToolbarGroup
            label="Error Correction"
            htmlFor="qrcode-error-correction-level"
          >
            <ToolbarSelect
              id="qrcode-error-correction-level"
              value={errorCorrection}
              onChange={(v) => setErrorCorrection(v as QrErrorCorrection)}
              options={qrErrorCorrectionOptions}
              className="min-w-[220px]"
            />
          </ToolbarGroup>
        </ToolOptionsBar>

        <ToolStatusStack>
          {pasteError && (
            <AlertBox variant="error">
              <span>
                Clipboard access denied — use Ctrl+V / Cmd+V to paste directly.
              </span>
            </AlertBox>
          )}
          {(error || exportError) && (
            <AlertBox variant="error">
              <span>{error ?? exportError}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader label="Text or URL" htmlFor="qr-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="qr-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="https://example.com or any text..."
              rows={5}
              className="font-mono"
              spellCheck={false}
            />
          </section>

          <ToolPresets label="Presets" count={qrPresets.length}>
            {qrPresets.map((preset) => (
              <Button
                key={preset.name}
                type="button"
                variant="preset"
                size="sm"
                onClick={() => setInput(preset.template)}
                title={preset.description}
              >
                {preset.name}
              </Button>
            ))}
          </ToolPresets>
        </ToolBody>

        {preview && image?.preview === preview ? (
          <div className="border-t border-border">
            <ToolFieldHeader label="QR code" className="mb-0 px-4 py-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => triggerDownload(image.url, "qrcode.svg")}
              >
                <FontAwesomeIcon icon={faDownload} aria-hidden="true" />
                SVG
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={downloadPng}
                disabled={isExportingPng}
              >
                <FontAwesomeIcon icon={faDownload} aria-hidden="true" />
                {isExportingPng ? "Rendering…" : "PNG"}
              </Button>
            </ToolFieldHeader>
            <div className="flex flex-col items-center justify-center gap-3 bg-muted/40 p-6">
              <div className="w-full max-w-72 rounded-lg border border-border bg-surface p-4 shadow-sm">
                <Image
                  unoptimized
                  src={image.url}
                  width={256}
                  height={256}
                  alt="Generated QR code"
                  className="h-auto w-full"
                />
              </div>
              <ToolMeta>
                {preview.size}×{preview.size} modules · level{" "}
                {preview.errorCorrection} · {preview.byteLength} bytes
              </ToolMeta>
            </div>
          </div>
        ) : (
          !error && (
            <ToolEmptyState icon={faQrcode} className="mx-4 mb-4">
              The QR code appears here as you type
            </ToolEmptyState>
          )
        )}
        <ToolLiveRegion message={preview ? announcement : ""} />
      </ToolCard>

      <ToolFootnote>
        Generation runs locally. The limit is 2,953 UTF-8 bytes at level L.
        Higher error correction levels hold less data and tolerate more damage.
      </ToolFootnote>
    </ToolPage>
  );
}

function triggerDownload(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
