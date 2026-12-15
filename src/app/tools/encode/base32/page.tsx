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
import { type CodecMode, useCodecTool } from "@/hooks/useCodecTool";
import { decodeBase32, encodeBase32, fileToBase32 } from "@/lib/base32";
import type { ByteTextEncoding } from "@/lib/bytes";
import { TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import { toolName } from "@/lib/tools";

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

export default function Base32Tool() {
  const [encoding, setEncoding] = useState<ByteTextEncoding>("utf8");
  const [padding, setPadding] = useState(true);
  const [lowercase, setLowercase] = useState(false);

  const convert = useCallback(
    (text: string, mode: CodecMode) =>
      mode === "encode"
        ? encodeBase32(text, { inputEncoding: encoding, padding, lowercase })
        : decodeBase32(text, { outputEncoding: encoding }),
    [encoding, padding, lowercase],
  );
  const encodeFile = useCallback(
    (file: File) => fileToBase32(file, { padding, lowercase }),
    [padding, lowercase],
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
        title={toolName("/tools/encode/base32")}
        description="Convert text and bytes using RFC 4648 Base32 encoding"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Operation">
              <SegmentedControl
                value={mode}
                onChange={setMode}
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
              onChange={(value) => setEncoding(value as ByteTextEncoding)}
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          {mode === "encode" && (
            <>
              <ToolbarCheckbox
                checked={padding}
                onChange={setPadding}
                label="Padding"
              />
              <ToolbarCheckbox
                checked={lowercase}
                onChange={setLowercase}
                label="Lowercase"
              />
            </>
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

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader
              label={mode === "encode" ? "Text to Encode" : "Base32 to Decode"}
              htmlFor="base32-input"
            >
              <InputActions
                onPaste={paste}
                onClear={input || output ? clear : undefined}
              >
                <UploadAction onChange={uploadFile} />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="base32-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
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
                  <ToolAction icon={faRightLeft} onClick={swap}>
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
