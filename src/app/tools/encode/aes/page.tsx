"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faLock } from "@fortawesome/free-solid-svg-icons/faLock";
import { faPlay } from "@fortawesome/free-solid-svg-icons/faPlay";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import { RunShortcutHint } from "@/components/tool/RunShortcutHint";
import {
  ToolActions,
  ToolEmptyState,
  ToolFieldHeader,
  ToolOutdatedNote,
  UploadAction,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLabel,
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useAttempt } from "@/hooks/useAttempt";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import { useToolState } from "@/hooks/useToolState";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import {
  type AesTextEncoding,
  decryptPayloadAesGcm,
  encryptBytesAesGcm,
  isAesPayload,
  MAX_AES_FILE_BYTES,
  MAX_AES_PAYLOAD_BYTES,
  parseAesPayload,
  serializeAesPayload,
} from "@/lib/aes";
import { bytesToText, textToBytes } from "@/lib/bytes";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import { toolName } from "@/lib/tools";

type Mode = "encrypt" | "decrypt";
type SourceMode = "text" | "file";

const iterationOptions = [
  { value: "150000", label: "150k" },
  { value: "250000", label: "250k (Recommended)" },
  { value: "500000", label: "500k" },
] as const;

const MIN_PASSPHRASE_LENGTH = 12;

