"use client";

import { faLink } from "@fortawesome/free-solid-svg-icons/faLink";
import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { useCallback, useState } from "react";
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
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { toolName } from "@/lib/tools";
import {
  decodeUrl,
  encodeUrl,
  type UrlEncodeMode,
  urlEncodeModes,
} from "@/lib/url";

type Mode = "encode" | "decode";

const modeOptions = [
  { value: "component", label: "Component" },
  { value: "full", label: "Full URI" },
];

export default function UrlEncoderDecoder() {
  const { readText, pasteError } = useClipboard();
  const [
    { input, output, error },
    { setInput, setOutput, setError, handleClear },
  ] = useToolState();

  const [mode, setMode] = useState<Mode>("encode");

  const announcement = useAnnouncement(
    output
      ? `${mode === "encode" ? "Encoded" : "Decoded"}. ${output.length} characters.`
      : "",
    500,
    output,
  );
  const [encodeMode, setEncodeMode] = useState<UrlEncodeMode>("component");

  const processInput = useCallback(
    (text: string, currentMode: Mode, currentEncodeMode: UrlEncodeMode) => {
      setError(null);
      setOutput("");

      if (!text) return;

      try {
        if (currentMode === "encode") {
          setOutput(encodeUrl(text, currentEncodeMode));
        } else {
          setOutput(decodeUrl(text, currentEncodeMode));
        }
      } catch (e) {
        if (e instanceof URIError) {
          setError(
            "Invalid URL-encoded sequence — check for malformed % escapes",
          );
        } else {
          setError(e instanceof Error ? e.message : "Processing failed");
        }
      }
    },
    [setError, setOutput],
  );

  const handleInputChange = useCallback(
    (text: string) => {
      setInput(text);
      processInput(text, mode, encodeMode);
    },
    [encodeMode, mode, processInput, setInput],
  );

  const handleModeChange = useCallback(
    (newMode: Mode) => {
      setMode(newMode);
      setOutput("");
      setError(null);
      if (input) {
        processInput(input, newMode, encodeMode);
      }
    },
    [encodeMode, input, processInput, setError, setOutput],
  );

  const handleEncodeModeChange = useCallback(
    (newMode: string) => {
      const next = newMode as UrlEncodeMode;
      setEncodeMode(next);
      if (input) {
        processInput(input, mode, next);
      }
    },
    [input, mode, processInput],
  );

  const handleSwap = useCallback(() => {
    if (!output) return;

    const newMode = mode === "encode" ? "decode" : "encode";
    setMode(newMode);
    setInput(output);
    processInput(output, newMode, encodeMode);
  }, [encodeMode, mode, output, processInput, setInput]);

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) {
      setInput(text);
      processInput(text, mode, encodeMode);
    }
  }, [readText, encodeMode, mode, processInput, setInput]);

  const currentModeInfo = urlEncodeModes.find((m) => m.value === encodeMode);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/url")}
        description="Encode and decode URL components"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Operation">
              <SegmentedControl
                value={mode}
                onChange={handleModeChange}
                ariaLabel="URL mode"
                options={[
                  { value: "encode", label: "Encode" },
                  { value: "decode", label: "Decode" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Mode" htmlFor="url-encoding-mode">
            <ToolbarSelect
              id="url-encoding-mode"
              value={encodeMode}
              onChange={handleEncodeModeChange}
              options={modeOptions}
            />
          </ToolbarGroup>

          {currentModeInfo && (
            <span className="text-xs text-muted-foreground">
              {currentModeInfo.description}
            </span>
          )}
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

        <ToolBody className="grid divide-y divide-border p-0 md:grid-cols-2 md:divide-x md:divide-y-0">
          <section className="p-4">
            <ToolFieldHeader
              label={mode === "encode" ? "Text to Encode" : "URL to Decode"}
              htmlFor="url-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input || output ? handleClear : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="url-input"
              value={input}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={
                mode === "encode"
                  ? "Enter text to encode..."
                  : "Enter URL-encoded string to decode..."
              }
              rows={8}
              aria-label={
                mode === "encode" ? "Text to encode" : "URL to decode"
              }
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
            />
          </section>

          <section className="p-4">
            <ToolFieldHeader
              label={mode === "encode" ? "Encoded Output" : "Decoded Output"}
              htmlFor="url-output"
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
                id="url-output"
                readOnly
                tabIndex={output ? undefined : -1}
                value={output}
                rows={8}
                aria-label={
                  mode === "encode" ? "Encoded output" : "Decoded output"
                }
                className="field-sizing-content font-mono min-h-40 md:min-h-56 max-h-[32rem]"
              />
              {!output && (
                <ToolEmptyState icon={faLink} overlay>
                  {mode === "encode" ? "Encoded" : "Decoded"} output appears
                  here as you type
                </ToolEmptyState>
              )}
            </div>
          </section>
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        All processing happens locally in your browser. No data is sent to any
        server.
      </ToolFootnote>
    </ToolPage>
  );
}
