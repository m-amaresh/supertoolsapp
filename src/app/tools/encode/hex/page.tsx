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
import { type CodecMode, useCodecTool } from "@/hooks/useCodecTool";
import type { ByteTextEncoding } from "@/lib/bytes";
import { TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import { decodeHex, encodeHex, fileToHex } from "@/lib/hex";
import { toolName } from "@/lib/tools";

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

export default function HexTool() {
  const [encoding, setEncoding] = useState<ByteTextEncoding>("utf8");
  const [uppercase, setUppercase] = useState(true);

  const convert = useCallback(
    (text: string, mode: CodecMode) =>
      mode === "encode"
        ? encodeHex(text, { inputEncoding: encoding, uppercase })
        : decodeHex(text, { outputEncoding: encoding }),
    [encoding, uppercase],
  );
  const encodeFile = useCallback(
    (file: File) => fileToHex(file, { uppercase }),
    [uppercase],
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
        title={toolName("/tools/encode/hex")}
        description="Convert text and bytes to hexadecimal and decode hex back"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Operation">
              <SegmentedControl
                value={mode}
                onChange={setMode}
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
              onChange={(value) => setEncoding(value as ByteTextEncoding)}
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          {mode === "encode" && (
            <ToolbarCheckbox
              checked={uppercase}
              onChange={setUppercase}
              label="Uppercase"
            />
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
              label={mode === "encode" ? "Text to Encode" : "Hex to Decode"}
              htmlFor="hex-input"
            >
              <InputActions
                onPaste={paste}
                onClear={input || output ? clear : undefined}
              >
                <UploadAction onChange={uploadFile} />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="hex-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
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
                  <ToolAction icon={faRightLeft} onClick={swap}>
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
