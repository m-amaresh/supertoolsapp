"use client";

import { faCalculator } from "@fortawesome/free-solid-svg-icons/faCalculator";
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
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolPane,
  ToolSplitBody,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import {
  type TextResult,
  textFailure,
  useLiveResult,
} from "@/hooks/useLiveResult";
import { type Base58Variant, decodeBase58, encodeBase58 } from "@/lib/base58";
import type { ByteTextEncoding } from "@/lib/bytes";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import { toolName } from "@/lib/tools";

type Mode = "encode" | "decode";

const variantOptions = [
  { value: "base58", label: "Base58" },
  { value: "base58check", label: "Base58Check" },
] as const;

const conversionFailure = textFailure("Failed to process");

export default function Base58Tool() {
  const [input, setInput] = useState("");

  const [mode, setMode] = useState<Mode>("encode");

  const [encoding, setEncoding] = useState<ByteTextEncoding>("utf8");
  const [variant, setVariant] = useState<Base58Variant>("base58");
  const compute = useCallback(
    async (): Promise<TextResult> => ({
      output:
        mode === "encode"
          ? await encodeBase58(input, { inputEncoding: encoding, variant })
          : await decodeBase58(input, { outputEncoding: encoding, variant }),
    }),
    [input, mode, encoding, variant],
  );
  const hasWork =
    input.length <= MAX_INPUT_SIZE &&
    Boolean(mode === "encode" ? input : input.trim());
  const live = useLiveResult(hasWork ? compute : null, {
    onError: conversionFailure,
    delayMs: 0,
    key: `${mode}|${encoding}|${variant}`,
  });
  const { output = "", error } = live.value ?? {};
  const announcement = useAnnouncement(
    output
      ? `${mode === "encode" ? "Encoded" : "Decoded"}. ${output.length} characters.`
      : "",
    500,
    output,
  );
  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);
  // While an edit waits for its result, the output is the previous input's:
  // it must not replace the newer text or be copied as if it were current.
  const outputStale = live.pending;
  const handleSwap = useCallback(() => {
    if (!output || outputStale) return;
    setMode((current) => (current === "encode" ? "decode" : "encode"));
    setInput(output);
  }, [output, outputStale]);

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
                onChange={setMode}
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
              onChange={(value) => setEncoding(value as ByteTextEncoding)}
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          <ToolbarGroup label="Variant" htmlFor="base58-variant">
            <ToolbarSelect
              id="base58-variant"
              value={variant}
              onChange={(value) => setVariant(value as Base58Variant)}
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
              <span>Input exceeds 1,000,000 characters.</span>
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
              label={mode === "encode" ? "Text to Encode" : "Base58 to Decode"}
              htmlFor="base58-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
              >
                {live.pending && <ToolMeta>Processing…</ToolMeta>}
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="base58-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
              placeholder={
                mode === "encode"
                  ? "Enter text to encode..."
                  : "Enter Base58 or Base58Check value..."
              }
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader
              label={mode === "encode" ? "Encoded Output" : "Decoded Output"}
              htmlFor="base58-output"
            >
              {output && (
                <>
                  <ToolAction
                    icon={faRightLeft}
                    onClick={handleSwap}
                    disabled={outputStale}
                  >
                    Swap
                  </ToolAction>
                  <CopyButton text={output} disabled={outputStale} />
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
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Uses the Bitcoin Base58 alphabet (no 0/O/I/l). Base58Check mode adds or
        validates a 4-byte checksum locally. Encode up to 2,048 bytes (2,044
        with the checksum) or decode up to 4,096 Base58 characters.
      </ToolFootnote>
    </ToolPage>
  );
}
