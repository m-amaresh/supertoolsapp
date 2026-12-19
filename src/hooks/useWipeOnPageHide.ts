"use client";

import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

/**
 * Runs `onLeave` when the page is hidden for navigation, synchronously, so
 * the page that may be kept in the back/forward cache (where unmount never
 * runs) is frozen without the secrets `onLeave` wipes and drops: Back then
 * shows an empty tool.
 *
 * The latest `onLeave` is the one called, so it can read the component's
 * current state directly, without mirroring it into refs. State updates in
 * it are flushed before the page is frozen.
 */
export function useWipeOnPageHide(onLeave: () => void) {
  const latest = useRef(onLeave);
  useEffect(() => {
    latest.current = onLeave;
  });
  useEffect(() => {
    const onPageHide = () => flushSync(() => latest.current());
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, []);
}
