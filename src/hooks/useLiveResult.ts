"use client";

import { useEffect, useState } from "react";
import { useAttempt } from "./useAttempt";

/**
 * Pass a useCallback that depends on every input and setting and returns a
 * result (including any validation error). Changing the callback immediately
 * hides the old result, even before the next debounce timer starts.
 */
export function useLiveResult<T>(compute: () => T | Promise<T>, delayMs = 300) {
  const attempt = useAttempt();
  const [completed, setCompleted] = useState<{
    compute: typeof compute;
    result: T;
  } | null>(null);

  useEffect(() => {
    const token = attempt.begin();
    setCompleted(null);
    const timer = setTimeout(async () => {
      const result = await compute();
      if (attempt.isCurrent(token)) setCompleted({ compute, result });
    }, delayMs);
    return () => {
      clearTimeout(timer);
      attempt.invalidate();
    };
  }, [compute, delayMs, attempt]);

  return completed?.compute === compute ? completed.result : undefined;
}
