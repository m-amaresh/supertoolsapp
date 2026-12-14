"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCheckedPdf } from "@/hooks/useCheckedPdf";
import { usePdfDocument } from "@/hooks/usePdfDocument";
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  MAX_STAMP_PAGES,
  readStampPages,
  runStamp,
  STAMP_LIMIT_MESSAGE,
  type StampOptions,
  type StampPreparation,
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
  options: StampOptions;
  /** Added to the file name: `report-<suffix>.pdf`. */
  suffix: string;
  summary: (pageCount: number) => string;
}

/**
 * The shared run of the stamping tools (page numbers, watermark): check the
 * chosen file with qpdf (and count its pages with pdf.js), then read its page
 * tree as JSON, build each page's stamp and apply it in the transform worker.
 *
 * Every input change, Clear and unmount invalidates a run in flight, and the
 * result's blob URL is revoked when it is replaced or the page goes. A
 * successful run moves focus to the result's Download link.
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

  const [resultRef, requestFocus] = useFocusResult<HTMLAnchorElement>();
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
      const fail = (message: string, detail = "") => {
        setIsWorking(false);
        setError(message);
        setErrorDetail(detail);
      };
      if (document.numPages > MAX_STAMP_PAGES) return fail(STAMP_LIMIT_MESSAGE);
      try {
        const bytes = new Uint8Array(await source.arrayBuffer());
        if (isCancelled()) return;
        const invalid = validateRequest(bytes);
        if (invalid) return fail(invalid.message);

        // The worker takes the bytes it is given, so each run gets a copy.
        const read = readStampPages(bytes.slice(), wording);
        cancelRef.current = read.cancel;
        const pages = await read.promise;
        if (isCancelled()) return;
        if (!pages.ok) return fail(pages.message, pages.detail);

        const layout = new Worker(
          new URL("../lib/pdf-stamp.worker.ts", import.meta.url),
        );
        const prepared = await new Promise<StampPreparation>(
          (resolve, reject) => {
            // Cancelling ends the worker and settles this promise, so the
            // run returns at the isCancelled check below instead of waiting
            // for an answer that will never come.
            cancelRef.current = () => {
              layout.terminate();
              resolve({ ok: false, message: "" });
            };
            layout.onmessage = (event: MessageEvent<StampPreparation>) =>
              resolve(event.data);
            layout.onerror = () =>
              reject(new Error("Could not prepare the PDF for stamping."));
            layout.postMessage({ bytes: pages.bytes, options: plan.options }, [
              pages.bytes.buffer,
            ]);
          },
        ).finally(() => layout.terminate());
        if (isCancelled()) return;
        if (!prepared.ok) return fail(prepared.message);
        if (prepared.count !== document.numPages)
          return fail("The page count does not match the preview.");
        const job = runStamp(bytes, prepared.update, wording);
        cancelRef.current = job.cancel;
        const response = await job.promise;
        if (isCancelled()) return;
        cancelRef.current = null;
        if (!response.ok) return fail(response.message, response.detail);
        setIsWorking(false);
        const blob = new Blob([response.bytes.buffer as ArrayBuffer], {
          type: "application/pdf",
        });
        const url = URL.createObjectURL(blob);
        resultUrlRef.current = url;
        setResult({
          url,
          name: stampedFileName(source.name, plan.suffix),
          size: blob.size,
          summary: plan.summary(prepared.count),
          warnings: response.warnings,
        });
        requestFocus();
      } catch (e) {
        if (isCancelled()) return;
        setIsWorking(false);
        setError(e instanceof Error ? e.message : "Could not read that file.");
      }
    },
    [documentRef, isWorking, previewFile, requestFocus, resetOutput, wording],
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
    /** Attach to the result's Download link; it takes focus on success. */
    resultRef,
    error: shownError,
    errorDetail: shownDetail,
    selectFile,
    resetOutput,
    run,
  };
}
