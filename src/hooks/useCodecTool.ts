"use client";

import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import { errorMessage } from "@/lib/utils";
import { useAttempt } from "./useAttempt";
import { useGuardedPaste } from "./useClipboard";
import type { TextResult } from "./useLiveResult";

export type CodecMode = "encode" | "decode";

interface CodecToolOptions {
  /**
   * Converts the text in the current direction, throwing on invalid input.
   * Memoize it with every setting it reads: a new function recomputes.
   */
  convert: (text: string, mode: CodecMode) => string;
  /**
   * Encodes a chosen file. Memoize it with the settings it reads: a file
   * result is shown only while that function is current.
   */
  encodeFile?: (file: File) => Promise<string>;
  /** Files larger than this are refused before reading. */
  maxUploadBytes?: number;
}

interface FileResult extends TextResult {
  encodeFile: (file: File) => Promise<string>;
}

const megabytes = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

/**
 * State for a paired encoder/decoder (Base64, Base32, Hex, URL): the input,
 * the direction, a text result derived as you type, and an optional file
 * result. Edits, Paste, a direction change, a file setting change, Swap and
 * Clear abandon a file still being read; a rejected oversized file leaves an accepted read alone.
 */
export function useCodecTool({
  convert,
  encodeFile,
  maxUploadBytes = Number.POSITIVE_INFINITY,
}: CodecToolOptions) {
  const [input, setInputState] = useState("");
  const [mode, setModeState] = useState<CodecMode>("encode");
  const [file, setFile] = useState<FileResult | null>(null);
  const source = useAttempt();

  const text = useMemo((): TextResult => {
    if (!input) return {};
    if (input.length > MAX_INPUT_SIZE)
      return {
        error:
          "Input exceeds 1,000,000 characters — processing disabled to prevent UI freezing.",
      };
    try {
      return { output: convert(input, mode) };
    } catch (error) {
      return { error: errorMessage(error, "Failed to process") };
    }
  }, [input, mode, convert]);

  // A setting that changes how files are encoded abandons a file still
  // being read: its answer would otherwise clear the text and switch to
  // Encode, then be hidden as the old setting's. A layout effect runs in the
  // same commit as the change, before a read can resolve.
  useLayoutEffect(() => {
    if (encodeFile) source.invalidate();
  }, [encodeFile, source]);

  // A setting that changes how files are encoded retires the file result.
  const currentFile = file?.encodeFile === encodeFile ? file : null;
  const output = currentFile?.output ?? text.output ?? "";
  const error = currentFile?.error ?? text.error ?? null;

  const replaceInput = useCallback(
    (next: string) => {
      source.invalidate();
      setFile(null);
      setInputState(next);
    },
    [source],
  );

  const {
    paste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(input, replaceInput, source.invalidate);

  const setMode = useCallback(
    (next: CodecMode) => {
      source.invalidate();
      setFile(null);
      setModeState(next);
    },
    [source],
  );

  const swap = useCallback(() => {
    if (!output) return;
    replaceInput(output);
    setModeState((current) => (current === "encode" ? "decode" : "encode"));
  }, [output, replaceInput]);

  const clear = useCallback(() => {
    cancelPaste();
    replaceInput("");
  }, [cancelPaste, replaceInput]);

  const uploadFile = useCallback(
    async (chosen: File) => {
      if (!encodeFile) return;
      cancelPaste();
      if (chosen.size > maxUploadBytes) {
        setFile({
          encodeFile,
          error: `File is too large (${megabytes(chosen.size)} MB). Limit is ${megabytes(maxUploadBytes)} MB.`,
        });
        return;
      }
      const attempt = source.begin();
      try {
        const encoded = await encodeFile(chosen);
        if (!source.isCurrent(attempt)) return;
        setModeState("encode");
        setInputState("");
        setFile({ encodeFile, output: encoded });
      } catch (failure) {
        if (!source.isCurrent(attempt)) return;
        setFile({
          encodeFile,
          error: errorMessage(failure, "Failed to read file"),
        });
      }
    },
    [cancelPaste, encodeFile, maxUploadBytes, source],
  );

  return {
    input,
    setInput: replaceInput,
    mode,
    setMode,
    output,
    error,
    paste,
    pasteError,
    swap,
    clear,
    uploadFile,
  };
}
