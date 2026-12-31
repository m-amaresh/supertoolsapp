"use client";

import { faFingerprint } from "@fortawesome/free-solid-svg-icons/faFingerprint";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  ToolbarCheckbox,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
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
  ToolLabel,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useAttempt } from "@/hooks/useAttempt";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import {
  generateAllHashes,
  generateAllHashesFromBytes,
  generateAllHmacs,
  generateAllHmacsFromBytes,
  type HashAlgorithm,
  type HashOutputEncoding,
  type HashTextEncoding,
  type HmacAlgorithm,
  hashAlgorithms,
  hmacAlgorithms,
} from "@/lib/hash";
import { toolName } from "@/lib/tools";

const outputEncodingOptions = [
  { value: "hex", label: "Hex" },
  { value: "base64", label: "Base64" },
  { value: "base64url", label: "Base64URL" },
] as const;

const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;
const DEPRECATED_ALGORITHMS = new Set<HashAlgorithm>(["MD5", "SHA-1"]);

export default function HashGenerator() {
  const [{ input, error }, { setInput, setError }] = useToolState();

  const [sourceMode, setSourceMode] = useState<"text" | "file">("text");
  const [fileName, setFileName] = useState("");
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);

  const [hashes, setHashes] = useState<Record<HashAlgorithm, string> | null>(
    null,
  );

  const [hmacs, setHmacs] = useState<Record<HmacAlgorithm, string> | null>(
    null,
  );
  const [hmacEnabled, setHmacEnabled] = useState(false);
  const [hmacKey, setHmacKey] = useState("");
  const [inputEncoding, setInputEncoding] = useState<HashTextEncoding>("utf8");
  const [keyEncoding, setKeyEncoding] = useState<HashTextEncoding>("utf8");
  const [outputEncoding, setOutputEncoding] =
    useState<HashOutputEncoding>("hex");
  const [uppercase, setUppercase] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [fileReadProgress, setFileReadProgress] = useState(0);
  const hashSeqRef = useRef(0);
  // Text edits, Paste and Clear abandon a file still being read.
  const source = useAttempt();

  useEffect(() => {
    // Bumped on every run and in cleanup, so a digest started for earlier
    // input (even input since cleared) can never publish. Results are
    // cleared only when there is nothing to hash: clearing them on every
    // keystroke would blank the list for the length of the debounce.
    const seq = ++hashSeqRef.current;
    const nothingToHash = () => {
      setHashes(null);
      setHmacs(null);
      setIsProcessing(false);
    };
    if (sourceMode === "text" && input.length > MAX_INPUT_SIZE) {
      nothingToHash();
      setError("Input exceeds 1MB — hashing disabled to prevent UI freezing.");
      return;
    }

    if (sourceMode === "text" && !input) {
      nothingToHash();
      setError(null);
      return;
    }

    if (sourceMode === "file" && !fileBytes) {
      nothingToHash();
      setError(null);
      return;
    }

    // Sequence counter + debounce timer ensure only the latest keystroke's
    // result is applied. Earlier in-flight async computations are ignored.
    setIsProcessing(true);
    const timer = setTimeout(() => {
      setError(null);

      Promise.all([
        sourceMode === "file" && fileBytes
          ? generateAllHashesFromBytes(fileBytes, { outputEncoding })
          : generateAllHashes(input, { inputEncoding, outputEncoding }),
        // A key that does not decode is the HMAC's own error: the digests
        // still show, and the key's message goes in the status stack.
        hmacEnabled && hmacKey
          ? (sourceMode === "file" && fileBytes
              ? generateAllHmacsFromBytes(fileBytes, hmacKey, {
                  keyEncoding,
                  outputEncoding,
                })
              : generateAllHmacs(input, hmacKey, {
                  inputEncoding,
                  keyEncoding,
                  outputEncoding,
                })
            ).then(
              (digests) => ({ digests, keyError: null }),
              (e: unknown) => ({
                digests: null,
                keyError:
                  e instanceof Error ? e.message : "The HMAC key is invalid",
              }),
            )
          : null,
      ])
        .then(([hashResult, hmacResult]) => {
          if (hashSeqRef.current === seq) {
            setHashes(hashResult);
            setHmacs(hmacResult?.digests ?? null);
            setError(hmacResult?.keyError ?? null);
          }
        })
        .catch((e) => {
          if (hashSeqRef.current === seq) {
            setHashes(null);
            setHmacs(null);
            setError(
              e instanceof Error ? e.message : "Failed to compute hashes",
            );
          }
        })
        .finally(() => {
          if (hashSeqRef.current === seq) {
            setIsProcessing(false);
          }
        });
    }, 300);

    return () => {
      clearTimeout(timer);
      hashSeqRef.current += 1;
    };
  }, [
    fileBytes,
    hmacEnabled,
    hmacKey,
    input,
    inputEncoding,
    keyEncoding,
    outputEncoding,
    sourceMode,
    setError,
  ]);

  // Back can show this page as it was left, so the key and what was made
  // with it go first. A new key also abandons a run still in progress.
  useWipeOnPageHide(() => {
    setHmacKey("");
    setHmacs(null);
  });

  const applyPaste = useCallback(
    (text: string) => {
      source.invalidate();
      setIsReadingFile(false);
      setSourceMode("text");
      setFileName("");
      setFileBytes(null);
      setInput(text);
    },
    [setInput, source],
  );
  const {
    paste: handlePaste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(`${sourceMode}\n${input}`, applyPaste, () => {
    source.invalidate();
    setIsReadingFile(false);
  });

  const handleClear = useCallback(() => {
    source.invalidate();
    cancelPaste();
    setSourceMode("text");
    setInput("");
    setFileName("");
    setFileBytes(null);
    setHashes(null);
    setHmacs(null);
    setIsReadingFile(false);
    setFileReadProgress(0);
  }, [cancelPaste, setInput, source]);

  const handleFileSelect = useCallback(
    async (file: File) => {
      cancelPaste();
      if (file.size > MAX_UPLOAD_BYTES) {
        setError(
          `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Limit is ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB to keep the browser responsive.`,
        );
        return;
      }
      const attempt = source.begin();

      try {
        setSourceMode("file");
        setFileBytes(null);
        setInput("");
        setFileName(file.name);
        setIsReadingFile(true);
        setFileReadProgress(0);

        const reader = file.stream().getReader();
        const chunks: Uint8Array[] = [];
        let loaded = 0;

        while (true) {
          const { value, done } = await reader.read();
          if (!source.isCurrent(attempt)) {
            void reader.cancel();
            return;
          }
          if (done) break;
          if (value) {
            chunks.push(value);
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

        setFileBytes(merged);
        setError(null);
      } catch {
        if (!source.isCurrent(attempt)) return;
        setError("Failed to read file");
      } finally {
        if (source.isCurrent(attempt)) setIsReadingFile(false);
      }
    },
    [cancelPaste, setError, setInput, source],
  );

  const formatHash = (hash: string) =>
    outputEncoding === "hex" && uppercase ? hash.toUpperCase() : hash;

  const allHashesText = hashes
    ? hashAlgorithms
        .map((alg) => `${alg}: ${formatHash(hashes[alg])}`)
        .join("\n")
    : "";

  const allHmacText = hmacs
    ? hmacAlgorithms
        .map((alg) => `HMAC-${alg}: ${formatHash(hmacs[alg])}`)
        .join("\n")
    : "";

  const announcement = useAnnouncement(
    hashes && !isProcessing
      ? `${Object.keys(hashes).length} digests computed${hmacs ? `, ${Object.keys(hmacs).length} HMACs` : ""}.`
      : "",
    500,
    hmacs ? `${JSON.stringify(hashes)}|${JSON.stringify(hmacs)}` : hashes,
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/hash")}
        description="Generate MD5, SHA, SHA3, and HMAC digests from text or files"
      />

      <ToolCard>
        <ToolOptionsBar>
          <ToolbarGroup
            label="Input Encoding"
            htmlFor="hash-input-text-encoding"
          >
            <ToolbarSelect
              id="hash-input-text-encoding"
              value={inputEncoding}
              onChange={(value) => setInputEncoding(value as HashTextEncoding)}
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          {hmacEnabled && (
            <ToolbarGroup label="Key Encoding" htmlFor="hash-hmac-key-encoding">
              <ToolbarSelect
                id="hash-hmac-key-encoding"
                value={keyEncoding}
                onChange={(value) => setKeyEncoding(value as HashTextEncoding)}
                options={TEXT_ENCODING_OPTIONS}
              />
            </ToolbarGroup>
          )}

          <ToolbarGroup
            label="Output Encoding"
            htmlFor="hash-digest-output-encoding"
          >
            <ToolbarSelect
              id="hash-digest-output-encoding"
              value={outputEncoding}
              onChange={(value) =>
                setOutputEncoding(value as HashOutputEncoding)
              }
              options={[...outputEncodingOptions]}
            />
          </ToolbarGroup>

          <ToolbarCheckbox
            checked={uppercase}
            onChange={setUppercase}
            label="Uppercase"
          />
          <ToolbarCheckbox
            checked={hmacEnabled}
            onChange={setHmacEnabled}
            label="Enable HMAC"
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
          {sourceMode === "text" && input.length > MAX_INPUT_SIZE && (
            <AlertBox variant="warn">
              <span>
                Input exceeds 1MB — hashing disabled to prevent UI freezing.
              </span>
            </AlertBox>
          )}

          {sourceMode === "file" && fileBytes && (
            <AlertBox variant="success" role="presentation">
              <span>
                Hashing file: {fileName} (
                {(fileBytes.byteLength / (1024 * 1024)).toFixed(2)} MB)
              </span>
            </AlertBox>
          )}

          {isReadingFile && (
            <AlertBox variant="warn">
              <span>
                Reading file {fileName}... {fileReadProgress.toFixed(0)}%
              </span>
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
            <ToolFieldHeader label="Text to Hash" htmlFor="hash-input-text">
              <InputActions
                onPaste={handlePaste}
                onClear={
                  input || fileBytes || isReadingFile ? handleClear : undefined
                }
              >
                {isReadingFile && (
                  <ToolMeta>
                    Reading file… {fileReadProgress.toFixed(0)}%
                  </ToolMeta>
                )}
                {isProcessing && <ToolMeta>Updating digests…</ToolMeta>}
                <UploadAction
                  onChange={handleFileSelect}
                  disabled={isReadingFile}
                />
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="hash-input-text"
              value={input}
              onChange={(e) => {
                source.invalidate();
                setIsReadingFile(false);
                setSourceMode("text");
                setFileName("");
                setFileBytes(null);
                setInput(e.target.value);
              }}
              placeholder="Enter text to hash..."
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
            />
          </section>

          {hmacEnabled && (
            <section>
              <ToolLabel htmlFor="hash-hmac-key">HMAC Key</ToolLabel>
              <Input
                id="hash-hmac-key"
                type="password"
                value={hmacKey}
                onChange={(e) => setHmacKey(e.target.value)}
                placeholder="Enter secret key..."
                aria-label="HMAC secret key"
                autoComplete="off"
                className="h-9 font-mono"
                spellCheck={false}
              />
            </section>
          )}
        </ToolBody>

        {hashes ? (
          <TooltipProvider>
            <div className="border-t border-border">
              <ToolFieldHeader label="Hash Results" className="mb-0 px-4 py-3">
                <CopyButton disabled={isProcessing} text={allHashesText} />
              </ToolFieldHeader>
              <div className="divide-y divide-border">
                {hashAlgorithms.map((alg) => (
                  <div key={alg} className="flex items-start gap-4 px-4 py-3">
                    <ToolMeta className="w-24 shrink-0 flex items-center gap-1 pt-0.5">
                      {alg}
                      {DEPRECATED_ALGORITHMS.has(alg) && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {/* A real <button>: the badge alone was a 34x16
                                span with tabIndex -1, so the tooltip was
                                unreachable by keyboard and failed the 24px
                                target minimum. The wrapper carries the hit
                                area and focus; the badge keeps the look. */}
                            <button
                              type="button"
                              aria-label={`Warning: ${alg} is insecure`}
                              className="inline-flex h-6 min-w-6 items-center justify-center rounded px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Badge
                                variant="outline"
                                aria-hidden="true"
                                className="h-5 px-1.5 text-xs text-warn-foreground border-warn"
                              >
                                Weak
                              </Badge>
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {alg} is cryptographically broken — use SHA-256+ for
                            security
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </ToolMeta>
                    <code className="flex-1 break-all font-mono text-sm leading-relaxed text-foreground">
                      {formatHash(hashes[alg])}
                    </code>
                    <CopyButton
                      disabled={isProcessing}
                      text={formatHash(hashes[alg])}
                    />
                  </div>
                ))}
              </div>
            </div>
          </TooltipProvider>
        ) : (
          <ToolEmptyState icon={faFingerprint} className="mx-4 mb-4">
            Digests appear here as you type
          </ToolEmptyState>
        )}

        {hmacEnabled && (
          <div className="border-t border-border">
            <ToolFieldHeader label="HMAC Results" className="mb-0 px-4 py-3">
              {hmacs && (
                <CopyButton disabled={isProcessing} text={allHmacText} />
              )}
            </ToolFieldHeader>

            {hmacs ? (
              <TooltipProvider>
                <div className="divide-y divide-border">
                  {hmacAlgorithms.map((alg) => (
                    <div
                      key={`hmac-${alg}`}
                      className="flex items-start gap-4 px-4 py-3"
                    >
                      <ToolMeta className="w-24 shrink-0 flex items-center gap-1 pt-0.5">
                        {alg}
                        {DEPRECATED_ALGORITHMS.has(alg) && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              {/* A real <button>: the badge alone was a 34x16
                                  span with tabIndex -1, so the tooltip was
                                  unreachable by keyboard and failed the 24px
                                  target minimum. The wrapper carries the hit
                                  area and focus; the badge keeps the look. */}
                              <button
                                type="button"
                                aria-label={`Warning: ${alg} is insecure`}
                                className="inline-flex h-6 min-w-6 items-center justify-center rounded px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Badge
                                  variant="outline"
                                  aria-hidden="true"
                                  className="h-5 px-1.5 text-xs text-warn-foreground border-warn"
                                >
                                  Weak
                                </Badge>
                              </button>
                            </TooltipTrigger>
                            <TooltipContent>
                              HMAC-{alg} uses a weak hash — prefer HMAC-SHA-256+
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </ToolMeta>
                      <code className="flex-1 break-all font-mono text-sm leading-relaxed text-foreground">
                        {formatHash(hmacs[alg])}
                      </code>
                      <CopyButton
                        disabled={isProcessing}
                        text={formatHash(hmacs[alg])}
                      />
                    </div>
                  ))}
                </div>
              </TooltipProvider>
            ) : (
              <div className="px-4 pb-4">
                <p className="text-xs text-muted-foreground">
                  Enter an HMAC key to generate keyed hashes.
                </p>
              </div>
            )}
          </div>
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Supports UTF-8, Latin-1, and Hex input encoding with
        Hex/Base64/Base64URL output. Includes MD5, SHA-1, SHA-256, SHA-512, and
        SHA3-256, plus keyed HMAC. MD5 and SHA-1 are provided for compatibility
        — use SHA-256 or stronger for security-sensitive applications. All
        processing happens locally. File upload hashing is capped at 16 MB for
        responsiveness.
      </ToolFootnote>
    </ToolPage>
  );
}
