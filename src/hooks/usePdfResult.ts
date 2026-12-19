"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusResult } from "@/hooks/useRunShortcut";

/** A tool's finished file: what the Download link offers. */
export interface PdfResultFile {
  url: string;
  name: string;
  size: number;
}

/** One run of a PDF tool, from `begin()` until it fails or succeeds. */
export interface PdfRun<T extends PdfRunResult> {
  /** False once an edit, Clear, another run or unmount has superseded it. */
  isCurrent: () => boolean;
  /** How to stop the engine if the run is superseded first. */
  setCancel: (cancel: () => void) => void;
  /** Ends the run with an error. Does nothing once superseded. */
  fail: (message: string, detail?: string) => void;
  /**
   * Ends the run with a file: makes its Download URL, publishes the result
   * and moves focus to the Download link. Does nothing once superseded.
   */
  succeed: (blob: Blob, describe: (url: string, size: number) => T) => void;
  /**
   * Ends the run with a result that offers no file (its `url` is null), such
   * as a compression that came out no smaller. Focus is left to the page.
   * Does nothing once superseded.
   */
  finish: (result: T) => void;
}

/** A run's result: a file to download, or none (`url: null`). */
export interface PdfRunResult {
  url: string | null;
}

/**
 * The run state every single-download PDF tool shares: working, error and
 * result, and the lifetime of the result's blob URL.
 *
 * `reset` drops the result and stops a run in flight; call it on every input
 * change. A result's URL is revoked when it is replaced, on reset and on
 * unmount, so no blob holding a document outlives what the page shows.
 */
export function usePdfResult<T extends PdfRunResult>() {
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");
  const [result, setResult] = useState<T | null>(null);
  const [resultRef, requestFocus] = useFocusResult<HTMLAnchorElement>();

  const resultUrlRef = useRef<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  /** Bumped by every reset, run and unmount: older runs stop publishing. */
  const attemptRef = useRef(0);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
      cancelRef.current?.();
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const reset = useCallback(() => {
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

  /** An error from outside a run, such as a preview that failed to load. */
  const showError = useCallback((message: string, detail = "") => {
    setError(message);
    setErrorDetail(detail);
  }, []);

  const begin = useCallback((): PdfRun<T> => {
    reset();
    const attempt = attemptRef.current;
    const isCurrent = () => attempt === attemptRef.current;
    setIsWorking(true);
    return {
      isCurrent,
      setCancel: (cancel) => {
        if (isCurrent()) cancelRef.current = cancel;
      },
      fail: (message, detail = "") => {
        if (!isCurrent()) return;
        cancelRef.current = null;
        setIsWorking(false);
        setError(message);
        setErrorDetail(detail);
      },
      succeed: (blob, describe) => {
        if (!isCurrent()) return;
        cancelRef.current = null;
        setIsWorking(false);
        const url = URL.createObjectURL(blob);
        resultUrlRef.current = url;
        setResult(describe(url, blob.size));
        requestFocus();
      },
      finish: (finished) => {
        if (!isCurrent()) return;
        cancelRef.current = null;
        setIsWorking(false);
        setResult(finished);
      },
    };
  }, [reset, requestFocus]);

  return {
    isWorking,
    error,
    errorDetail,
    result,
    resultRef,
    reset,
    begin,
    showError,
  };
}
