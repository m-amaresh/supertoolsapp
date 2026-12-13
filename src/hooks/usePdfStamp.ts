"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCheckedPdf } from "@/hooks/useCheckedPdf";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import {
  buildStampPdf,
  type DisplayedSize,
  readDisplayedSizes,
  runStamp,
  stampedFileName,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-stamp";
import type { TransformWording } from "@/lib/qpdf-transform";

export interface StampedResult {
  url: string;
  name: string;
  size: number;
  summary: string;
  warnings: string[];
}

/** What a tool asks to be stamped, once the page sizes are known. */
export interface StampPlan {
  /** One content stream per page; "" leaves that page untouched. */
  contents: (sizes: DisplayedSize[]) => string[];
  opacity?: number;
  /** Added to the file name: `report-<suffix>.pdf`. */
  suffix: string;
  summary: (pageCount: number) => string;
}

/**
 * The shared run of the stamping tools (page numbers, watermark): check the
 * chosen file with qpdf, open it with pdf.js for its page sizes, build the
 * stamp PDF and overlay it in the transform worker.
 *
 * Every input change, Clear and unmount invalidates a run in flight, and the
 * result's blob URL is revoked when it is replaced or the page goes.
 */
export function usePdfStamp(wording: TransformWording) {
  const checked = useCheckedPdf(wording);
  const { previewFile, select } = checked;
  const [loadError, setLoadError] = useState<string | null>(null);
  const { status, pageCount, documentRef } = usePdfDocument(previewFile, {
    onFailed: (message) => setLoadError(message),
  });
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");
  const [result, setResult] = useState<StampedResult | null>(null);

  const resultUrlRef = useRef<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const attemptRef = useRef(0);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      cancelRef.current?.();
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  /** Drop the result and any run in flight; call on every input change. */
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

  const selectFile = useCallback(
    (next: File | null) => {
      resetOutput();
      setLoadError(null);
      select(next);
    },
    [resetOutput, select],
  );

  const run = useCallback(
    async (plan: StampPlan) => {
      const document = documentRef.current;
      const source = previewFile;
      if (!document || !source || isWorking) return;
      resetOutput();
      const invalidMetadata = validateRequestMetadata(source.size);
      if (invalidMetadata) {
        setError(invalidMetadata.message);
        return;
      }
      const attempt = attemptRef.current;
      const isCancelled = () => attempt !== attemptRef.current;
      setIsWorking(true);
      try {
        const sizes = await readDisplayedSizes(document, isCancelled);
        const contents = plan.contents(sizes);
        const stamp = buildStampPdf(
          sizes.map((size, index) => ({
            size,
            content: contents[index] ?? "",
          })),
          plan.opacity,
        );
        const bytes = new Uint8Array(await source.arrayBuffer());
        if (isCancelled()) return;
        const invalid = validateRequest(bytes);
        if (invalid) {
          setError(invalid.message);
          setIsWorking(false);
          return;
        }
        const job = runStamp(bytes, stamp, wording);
        cancelRef.current = job.cancel;
        const response = await job.promise;
        if (isCancelled()) return;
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
          name: stampedFileName(source.name, plan.suffix),
          size: blob.size,
          summary: plan.summary(sizes.length),
          warnings: response.warnings,
        });
      } catch (e) {
        if (isCancelled()) return;
        setIsWorking(false);
        setError(e instanceof Error ? e.message : "Could not read that file.");
      }
    },
    [documentRef, isWorking, previewFile, resetOutput, wording],
  );

  const shownError = error ?? loadError ?? checked.error;
  const shownDetail = error
    ? errorDetail
    : loadError
      ? ""
      : checked.errorDetail;

  return {
    file: checked.file,
    checking: checked.checking,
    ready: status === "ready" && previewFile !== null,
    pageCount,
    isWorking,
    result,
    error: shownError,
    errorDetail: shownDetail,
    selectFile,
    resetOutput,
    run,
  };
}
