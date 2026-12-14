"use client";

import { faHashtag } from "@fortawesome/free-solid-svg-icons/faHashtag";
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
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import {
  decodeHex,
  encodeHex,
  fileToHex,
  isValidHex,
  type TextEncodingMode,
} from "@/lib/hex";
import { toolName } from "@/lib/tools";

type Mode = "encode" | "decode";

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

export default function HexTool() {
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
  const [uppercase, setUppercase] = useState(true);

  const process = useCallback(
    (
      text: string,
      nextMode: Mode,
      nextEncoding: TextEncodingMode,
      nextUppercase?: boolean,
    ) => {
      source.invalidate();
      const useUppercase = nextUppercase ?? uppercase;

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
            encodeHex(text, {
              inputEncoding: nextEncoding,
              uppercase: useUppercase,
            }),
          );
        } else {
          if (!isValidHex(text)) {
            setError("Invalid hex string");
            return;
          }
          setOutput(decodeHex(text, { outputEncoding: nextEncoding }));
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to process");
      }
    },
    [source, uppercase, setError, setInput, setOutput],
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
        const hex = await fileToHex(file, { uppercase });
        if (!source.isCurrent(attempt)) return;
        setMode("encode");
        setInput("");
        setOutput(hex);
        setError(null);
      } catch (e) {
        if (!source.isCurrent(attempt)) return;
        setError(e instanceof Error ? e.message : "Failed to read file");
      } finally {
        inputElement.value = "";
      }
    },
    [cancelPaste, source, uppercase, setError, setInput, setOutput],
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/hex")}
        description="Convert text and bytes to hexadecimal and decode hex back"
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
                ariaLabel="Hex mode"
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
            htmlFor="hex-text-encoding"
          >
            <ToolbarSelect
              id="hex-text-encoding"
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
            checked={uppercase}
            onChange={(checked) => {
              setUppercase(checked);
              if (mode === "encode") {
                process(input, mode, encoding, checked);
              } else if (output) {
                setOutput(
                  checked ? output.toUpperCase() : output.toLowerCase(),
                );
              }
            }}
            label="Uppercase"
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
              label={mode === "encode" ? "Text to Encode" : "Hex to Decode"}
              htmlFor="hex-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input || output ? clearAll : undefined}
              >
                <UploadAction onChange={handleUpload} />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="hex-input"
              value={input}
              onChange={(e) => process(e.target.value, mode, encoding)}
              placeholder={mode === "encode" ? "Enter text..." : "Enter hex..."}
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader
              label={mode === "encode" ? "Hex Output" : "Decoded Text"}
              htmlFor="hex-output"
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
                id="hex-output"
                value={output}
                readOnly
                tabIndex={output ? undefined : -1}
                rows={8}
                className="field-sizing-content font-mono min-h-40 md:min-h-56 max-h-[32rem]"
              />
              {!output && (
                <ToolEmptyState icon={faHashtag} overlay>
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
        Supports UTF-8, Latin-1, and raw hex input modes. File to hex conversion
        is capped at 16 MB for responsiveness.
      </ToolFootnote>
    </ToolPage>
  );
}
