"use client";

import { useEffect, useState } from "react";
import { errorMessage } from "@/lib/utils";
import { useAttempt } from "./useAttempt";

/** The result of a live text conversion: its output or what went wrong. */
export interface TextResult {
  output?: string;
  error?: string;
}

/** An `onError` for text conversions, created once at module scope. */
export function textFailure(fallback: string) {
  return (error: unknown): TextResult => ({
    error: errorMessage(error, fallback),
  });
}

interface LiveResultOptions<T> {
  /**
   * Turns a thrown error or rejected promise into a result the page can
   * show. Define it at module scope so it stays stable between renders.
   * Without it, a failure clears the result and is reported to the browser.
   */
  onError?: (error: unknown) => T;
  /** Wait for edits to pause. Zero still runs after the render. */
  delayMs?: number;
  /**
   * Identifies the settings `compute` uses (mode, indent, …). A result is
   * only shown under the key it was computed with, so changing a setting
   * clears it at once instead of showing it under the new labels.
   */
  key?: string;
}

/**
 * Computes a live tool's result after edits pause.
 *
 * Pass a `useCallback` that depends on every input and setting, or `null`
 * when there is nothing to compute (empty or oversized input): the result
 * then clears immediately. While a new computation waits, the previous
 * result for the same `key` stays on screen, so output and status alerts do
 * not flash on every keystroke. Late answers are discarded, and a failure
 * always ends the pending state.
 */
export function useLiveResult<T>(
  compute: (() => T | Promise<T>) | null,
  { onError, delayMs = 300, key = "" }: LiveResultOptions<T> = {},
): { value: T | undefined; pending: boolean } {
  const attempt = useAttempt();
  const [latest, setLatest] = useState<{
    compute: () => T | Promise<T>;
    key: string;
    value: T | undefined;
  } | null>(null);

  useEffect(() => {
    if (!compute) {
      attempt.invalidate();
      setLatest(null);
      return;
    }
    const token = attempt.begin();
    const timer = setTimeout(async () => {
      let value: T | undefined;
      try {
        value = await compute();
      } catch (error) {
        if (onError) value = onError(error);
        else reportError(error);
      }
      if (attempt.isCurrent(token)) setLatest({ compute, key, value });
    }, delayMs);
    return () => {
      clearTimeout(timer);
      attempt.invalidate();
    };
  }, [compute, key, delayMs, onError, attempt]);

  if (!compute || latest?.key !== key) {
    return { value: undefined, pending: Boolean(compute) };
  }
  return { value: latest.value, pending: latest.compute !== compute };
}
