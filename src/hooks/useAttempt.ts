"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

/**
 * An attempt counter for asynchronous work whose answer must not outlive the
 * inputs it was started from, such as reading a chosen file. `begin` starts
 * an attempt and returns its token; `invalidate` abandons whatever is in
 * flight, and is called on every edit, paste, Clear and mode change that
 * replaces the input; `isCurrent(token)` says whether an attempt may still
 * publish. Unmounting invalidates too.
 */
export function useAttempt() {
  const ref = useRef(0);

  useEffect(() => {
    return () => {
      ref.current += 1;
    };
  }, []);

  const begin = useCallback(() => ++ref.current, []);
  const invalidate = useCallback(() => {
    ref.current += 1;
  }, []);
  const isCurrent = useCallback((token: number) => token === ref.current, []);

  return useMemo(
    () => ({ begin, invalidate, isCurrent }),
    [begin, invalidate, isCurrent],
  );
}
