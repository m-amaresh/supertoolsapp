"use client";

import { faCode } from "@fortawesome/free-solid-svg-icons/faCode";
import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { useCallback, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import {
  ToolAction,
  ToolEmptyState,
  ToolFieldHeader,
  UploadAction,
} from "@/components/tool/ToolFields";
import {
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolPane,
  ToolSplitBody,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useAttempt } from "@/hooks/useAttempt";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import {
  type Base64TextEncoding,
  type Base64Variant,
  decodeBase64,
  encodeBase64,
  fileToBase64,
  isValidBase64,
} from "@/lib/base64";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import { toolName } from "@/lib/tools";

type Mode = "encode" | "decode";

const variantOptions = [
  { value: "standard", label: "Standard" },
  { value: "url", label: "URL-safe" },
] as const;

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

export default function Base64Tool() {
  const [
    { input, output, error },
    { setInput, setOutput, setError, handleClear },
  ] = useToolState();
  // Edits, Paste, mode changes and Clear abandon a file still being read.
  const source = useAttempt();

  const [mode, setMode] = useState<Mode>("encode");

  const announcement = useAnnouncement(
    output
      ? `${mode === "encode" ? "Encoded" : "Decoded"}. ${output.length} characters.`
      : "",
    500,
    output,
  );
  const [textEncoding, setTextEncoding] = useState<Base64TextEncoding>("utf8");
  const [variant, setVariant] = useState<Base64Variant>("standard");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processInput = useCallback(
    (
      text: string,
      currentMode: Mode,
      currentEncoding: Base64TextEncoding,
      currentVariant: Base64Variant,
    ) => {
      source.invalidate();
      setInput(text);
      setError(null);
      setOutput("");

      if (!text.trim()) return;

      if (text.length > MAX_INPUT_SIZE) {
        setError(
          "Input exceeds 1MB — processing disabled to prevent UI freezing.",
        );
        return;
      }

      try {
        if (currentMode === "encode") {
          setOutput(
            encodeBase64(text, {
              inputEncoding: currentEncoding,
              variant: currentVariant,
            }),
          );
        } else {
          const compact = text.replace(/\s/g, "");
          if (!isValidBase64(compact, currentVariant)) {
            setError("Invalid Base64 string");
            return;
          }
          setOutput(
            decodeBase64(compact, {
              outputEncoding: currentEncoding,
              variant: currentVariant,
            }),
          );
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Processing failed");
      }
    },
    [source, setError, setInput, setOutput],
  );

  const handleInputChange = useCallback(
    (text: string) => {
      processInput(text, mode, textEncoding, variant);
    },
    [mode, processInput, textEncoding, variant],
  );

  const handleModeChange = useCallback(
    (newMode: Mode) => {
      setMode(newMode);
      setOutput("");
      setError(null);
      if (input.trim()) {
        processInput(input, newMode, textEncoding, variant);
      }
    },
    [input, processInput, textEncoding, variant, setError, setOutput],
  );

  const handleSwap = useCallback(() => {
    if (!output) return;

    const newMode = mode === "encode" ? "decode" : "encode";
    setMode(newMode);
    setInput(output);
    processInput(output, newMode, textEncoding, variant);
  }, [mode, output, processInput, textEncoding, variant, setInput]);

  const applyPaste = useCallback(
    (text: string) => {
      processInput(text, mode, textEncoding, variant);
    },
    [mode, processInput, textEncoding, variant],
  );
  const {
    paste: handlePaste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(input, applyPaste);

  const clearAll = useCallback(() => {
    source.invalidate();
    cancelPaste();
    handleClear();
  }, [cancelPaste, handleClear, source]);

  const handleFileSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (file.size > MAX_UPLOAD_BYTES) {
        setError(
          `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Limit is ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB to keep the browser responsive.`,
        );
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
        return;
      }

      const attempt = source.begin();
      cancelPaste();
      try {
        const base64 = await fileToBase64(file);
        if (!source.isCurrent(attempt)) return;
        setMode("encode");
        setInput("");
        setOutput(base64);
        setError(null);
      } catch (err) {
        if (!source.isCurrent(attempt)) return;
        setError(err instanceof Error ? err.message : "Failed to read file");
      }

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    },
    [cancelPaste, source, setError, setInput, setOutput],
  );

  const handleEncodingChange = useCallback(
    (value: string) => {
      const nextEncoding = value as Base64TextEncoding;
      setTextEncoding(nextEncoding);
      if (input.trim()) {
        processInput(input, mode, nextEncoding, variant);
      }
    },
    [input, mode, processInput, variant],
  );

  const handleVariantChange = useCallback(
    (value: string) => {
      const nextVariant = value as Base64Variant;
      setVariant(nextVariant);
      if (input.trim()) {
        processInput(input, mode, textEncoding, nextVariant);
      }
    },
    [input, mode, processInput, textEncoding],
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/base64")}
        description="Convert text to Base64 and back"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Operation">
              <SegmentedControl
                value={mode}
                onChange={handleModeChange}
                ariaLabel="Base64 mode"
                options={[
                  { value: "encode", label: "Encode" },
                  { value: "decode", label: "Decode" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup
            label={mode === "encode" ? "Input Encoding" : "Output Encoding"}
            htmlFor="base64-text-encoding"
          >
            <ToolbarSelect
              id="base64-text-encoding"
              value={textEncoding}
              onChange={handleEncodingChange}
              options={TEXT_ENCODING_OPTIONS}
              ariaLabel={
                mode === "encode"
                  ? "Input text encoding"
                  : "Decoded output encoding"
              }
            />
          </ToolbarGroup>

          <ToolbarGroup
            label="Base64 Variant"
            htmlFor="base64-alphabet-variant"
          >
            <ToolbarSelect
              id="base64-alphabet-variant"
              value={variant}
              onChange={handleVariantChange}
              options={[...variantOptions]}
            />
          </ToolbarGroup>
        </ToolOptionsBar>

        <ToolStatusStack>
          {pasteError && (
            <AlertBox variant="error">
              <span>
                Clipboard access denied — use Ctrl+V / Cmd+V to paste directly.
              </span>
            </AlertBox>
          )}
          {(input.length > MAX_INPUT_SIZE ||
            output.length > MAX_INPUT_SIZE) && (
            <AlertBox variant="warn">
              <span>
                Large data detected — copying or further processing may be slow.
              </span>
            </AlertBox>
          )}

          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader
              label={mode === "encode" ? "Text to Encode" : "Base64 to Decode"}
              htmlFor="base64-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input || output ? clearAll : undefined}
              >
                <UploadAction
                  onChange={handleFileSelect}
                  inputRef={fileInputRef}
                />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="base64-input"
              value={input}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={
                mode === "encode"
                  ? "Enter text to encode..."
                  : "Enter Base64 string to decode..."
              }
              rows={8}
              aria-label={
                mode === "encode" ? "Text to encode" : "Base64 to decode"
              }
              spellCheck={false}
              className="font-mono min-h-40 md:min-h-56"
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader
              label={mode === "encode" ? "Base64 Output" : "Decoded Text"}
              htmlFor="base64-output"
            >
              {output && (
                <>
                  <ToolAction icon={faRightLeft} onClick={handleSwap}>
                    Swap
                  </ToolAction>
                  <CopyButton text={output} />
                </>
              )}
            </ToolFieldHeader>
            <div className="relative">
              <Textarea
                id="base64-output"
                readOnly
                tabIndex={output ? undefined : -1}
                value={output}
                rows={8}
                aria-label={
                  mode === "encode" ? "Base64 output" : "Decoded text"
                }
                className="field-sizing-content font-mono min-h-40 md:min-h-56 max-h-[32rem]"
              />
              {!output && (
                <ToolEmptyState icon={faCode} overlay>
                  {mode === "encode" ? "Encoded" : "Decoded"} output appears
                  here as you type
                </ToolEmptyState>
              )}
            </div>
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Supports UTF-8, Latin-1, and Hex text encoding with standard or URL-safe
        Base64 variant. All processing happens locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
