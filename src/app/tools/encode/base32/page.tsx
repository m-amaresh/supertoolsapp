"use client";

import { faCube } from "@fortawesome/free-solid-svg-icons/faCube";
import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { useCallback, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarCheckbox,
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
import { decodeBase32, encodeBase32, fileToBase32 } from "@/lib/base32";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import type { TextEncodingMode } from "@/lib/hex";
import { toolName } from "@/lib/tools";

type Mode = "encode" | "decode";

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

export default function Base32Tool() {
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
  const [encoding, setEncoding] = useState<TextEncodingMode>("utf8");
  const [padding, setPadding] = useState(true);
  const [lowercase, setLowercase] = useState(false);

  const process = useCallback(
    (
      text: string,
      nextMode: Mode,
      nextEncoding: TextEncodingMode,
      nextPadding?: boolean,
      nextLowercase?: boolean,
    ) => {
      source.invalidate();
      const usePadding = nextPadding ?? padding;
      const useLowercase = nextLowercase ?? lowercase;

      setInput(text);
      setOutput("");
      setError(null);

      if (!text.trim()) return;

      if (text.length > MAX_INPUT_SIZE) {
        setError(
          "Input exceeds 1MB — processing disabled to prevent UI freezing.",
        );
        return;
      }

      try {
        if (nextMode === "encode") {
          setOutput(
            encodeBase32(text, {
              inputEncoding: nextEncoding,
              padding: usePadding,
              lowercase: useLowercase,
            }),
          );
        } else {
          setOutput(decodeBase32(text, { outputEncoding: nextEncoding }));
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to process");
      }
    },
    [source, lowercase, padding, setError, setInput, setOutput],
  );

  const applyPaste = useCallback(
    (text: string) => {
      process(text, mode, encoding);
    },
    [encoding, mode, process],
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

  const handleSwap = useCallback(() => {
    if (!output) return;
    const nextMode: Mode = mode === "encode" ? "decode" : "encode";
    setMode(nextMode);
    process(output, nextMode, encoding);
  }, [encoding, mode, output, process]);

  const handleUpload = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const inputElement = event.currentTarget;
      const file = event.target.files?.[0];
      if (!file) return;

      if (file.size > MAX_UPLOAD_BYTES) {
        setError(
          `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Limit is ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`,
        );
        inputElement.value = "";
        return;
      }

      const attempt = source.begin();
      cancelPaste();
      try {
        const encoded = await fileToBase32(file, { padding, lowercase });
        if (!source.isCurrent(attempt)) return;
        setMode("encode");
        setInput("");
        setOutput(encoded);
        setError(null);
      } catch (e) {
        if (!source.isCurrent(attempt)) return;
        setError(e instanceof Error ? e.message : "Failed to read file");
      } finally {
        inputElement.value = "";
      }
    },
    [cancelPaste, source, lowercase, padding, setError, setInput, setOutput],
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/base32")}
        description="Convert text and bytes using RFC 4648 Base32 encoding"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Operation">
              <SegmentedControl
                value={mode}
                onChange={(value) => {
                  const nextMode = value as Mode;
                  setMode(nextMode);
                  process(input, nextMode, encoding);
                }}
                ariaLabel="Base32 mode"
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
            htmlFor="base32-text-encoding"
          >
            <ToolbarSelect
              id="base32-text-encoding"
              value={encoding}
              onChange={(value) => {
                const nextEncoding = value as TextEncodingMode;
                setEncoding(nextEncoding);
                process(input, mode, nextEncoding);
              }}
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          <ToolbarCheckbox
            checked={padding}
            onChange={(checked) => {
              setPadding(checked);
              if (mode === "encode") {
                process(input, mode, encoding, checked, undefined);
              }
            }}
            label="Padding"
          />

          <ToolbarCheckbox
            checked={lowercase}
            onChange={(checked) => {
              setLowercase(checked);
              if (mode === "encode") {
                process(input, mode, encoding, undefined, checked);
              }
            }}
            label="Lowercase"
          />
        </ToolOptionsBar>

        <ToolStatusStack>
          {pasteError && (
            <AlertBox variant="error">
              <span>
                Clipboard access denied — use Ctrl+V / Cmd+V to paste directly.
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
              label={mode === "encode" ? "Text to Encode" : "Base32 to Decode"}
              htmlFor="base32-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input || output ? clearAll : undefined}
              >
                <UploadAction onChange={handleUpload} />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="base32-input"
              value={input}
              onChange={(e) => process(e.target.value, mode, encoding)}
              placeholder={
                mode === "encode" ? "Enter text..." : "Enter Base32..."
              }
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader
              label={mode === "encode" ? "Base32 Output" : "Decoded Text"}
              htmlFor="base32-output"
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
                id="base32-output"
                value={output}
                readOnly
                tabIndex={output ? undefined : -1}
                rows={8}
                className="field-sizing-content font-mono min-h-40 md:min-h-56 max-h-[32rem]"
              />
              {!output && (
                <ToolEmptyState icon={faCube} overlay>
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
        RFC 4648 Base32 with optional padding and lowercase output. File
        conversion is capped at 16 MB for responsiveness.
      </ToolFootnote>
    </ToolPage>
  );
}
