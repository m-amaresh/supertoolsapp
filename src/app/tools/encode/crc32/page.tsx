"use client";

import { faShield } from "@fortawesome/free-solid-svg-icons/faShield";
import { useCallback, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarGroup, ToolbarSelect } from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import {
  ToolEmptyState,
  ToolFieldHeader,
  UploadAction,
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
import { useAttempt } from "@/hooks/useAttempt";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import type { ByteTextEncoding } from "@/lib/bytes";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import {
  crc32Finalize,
  crc32FromText,
  crc32HexFromText,
  crc32Update,
} from "@/lib/crc32";
import { toolName } from "@/lib/tools";

const outputFormatOptions = [
  { value: "hex", label: "Hex" },
  { value: "uint32", label: "Unsigned Int" },
] as const;

const MAX_UPLOAD_BYTES = 64 * 1024 * 1024;

export default function Crc32Tool() {
  const [{ input, error }, { setInput, setError }] = useToolState();

  const [encoding, setEncoding] = useState<ByteTextEncoding>("utf8");
  const [outputFormat, setOutputFormat] = useState<"hex" | "uint32">("hex");
  const [fileName, setFileName] = useState("");
  // The file's checksum as a number, formatted when shown, so a format
  // change never has to reparse a string.
  const [fileCrc, setFileCrc] = useState<number | null>(null);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [fileProgress, setFileProgress] = useState(0);
  // Text edits, Paste and Clear abandon a file still being read.
  const source = useAttempt();

  const text = useMemo(() => {
    if (!input || input.length > MAX_INPUT_SIZE) return {};
    try {
      return {
        output:
          outputFormat === "hex"
            ? crc32HexFromText(input, encoding)
            : String(crc32FromText(input, encoding)),
      };
    } catch (error) {
      return {
        error:
          error instanceof Error ? error.message : "Invalid input encoding",
      };
    }
  }, [encoding, input, outputFormat]);

  const updateInput = useCallback(
    (text: string) => {
      source.invalidate();
      setInput(text);
      setFileName("");
      setFileCrc(null);
      setIsReadingFile(false);
      setError(null);
    },
    [setError, setInput, source],
  );
  const {
    paste: handlePaste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(input, updateInput, () => {
    source.invalidate();
    setIsReadingFile(false);
  });

  const handleClear = useCallback(() => {
    source.invalidate();
    cancelPaste();
    setInput("");
    setFileName("");
    setFileCrc(null);
    setError(null);
    setIsReadingFile(false);
    setFileProgress(0);
  }, [cancelPaste, setError, setInput, source]);

  const handleFile = useCallback(
    async (file: File) => {
      cancelPaste();
      if (file.size > MAX_UPLOAD_BYTES) {
        setError(
          `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Limit is ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`,
        );
        return;
      }
      const attempt = source.begin();

      setError(null);
      setInput("");
      setFileName(file.name);
      setFileCrc(null);
      setIsReadingFile(true);
      setFileProgress(0);

      // Stream the file in chunks to avoid loading the entire file into memory.
      // CRC32 is computed incrementally via crc32Update.
      try {
        const reader = file.stream().getReader();
        let crc = 0xffffffff;
        let loaded = 0;

        while (true) {
          const { value, done } = await reader.read();
          if (!source.isCurrent(attempt)) {
            void reader.cancel();
            return;
          }
          if (done) break;
          if (value) {
            crc = crc32Update(crc, value);
            loaded += value.byteLength;
            setFileProgress(Math.min(100, (loaded / file.size) * 100));
          }
        }

        setError(null);
        setFileCrc(crc32Finalize(crc) >>> 0);
      } catch {
        if (!source.isCurrent(attempt)) return;
        setError("Failed to process file");
        setFileCrc(null);
      } finally {
        if (source.isCurrent(attempt)) setIsReadingFile(false);
      }
    },
    [cancelPaste, setError, setInput, source],
  );

  const fileResult =
    fileCrc === null
      ? null
      : outputFormat === "hex"
        ? fileCrc.toString(16).padStart(8, "0").toUpperCase()
        : String(fileCrc);
  const result = fileResult ?? text.output ?? "";

  const announcement = useAnnouncement(
    result ? `CRC32 computed. ${result}.` : "",
    500,
    result,
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/crc32")}
        description="Compute fast CRC32 checksums for text or files locally in your browser"
      />

      <ToolCard>
        <ToolOptionsBar>
          <ToolbarGroup label="Input Encoding" htmlFor="crc32-input-encoding">
            <ToolbarSelect
              id="crc32-input-encoding"
              value={encoding}
              onChange={(value) => setEncoding(value as ByteTextEncoding)}
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          <ToolbarGroup label="Output Format" htmlFor="crc32-output-format">
            <ToolbarSelect
              id="crc32-output-format"
              value={outputFormat}
              onChange={(value) => {
                setOutputFormat(value as "hex" | "uint32");
              }}
              options={[...outputFormatOptions]}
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
              <span>
                Input exceeds 1,000,000 characters — text checksum paused for
                responsiveness.
              </span>
            </AlertBox>
          )}

          {isReadingFile && (
            <AlertBox variant="warn">
              <span>
                Reading file {fileName}... {fileProgress.toFixed(0)}%
              </span>
            </AlertBox>
          )}

          {fileName && fileResult && (
            <AlertBox variant="success" role="presentation">
              <span>File processed: {fileName}</span>
            </AlertBox>
          )}

          {(error || text.error) && (
            <AlertBox variant="error">
              <span>{error ?? text.error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader label="Text to Checksum" htmlFor="crc32-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input || fileName || result ? handleClear : undefined}
              >
                <UploadAction onChange={handleFile} />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="crc32-input"
              value={input}
              onChange={(e) => updateInput(e.target.value)}
              placeholder="Enter text to checksum..."
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
            />
          </section>

          {result ? (
            <section>
              <ToolFieldHeader label="CRC32 Result" htmlFor="crc32-output">
                <CopyButton text={result} />
              </ToolFieldHeader>
              <Textarea
                id="crc32-output"
                readOnly
                value={result}
                rows={4}
                className="field-sizing-content font-mono min-h-24 max-h-[32rem]"
              />
            </section>
          ) : (
            <section>
              <ToolEmptyState icon={faShield}>
                The CRC32 checksum appears here as you type
              </ToolEmptyState>
            </section>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Uses incremental chunked file reading with progress. File size is capped
        at 64 MB to keep the UI responsive.
      </ToolFootnote>
    </ToolPage>
  );
}
