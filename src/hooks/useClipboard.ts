"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { trackTool } from "@/lib/tool-events";

// Wraps clipboard writes with a transient "copied" state that resets after a
// timeout, so callers get feedback without managing timers. Reading goes
// through useGuardedPaste below.
export function useClipboard(timeout = 2000) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        trackTool("tool_copy", location.pathname);
        setCopied(true);
        if (timerRef.current) {
          clearTimeout(timerRef.current);
        }
        timerRef.current = setTimeout(() => setCopied(false), timeout);
        return true;
      } catch {
        return false;
      }
    },
    [timeout],
  );

  return { copied, copy };
}

/**
 * Paste into one field, dropping the clipboard's answer if it arrives too
 * late to be wanted. Reading the clipboard is asynchronous (and can wait on
 * a permission prompt); if the field changes meanwhile (even back to what it
 * held, as typing then Clear does), another paste starts, `cancel` is called
 * or the tool unmounts, the text is discarded rather than written over what
 * the user did since, such as restoring a secret they just cleared. A late
 * refusal is dropped the same way, so it cannot flag an error after Clear.
 *
 * `value` is the field's current text; `apply` takes the pasted text through
 * the same update as typing. The latest `apply` is used, so a mode or setting
 * changed while the clipboard was being read still applies. Call `cancel`
 * when the field's source changes without its text changing, such as a file
 * being chosen.
 */
export function useGuardedPaste(
  value: string,
  apply: (text: string) => void,
  onStart?: () => void,
) {
  const [pasteError, setPasteError] = useState(false);
  const valueRef = useRef(value);
  const applyRef = useRef(apply);
  const startRef = useRef(onStart);
  // Bumped by every change to the field, every paste, cancel and unmount.
  const revisionRef = useRef(0);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    valueRef.current = value;
    revisionRef.current += 1;
  }, [value]);

  useEffect(() => {
    applyRef.current = apply;
    startRef.current = onStart;
  }, [apply, onStart]);

  useEffect(() => {
    return () => {
      revisionRef.current += 1;
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    };
  }, []);

  const cancel = useCallback(() => {
    revisionRef.current += 1;
  }, []);

  const paste = useCallback(async () => {
    // The user's choice supersedes a pending file read immediately, even
    // if clipboard permission takes longer than the read.
    startRef.current?.();
    const revision = ++revisionRef.current;
    const before = valueRef.current;
    const current = () =>
      revision === revisionRef.current && valueRef.current === before;
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      if (!current()) return;
      setPasteError(true);
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      errorTimerRef.current = setTimeout(() => setPasteError(false), 4000);
      return;
    }
    if (!current()) return;
    setPasteError(false);
    applyRef.current(text);
  }, []);

  return { paste, pasteError, cancel };
}
