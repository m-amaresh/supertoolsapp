"use client";

import { faCode } from "@fortawesome/free-solid-svg-icons/faCode";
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
import { type CodecMode, useCodecTool } from "@/hooks/useCodecTool";
import {
  type Base64Variant,
  decodeBase64,
  encodeBase64,
  fileToBase64,
} from "@/lib/base64";
import type { ByteTextEncoding } from "@/lib/bytes";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import { toolName } from "@/lib/tools";

const variantOptions = [
  { value: "standard", label: "Standard" },
  { value: "url", label: "URL-safe" },
] as const;

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

export default function Base64Tool() {
  const [textEncoding, setTextEncoding] = useState<ByteTextEncoding>("utf8");
  const [variant, setVariant] = useState<Base64Variant>("standard");

  const convert = useCallback(
    (text: string, mode: CodecMode) =>
      mode === "encode"
        ? encodeBase64(text, { inputEncoding: textEncoding, variant })
        : decodeBase64(text, { outputEncoding: textEncoding, variant }),
    [textEncoding, variant],
  );
  const encodeFile = useCallback(
    (file: File) => fileToBase64(file, variant),
    [variant],
  );
  const {
    input,
    setInput,
    mode,
    setMode,
    output,
    error,
    paste,
    pasteError,
    swap,
    clear,
    uploadFile,
  } = useCodecTool({ convert, encodeFile, maxUploadBytes: MAX_UPLOAD_BYTES });

  const announcement = useAnnouncement(
    output
      ? `${mode === "encode" ? "Encoded" : "Decoded"}. ${output.length} characters.`
      : "",
    500,
    output,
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
                onChange={setMode}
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
              onChange={(value) => setTextEncoding(value as ByteTextEncoding)}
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
              onChange={(value) => setVariant(value as Base64Variant)}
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
                onPaste={paste}
                onClear={input || output ? clear : undefined}
              >
                <UploadAction onChange={uploadFile} />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="base64-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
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
                  <ToolAction icon={faRightLeft} onClick={swap}>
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
        Base64 variants. Standard Base64 requires correct padding. Base64url
        output omits padding, and its input may include it. Files are limited to
        16 MB.
      </ToolFootnote>
    </ToolPage>
  );
}
