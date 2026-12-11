"use client";

import { faCalculator } from "@fortawesome/free-solid-svg-icons/faCalculator";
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
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import {
  type Base58TextEncoding,
  type Base58Variant,
  decodeBase58,
  encodeBase58,
} from "@/lib/base58";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import { toolName } from "@/lib/tools";

type Mode = "encode" | "decode";

const variantOptions = [
  { value: "base58", label: "Base58" },
  { value: "base58check", label: "Base58Check" },
] as const;

export default function Base58Tool() {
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
  const [encoding, setEncoding] = useState<Base58TextEncoding>("utf8");
  const [variant, setVariant] = useState<Base58Variant>("base58");
  const [isProcessing, setIsProcessing] = useState(false);
  const seqRef = useRef(0);

  const processInput = useCallback(
    async (
      text: string,
      currentMode: Mode,
      currentEncoding: Base58TextEncoding,
      currentVariant: Base58Variant,
    ) => {
      const seq = ++seqRef.current;
      setError(null);
      setOutput("");

      if (!text.trim()) {
        setIsProcessing(false);
        return;
      }
      if (text.length > MAX_INPUT_SIZE) {
        setError(
          "Input exceeds 1MB — processing disabled to prevent UI freezing.",
        );
        setIsProcessing(false);
        return;
      }

      setIsProcessing(true);
      try {
        const result =
          currentMode === "encode"
            ? await encodeBase58(text, {
                inputEncoding: currentEncoding,
                variant: currentVariant,
              })
            : await decodeBase58(text, {
                outputEncoding: currentEncoding,
                variant: currentVariant,
              });

        if (seqRef.current === seq) {
          setOutput(result);
        }
      } catch (e) {
        if (seqRef.current === seq) {
          setError(e instanceof Error ? e.message : "Failed to process");
        }
      } finally {
        if (seqRef.current === seq) {
          setIsProcessing(false);
        }
      }
    },
    [setError, setOutput],
  );

  const handleInputChange = useCallback(
    (text: string) => {
      setInput(text);
      void processInput(text, mode, encoding, variant);
    },
    [encoding, mode, processInput, setInput, variant],
  );

  const handleSwap = useCallback(() => {
    if (!output) return;
    const nextMode: Mode = mode === "encode" ? "decode" : "encode";
    setMode(nextMode);
    setInput(output);
    void processInput(output, nextMode, encoding, variant);
  }, [encoding, mode, output, processInput, setInput, variant]);

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) {
      setInput(text);
      void processInput(text, mode, encoding, variant);
    }
  }, [encoding, mode, processInput, readText, setInput, variant]);

  // Bump the sequence counter to discard results from any in-flight async
  // conversion that may resolve after the UI has been cleared.
  const handleFullClear = useCallback(() => {
    seqRef.current += 1;
    setIsProcessing(false);
    handleClear();
  }, [handleClear]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/base58")}
        description="Convert text data with Bitcoin-style Base58 and Base58Check"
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
                  void processInput(input, nextMode, encoding, variant);
                }}
                ariaLabel="Base58 mode"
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
            htmlFor="base58-text-encoding"
          >
            <ToolbarSelect
              id="base58-text-encoding"
              value={encoding}
              onChange={(value) => {
                const next = value as Base58TextEncoding;
                setEncoding(next);
                void processInput(input, mode, next, variant);
              }}
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          <ToolbarGroup label="Variant" htmlFor="base58-variant">
            <ToolbarSelect
              id="base58-variant"
              value={variant}
              onChange={(value) => {
                const next = value as Base58Variant;
                setVariant(next);
                void processInput(input, mode, encoding, next);
              }}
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
          {input.length > MAX_INPUT_SIZE && (
            <AlertBox variant="warn">
              <span>Large input detected. Processing is capped at 1MB.</span>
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
              label={mode === "encode" ? "Text to Encode" : "Base58 to Decode"}
              htmlFor="base58-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input || output ? handleFullClear : undefined}
              >
                {isProcessing && <ToolMeta>Processing…</ToolMeta>}
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="base58-input"
              value={input}
              onChange={(e) => handleInputChange(e.target.value)}
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
              placeholder={
                mode === "encode"
                  ? "Enter text to encode..."
                  : "Enter Base58 or Base58Check value..."
              }
            />
          </section>

          <section className="p-4">
            <ToolFieldHeader
              label={mode === "encode" ? "Encoded Output" : "Decoded Output"}
              htmlFor="base58-output"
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
                id="base58-output"
                readOnly
                tabIndex={output ? undefined : -1}
                value={output}
                rows={8}
                className="field-sizing-content font-mono min-h-40 md:min-h-56 max-h-[32rem]"
              />
              {!output && (
                <ToolEmptyState icon={faCalculator} overlay>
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
        Uses the Bitcoin Base58 alphabet (no 0/O/I/l). Base58Check mode adds or
        validates the 4-byte double-SHA256 checksum locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