export default function AesGcmTool() {
  const [{ input, output, error }, { setInput, setOutput, setError }] =
    useToolState();

  const [mode, setMode] = useState<Mode>("encrypt");
  const [sourceMode, setSourceMode] = useState<SourceMode>("text");
  const [passphrase, setPassphrase] = useState("");
  const [textEncoding, setTextEncoding] = useState<AesTextEncoding>("utf8");
  const [iterations, setIterations] = useState("250000");
  const [fileName, setFileName] = useState("");
  const [pendingName, setPendingName] = useState("");
  const [outputMode, setOutputMode] = useState<Mode>("encrypt");
  const [fileMime, setFileMime] = useState("");
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  // The same bytes, known before React renders them, so that Clear, leaving
  // or another file always zeroes the newest. Any run using them is cancelled
  // first.
  const fileBytesRef = useRef<Uint8Array | null>(null);
  // What has arrived of a file still being read.
  const fileChunksRef = useRef<Uint8Array[]>([]);
  const replaceFileBytes = useCallback((bytes: Uint8Array | null) => {
    fileBytesRef.current?.fill(0);
    fileBytesRef.current = bytes;
    setFileBytes(bytes);
  }, []);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [fileReadProgress, setFileReadProgress] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [announcement, announce] = useAnnouncer();
  const [success, setSuccess] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadName, setDownloadName] = useState("decrypted.bin");
  // Edits, Paste, mode and source changes, Clear and another upload abandon a
  // file still being read. What has arrived is zeroed here: the read may not
  // resolve, and clean up after itself, for a while.
  const source = useAttempt();
  const abandonRead = useCallback(() => {
    source.invalidate();
    for (const chunk of fileChunksRef.current) chunk.fill(0);
    setIsReadingFile(false);
  }, [source]);
  // Abandons an encryption or decryption still running. It leaves messages
  // alone: a passphrase keystroke must not wipe "Loaded file: …" or an
  // upload error. A finished result stays, marked outdated by `ranWith`.
  const cryptoRun = useAttempt();
  const cancelCrypto = useCallback(() => {
    cryptoRun.invalidate();
    setIsProcessing(false);
  }, [cryptoRun]);

  // The URL is owned here, not in state: one made just before Clear or
  // leaving has not been rendered yet, and must be revoked all the same.
  const downloadUrlRef = useRef<string | null>(null);
  const replaceDownload = useCallback((file: Blob | null) => {
    if (downloadUrlRef.current) URL.revokeObjectURL(downloadUrlRef.current);
    downloadUrlRef.current = file && URL.createObjectURL(file);
    setDownloadUrl(downloadUrlRef.current);
  }, []);
  useEffect(() => {
    return () => {
      if (downloadUrlRef.current) URL.revokeObjectURL(downloadUrlRef.current);
    };
  }, []);

  const effectiveInputLabel = useMemo(() => {
    if (mode === "encrypt") {
      return sourceMode === "text" ? "Plaintext to Encrypt" : "File to Encrypt";
    }

    return sourceMode === "text"
      ? "Payload to Decrypt"
      : "Payload File to Decrypt";
  }, [mode, sourceMode]);

  const isEncryptFileMode = mode === "encrypt" && sourceMode === "file";
  const inputValue = isEncryptFileMode
    ? fileName
      ? `Loaded file: ${fileName}${fileBytes ? ` (${(fileBytes.byteLength / (1024 * 1024)).toFixed(2)} MB)` : ""}`
      : ""
    : input;

  const applyPaste = useCallback(
    (text: string) => {
      abandonRead();
      cancelCrypto();
      setSourceMode("text");
      setInput(text);
      setFileName("");
      setFileMime("");
      replaceFileBytes(null);
      setError(null);
      setSuccess(null);
    },
    [abandonRead, cancelCrypto, replaceFileBytes, setError, setInput],
  );
  const {
    paste: handlePaste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(`${sourceMode}\n${input}`, applyPaste, () => {
    abandonRead();
    cancelCrypto();
  });

  const handleClear = useCallback(() => {
    abandonRead();
    cancelCrypto();
    cancelPaste();
    setInput("");
    setOutput("");
    setFileName("");
    setFileMime("");
    replaceFileBytes(null);
    setError(null);
    setSuccess(null);
    setFileReadProgress(0);
    replaceDownload(null);
    setRanWith("");
    announce("");
  }, [
    abandonRead,
    announce,
    cancelCrypto,
    cancelPaste,
    replaceDownload,
    replaceFileBytes,
    setError,
    setInput,
    setOutput,
  ]);

  const handleUpload = useCallback(
    async (file: File) => {
      cancelPaste();
      // A payload file may be as large as the biggest file Encrypt accepts
      // turns into, so every payload this tool makes can be opened again.
      const limit =
        mode === "encrypt" ? MAX_AES_FILE_BYTES : MAX_AES_PAYLOAD_BYTES;
      if (file.size > limit) {
        setError(
          `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Limit is ${(limit / (1024 * 1024)).toFixed(1)} MB${mode === "encrypt" ? "" : " for a payload"}.`,
        );
        return;
      }
      abandonRead();
      const attempt = source.begin();
      cancelCrypto();

      setError(null);
      setSuccess(null);
      setSourceMode("file");
      setUploadId((n) => n + 1);
      setIsReadingFile(true);
      setFileReadProgress(0);
      setPendingName(file.name);
      setFileName("");
      setFileMime("");
      replaceFileBytes(null);
      setInput("");

      const chunks: Uint8Array[] = [];
      fileChunksRef.current = chunks;
      try {
        if (mode === "encrypt") {
          const reader = file.stream().getReader();
          let loaded = 0;

          while (true) {
            const { value, done } = await reader.read();
            if (value) chunks.push(value);
            if (!source.isCurrent(attempt)) {
              void reader.cancel();
              return;
            }
            if (done) break;
            if (value) {
              loaded += value.byteLength;
              setFileReadProgress((loaded / file.size) * 100);
            }
          }

          const merged = new Uint8Array(loaded);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }

          if (!source.isCurrent(attempt)) return;
          setError(null);
          setFileName(file.name);
          setFileMime(file.type || "application/octet-stream");
          replaceFileBytes(merged);
          setSuccess(`Loaded file: ${file.name}`);
        } else {
          const text = await file.text();
          if (!source.isCurrent(attempt)) return;
          setError(null);
          setInput(text);
          setFileReadProgress(100);
          setSuccess(`Loaded encrypted payload file: ${file.name}`);
        }
      } catch {
        if (!source.isCurrent(attempt)) return;
        setError("Failed to read file");
      } finally {
        // The merged buffer owns the bytes, or the read was abandoned.
        for (const chunk of chunks) chunk.fill(0);
        chunks.length = 0;
        if (source.isCurrent(attempt)) setIsReadingFile(false);
      }
    },
    [
      abandonRead,
      cancelCrypto,
      cancelPaste,
      mode,
      replaceFileBytes,
      setError,
      setInput,
      source,
    ],
  );

  const [resultRef, focusResultOnNextRender] =
    useFocusResult<HTMLTextAreaElement>();

  // Each upload is a new input, even with the same name and size: a file
  // name says nothing about the bytes inside it.
  const [uploadId, setUploadId] = useState(0);
  // What the result on screen was computed from, to flag it once that changes.
  const inputKey = JSON.stringify([
    mode,
    sourceMode,
    textEncoding,
    iterations,
    passphrase,
    input,
    uploadId,
  ]);
  const [ranWith, setRanWith] = useState("");

  const handleExecute = useCallback(async () => {
    if (isProcessing || isReadingFile) return;
    const attempt = cryptoRun.begin();
    setRanWith(inputKey);
    setOutputMode(mode);
    announce("");
    setError(null);
    setSuccess(null);
    setOutput("");

    replaceDownload(null);

    if (!passphrase) {
      setError("Passphrase is required");
      return;
    }

    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      setError(
        `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters`,
      );
      return;
    }

    if (sourceMode === "text" && input.length > MAX_INPUT_SIZE) {
      setError("Input exceeds 1MB — switch to file mode for large content.");
      return;
    }

    setIsProcessing(true);

    let decrypted: Uint8Array | null = null;
    try {
      if (mode === "encrypt") {
        const plaintextBytes =
          sourceMode === "file" ? fileBytes : textToBytes(input, textEncoding);

        if (!plaintextBytes) {
          setError(
            sourceMode === "file"
              ? "Upload a file to encrypt"
              : "Enter plaintext to encrypt",
          );
          return;
        }

        const payload = await encryptBytesAesGcm(plaintextBytes, passphrase, {
          iterations: Number.parseInt(iterations, 10),
          name: sourceMode === "file" ? fileName : undefined,
          type: sourceMode === "file" ? fileMime : undefined,
        });

        if (!cryptoRun.isCurrent(attempt)) return;
        const armored = serializeAesPayload(payload);
        setOutput(armored);
        // A payload can be tens of megabytes: offer it as a file to keep,
        // which Decrypt can upload again.
        replaceDownload(new Blob([armored], { type: "text/plain" }));
        setDownloadName(
          `${sourceMode === "file" && fileName ? fileName : "payload"}.st-aesgcm.txt`,
        );
        setSuccess("Encryption complete");
        focusResultOnNextRender();
        announce("Encryption complete");
      } else {
        if (!input.trim()) {
          setError(
            sourceMode === "file"
              ? "Upload an encrypted payload file"
              : "Enter encrypted payload",
          );
          return;
        }

        const payload = parseAesPayload(input);
        decrypted = await decryptPayloadAesGcm(payload, passphrase);

        if (!cryptoRun.isCurrent(attempt)) return;
        // If the payload has a filename, the original was a file upload —
        // copy bytes into a dedicated buffer for the Blob (the crypto output
        // may share an underlying ArrayBuffer).
        if (payload.name) {
          const decryptedCopy = new Uint8Array(decrypted.byteLength);
          decryptedCopy.set(decrypted);
          const blob = new Blob([decryptedCopy.buffer as ArrayBuffer], {
            type: payload.type || "application/octet-stream",
          });
          // The Blob has its own copy.
          decryptedCopy.fill(0);
          replaceDownload(blob);
          setDownloadName(payload.name);
          setOutput(`Decrypted ${decrypted.byteLength} bytes`);
          setSuccess("Decryption complete. File download is ready.");
          focusResultOnNextRender();
          announce("Decryption complete. File download is ready.");
        } else {
          setOutput(bytesToText(decrypted, textEncoding));
          setSuccess("Decryption complete");
          focusResultOnNextRender();
          announce("Decryption complete");
        }
      }
    } catch (e) {
      if (cryptoRun.isCurrent(attempt))
        setError(e instanceof Error ? e.message : "Failed to process");
    } finally {
      // Shown or copied into the file by now, or not wanted.
      decrypted?.fill(0);
      if (cryptoRun.isCurrent(attempt)) setIsProcessing(false);
    }
  }, [
    cryptoRun,
    isProcessing,
    isReadingFile,
    inputKey,
    announce,
    fileBytes,
    fileMime,
    fileName,
    focusResultOnNextRender,
    input,
    iterations,
    mode,
    passphrase,
    replaceDownload,
    setError,
    setOutput,
    sourceMode,
    textEncoding,
  ]);

  useRunShortcut(handleExecute, !isProcessing && !isReadingFile);

  // Back can show this page as it was left, so the passphrase, the plaintext
  // and the result go first, along with any read, paste or run in flight. An
  // encrypted payload waiting to be decrypted is not secret, so it stays; the
  // field can also hold plaintext left over from Encrypt, which does not.
  useWipeOnPageHide(() => {
    const keptPayload = mode === "decrypt" && isAesPayload(input) ? input : "";
    handleClear();
    setInput(keptPayload);
    setPassphrase("");
    setPendingName("");
    setDownloadName("decrypted.bin");
  });

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/aes")}
        description="Authenticated encryption with AES-256-GCM and PBKDF2 key derivation"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Operation">
              <SegmentedControl
                value={mode}
                onChange={(value) => {
                  abandonRead();
                  cancelCrypto();
                  setSuccess(null);
                  setMode(value as Mode);
                }}
                ariaLabel="AES operation"
                options={[
                  { value: "encrypt", label: "Encrypt" },
                  { value: "decrypt", label: "Decrypt" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Source">
            <SegmentedControl
              value={sourceMode}
              onChange={(value) => {
                abandonRead();
                cancelCrypto();
                setSuccess(null);
                setSourceMode(value as SourceMode);
              }}
              ariaLabel="AES input source"
              options={[
                { value: "text", label: "Text" },
                { value: "file", label: "File" },
              ]}
            />
          </ToolbarGroup>

          <ToolbarGroup
            label={mode === "encrypt" ? "Input Encoding" : "Output Encoding"}
            htmlFor="aes-text-encoding"
          >
            <ToolbarSelect
              id="aes-text-encoding"
              value={textEncoding}
              onChange={(value) => {
                cancelCrypto();
                setTextEncoding(value as AesTextEncoding);
              }}
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          <ToolbarGroup
            label="PBKDF2 Iterations"
            htmlFor="aes-pbkdf2-iteration-count"
          >
            <ToolbarSelect
              id="aes-pbkdf2-iteration-count"
              value={iterations}
              onChange={(value) => {
                cancelCrypto();
                setIterations(value);
              }}
              options={[...iterationOptions]}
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
          {isReadingFile && (
            <AlertBox variant="warn">
              <span>
                Reading file {pendingName}... {fileReadProgress.toFixed(0)}%
              </span>
            </AlertBox>
          )}

          {success && (
            <AlertBox variant="success" role="presentation">
              <span>{success}</span>
            </AlertBox>
          )}

          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolLabel htmlFor="aes-passphrase">Passphrase</ToolLabel>
            <Input
              id="aes-passphrase"
              type="password"
              value={passphrase}
              onChange={(e) => {
                cancelCrypto();
                setPassphrase(e.target.value);
              }}
              placeholder={`Enter passphrase (min ${MIN_PASSPHRASE_LENGTH} chars)`}
              className="font-mono h-10"
              aria-label="AES passphrase"
              autoComplete="off"
              spellCheck={false}
            />
          </section>

          <section>
            <ToolFieldHeader label={effectiveInputLabel} htmlFor="aes-input">
              <InputActions
                onPaste={handlePaste}
                onClear={
                  input || output || fileBytes || isReadingFile
                    ? handleClear
                    : undefined
                }
              >
                <UploadAction onChange={handleUpload} />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="aes-input"
              value={inputValue}
              onChange={(e) => {
                if (isEncryptFileMode) return;
                abandonRead();
                cancelCrypto();
                setSuccess(null);
                setInput(e.target.value);
                if (sourceMode === "file") {
                  setSourceMode("text");
                  setFileName("");
                  setFileMime("");
                  replaceFileBytes(null);
                }
              }}
              placeholder={
                sourceMode === "text"
                  ? mode === "encrypt"
                    ? "Enter plaintext to encrypt..."
                    : "Paste encrypted payload (st-aesgcm:...)..."
                  : mode === "encrypt"
                    ? "Use Upload to select a single file to encrypt"
                    : "Upload encrypted payload file or paste payload here"
              }
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              readOnly={isEncryptFileMode}
              spellCheck={false}
            />
          </section>
          <ToolActions>
            <Button
              type="button"
              variant="default"
              onClick={handleExecute}
              aria-disabled={isProcessing || isReadingFile}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={faPlay}
                className="h-3 w-3"
                aria-hidden="true"
              />
              {isProcessing
                ? "Working..."
                : mode === "encrypt"
                  ? "Encrypt"
                  : "Decrypt"}
              <RunShortcutHint />
            </Button>
          </ToolActions>
        </ToolBody>

        {output ? (
          <div className="border-t px-4 pb-4 pt-4 border-border">
            <ToolFieldHeader
              label={
                outputMode === "encrypt"
                  ? "Encrypted Payload"
                  : "Decrypted Output"
              }
              htmlFor="aes-output"
            >
              {downloadUrl && (
                <Button variant="ghost" size="sm" asChild>
                  <a href={downloadUrl} download={downloadName}>
                    <FontAwesomeIcon icon={faDownload} aria-hidden="true" />
                    Download
                  </a>
                </Button>
              )}
              <CopyButton text={output} />
            </ToolFieldHeader>
            {ranWith !== inputKey && (
              <ToolOutdatedNote>
                The input, passphrase or settings changed after this ran.{" "}
                {mode === "encrypt" ? "Encrypt" : "Decrypt"} again to update it.
              </ToolOutdatedNote>
            )}

            <Textarea
              id="aes-output"
              readOnly
              ref={resultRef}
              value={output}
              rows={8}
              className="field-sizing-content font-mono min-h-24 max-h-[32rem]"
            />
          </div>
        ) : (
          <ToolEmptyState icon={faLock} className="mx-4 mb-4">
            Enter input, passphrase, and click{" "}
            {mode === "encrypt" ? "Encrypt" : "Decrypt"}
          </ToolEmptyState>
        )}
        <ToolLiveRegion
          message={output && ranWith === inputKey ? announcement : ""}
        />
      </ToolCard>

      <ToolFootnote>
        Uses AES-256-GCM with random 96-bit IV and PBKDF2-SHA256 key derivation.
        Payload format is armored as <code>st-aesgcm:...</code>. All processing
        happens locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
