"use client";

import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faLockOpen } from "@fortawesome/free-solid-svg-icons/faLockOpen";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { PdfFileField } from "@/components/tool/PdfFileField";
import { ToolActions, ToolDownload } from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLabel,
  ToolLiveRegion,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePdfResult } from "@/hooks/usePdfResult";
import { useFocusResult } from "@/hooks/useRunShortcut";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import {
  describeEncryption,
  formatBytes,
  interpretWorkerResponse,
  type PdfEncryptionInfo,
  type PdfUnlockWorkerRequest,
  type PdfUnlockWorkerResponse,
  unlockedFileName,
  validateRequest,
  validateRequestMetadata,
} from "@/lib/pdf-unlock";
import { toolName } from "@/lib/tools";

const WORKER_URL = "/pdf/qpdf-worker.js";

interface UnlockedResult {
  url: string;
  name: string;
  size: number;
  encryption: PdfEncryptionInfo | null;
  /** Non-fatal qpdf warnings, e.g. a repaired cross-reference table. */
  warnings: string[];
}

export default function PdfUnlockTool() {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const output = usePdfResult<UnlockedResult>();
  const { isWorking, error, errorDetail, result, resultRef } = output;
  /** Drops the result and stops a run in flight, worker included. */
  const resetOutput = output.reset;

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();
  const passwordInputRef = useRef<HTMLInputElement>(null);

  // Move focus only on selection, not on Clear.
  useEffect(() => {
    if (file) passwordInputRef.current?.focus();
  }, [file]);

  const selectFile = useCallback(
    (next: File | null) => {
      setFile(next);
      resetOutput();
    },
    [resetOutput],
  );

  const handleClear = useCallback(() => {
    selectFile(null);
    setPassword("");
    setShowPassword(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [selectFile]);

  // Back can show this page as it was left, so the password and the unlocked
  // PDF go first, and a run in flight stops. The chosen file, still locked,
  // stays.
  useWipeOnPageHide(() => {
    resetOutput();
    setPassword("");
    setShowPassword(false);
  });

  const handlePasswordChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      setPassword(event.target.value);
      resetOutput();
    },
    [resetOutput],
  );

  /** The visible button opens the hidden input so keyboard users can reach it. */
  const handleUnlock = useCallback(async () => {
    if (!file || isWorking) return;

    const run = output.begin();

    // Reject oversized files before allocating their bytes.
    const tooBig = validateRequestMetadata(file.size, password.length);
    if (tooBig) return run.fail(tooBig.message);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());

      // Ignore a read completed after an input change or unmount.
      if (!run.isCurrent()) return;

      const invalid = validateRequest(bytes, password);
      if (invalid) return run.fail(invalid.message);

      // A fresh worker drops its WASM memory after each run. Its /pdf/ URL
      // confines the required CSP relaxation to that path.
      // qpdf's UMD bundle requires a classic worker. Superseding the run
      // (an edit, Clear, another run or leaving) terminates it.
      const worker = new Worker(WORKER_URL);
      run.setCancel(() => worker.terminate());

      worker.onmessage = (event: MessageEvent<PdfUnlockWorkerResponse>) => {
        worker.terminate();
        const outcome = interpretWorkerResponse(event.data);
        if (!outcome.ok) return run.fail(outcome.message, outcome.detail);
        // The result occupies the whole transferred buffer; no copy is needed.
        run.succeed(
          new Blob([outcome.bytes.buffer as ArrayBuffer], {
            type: "application/pdf",
          }),
          (url, size) => ({
            url,
            name: unlockedFileName(file.name),
            size,
            encryption: outcome.encryption,
            warnings: outcome.warnings,
          }),
        );
      };

      worker.onerror = (event) => {
        event.preventDefault();
        worker.terminate();
        run.fail(
          "The PDF engine failed to load. Reload the page and try again.",
        );
      };

      const buffer = bytes.buffer as ArrayBuffer;
      worker.postMessage(
        { bytes: buffer, password } satisfies PdfUnlockWorkerRequest,
        [buffer],
      );
    } catch (e) {
      run.fail(e instanceof Error ? e.message : "Could not read that file.");
    }
  }, [file, isWorking, output, password]);

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void handleUnlock();
    },
    [handleUnlock],
  );

  // Single spoken summary of the operation. The visible alerts below are marked
  // `role="presentation"` so this is the only thing announced — otherwise the
  // same message would be read twice.
  let liveMessage = "";
  if (isWorking) {
    liveMessage = "Unlocking PDF, please wait.";
  } else if (error) {
    liveMessage = `Unlock failed. ${error}`;
  } else if (result) {
    liveMessage = `PDF unlocked. ${describeEncryption(result.encryption)} encryption removed. ${result.name} is ready to download.${
      result.warnings.length > 0
        ? ` ${result.warnings.length} repair warning${result.warnings.length === 1 ? "" : "s"} — the original file was structurally damaged.`
        : ""
    }`;
  }

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/unlock")}
        description="Remove the password from a PDF you can already open. The file is decrypted in your browser and never uploaded."
      />

      <ToolCard>
        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {error && (
            <AlertBox variant="error" role="presentation">
              <span>{error}</span>
              {errorDetail && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-sm">
                    Engine output
                  </summary>
                  <pre className="mt-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap">
                    {errorDetail}
                  </pre>
                </details>
              )}
            </AlertBox>
          )}

          {result && (
            <AlertBox variant="success" role="presentation">
              <span>
                Password removed — {describeEncryption(result.encryption)}{" "}
                encryption stripped. The unlocked PDF opens without a prompt.
                Document content is preserved, though the file structure and
                size may change.
              </span>
            </AlertBox>
          )}

          {result && result.warnings.length > 0 && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">
                qpdf repaired this file while unlocking it
              </span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                The unlocked PDF is usable, but the original was structurally
                damaged. Check it before relying on it.
              </span>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-muted-foreground">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          {/* An actual form: the fields appear in the order they are filled in,
              Enter submits without a key handler, and the action sits at the
              end of the flow instead of above the inputs that gate it. */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <PdfFileField
                label="Encrypted PDF"
                file={file}
                canClear={Boolean(result || error)}
                onFile={selectFile}
                onClear={handleClear}
                focusChooser={focusChooser}
                inputRef={fileInputRef}
                chooserRef={chooserRef}
              />
            </div>

            {/* The password and the action it gates share a panel, so the
                field carries the same visual weight as the drop zone above
                instead of reading as an afterthought below it. */}
            <div className="rounded-md border border-border bg-muted/25 p-4">
              <ToolLabel htmlFor="pdf-password">Password</ToolLabel>
              <div className="flex items-center gap-2">
                <Input
                  id="pdf-password"
                  ref={passwordInputRef}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={handlePasswordChange}
                  placeholder="Enter the PDF password"
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="pdf-password-hint"
                  className="h-10 bg-background font-mono"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <FontAwesomeIcon
                    icon={showPassword ? faEyeSlash : faEye}
                    className="h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                </Button>
              </div>
              <p
                id="pdf-password-hint"
                className="mt-2 text-sm leading-relaxed text-muted-foreground"
              >
                Leave this empty if the PDF opens without a prompt and only
                restricts printing or copying.
              </p>
            </div>

            <ToolActions>
              {/* Once a result exists the Download button is the thing to
                  reach for, so this steps back rather than competing with it.
                  It returns to primary as soon as the password changes, since
                  that clears the result and means another attempt. */}
              <Button
                type="submit"
                variant={result ? "outline" : "default"}
                disabled={!file || isWorking}
              >
                <FontAwesomeIcon
                  icon={faLockOpen}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {isWorking ? "Unlocking..." : "Unlock PDF"}
              </Button>
            </ToolActions>
          </form>

          {result && (
            <ToolDownload
              label="Unlocked PDF"
              href={result.url}
              name={result.name}
              meta={formatBytes(result.size)}
              linkRef={resultRef}
            />
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        <strong className="font-semibold text-foreground">
          Only remove protection from documents you own or are authorized to
          modify.
        </strong>{" "}
        This removes protection from a PDF you can already open; it does not
        recover or guess a password you do not have.
      </ToolFootnote>

      <ToolFootnote className="mt-2">
        Decryption runs locally through a WebAssembly build of qpdf — the PDF is
        read in a Web Worker on this device and no bytes are sent anywhere.
        Document content is preserved, though the internal file structure and
        size may change, since streams are recompressed as the file is
        rewritten.
      </ToolFootnote>
    </ToolPage>
  );
}
