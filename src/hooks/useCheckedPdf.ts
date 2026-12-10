"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { checkPdfFile, type TransformWording } from "@/lib/qpdf-transform";

/**
 * The chosen PDF, and the same file once qpdf has cleared it for display.
 *
 * Tools that preview, render or read a PDF with pdf.js must not let pdf.js
 * see a protected file first: it opens owner-password-only documents and can
 * report unreadable permissions as none. So selection goes through
 * `checkPdfFile` — size, header, `--show-encryption` — and only a file that
 * passes appears as `previewFile`. `error` carries the refusal.
 */
export function useCheckedPdf(wording: TransformWording) {
  const [file, setFile] = useState<File | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");

  const cancelRef = useRef<(() => void) | null>(null);
  const tokenRef = useRef(0);
  const wordingRef = useRef(wording);
  wordingRef.current = wording;

  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      cancelRef.current?.();
    };
  }, []);

  const select = useCallback((next: File | null) => {
    tokenRef.current += 1;
    const token = tokenRef.current;
    cancelRef.current?.();
    cancelRef.current = null;
    setFile(next);
    setPreviewFile(null);
    setError(null);
    setErrorDetail("");
    setChecking(next !== null);
    if (!next) return;

    const run = checkPdfFile(next, wordingRef.current);
    cancelRef.current = run.cancel;
    run.promise
      .then((failure) => {
        if (token !== tokenRef.current) return;
        cancelRef.current = null;
        setChecking(false);
        if (failure) {
          setError(failure.message);
          setErrorDetail(failure.detail);
          return;
        }
        setPreviewFile(next);
      })
      .catch((reason: unknown) => {
        if (token !== tokenRef.current) return;
        setChecking(false);
        setError(
          reason instanceof Error
            ? reason.message
            : "Could not read that file.",
        );
      });
  }, []);

  return { file, previewFile, checking, error, errorDetail, select };
}
