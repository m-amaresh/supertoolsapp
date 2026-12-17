"use client";

import { faArrowsRotate } from "@fortawesome/free-solid-svg-icons/faArrowsRotate";
import { faAtom } from "@fortawesome/free-solid-svg-icons/faAtom";
import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { SegmentedControl, ToolbarGroup } from "@/components/Toolbar";
import { RunShortcutHint } from "@/components/tool/RunShortcutHint";
import {
  ToolAction,
  ToolActions,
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
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import {
  encodeMlKemKey,
  formatDurationMs,
  generateMlKem768,
  ML_KEM_768,
  type MlKemKeyEncoding,
  type MlKemKeyPair,
  wipeMlKemKeyPair,
} from "@/lib/ml-kem";
import { toolName } from "@/lib/tools";

const TOOL_PATH = "/tools/pqc/ml-kem-keygen";

const ENCODING_LABELS: Record<MlKemKeyEncoding, string> = {
  hex: "Hex",
  base64: "Base64",
};

const bytes = (n: number) => `${n.toLocaleString("en-US")} bytes`;

export default function MlKemKeyGenerator() {
  const [announcement, announce] = useAnnouncer();
  const [encoding, setEncoding] = useState<MlKemKeyEncoding>("hex");
  const [keyPair, setKeyPair] = useState<MlKemKeyPair | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultRef, focusResultOnNextRender] =
    useFocusResult<HTMLTextAreaElement>();
  const generateRef = useRef<HTMLButtonElement>(null);
  // Blob URLs holding an exported private key, until they are revoked.
  const downloads = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // A replaced, cleared or abandoned private key is zeroed. Text copies the
  // browser made (the encoded string, the revealed field) cannot be, which
  // is why the key is only encoded once Reveal or Download asks for it.
  useEffect(() => {
    if (!keyPair) return;
    return () => wipeMlKemKeyPair(keyPair);
  }, [keyPair]);

  // A Download link is revoked shortly after the click; leaving revokes the
  // rest so no Blob URL with a private key outlives the page.
  useEffect(() => {
    const pending = downloads.current;
    return () => {
      for (const [url, timer] of pending) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      pending.clear();
    };
  }, []);

  const publicKeyText = useMemo(
    () => (keyPair ? encodeMlKemKey(keyPair.publicKey, encoding) : ""),
    [keyPair, encoding],
  );
  const secretKeyText = useMemo(
    () =>
      keyPair && revealed ? encodeMlKemKey(keyPair.secretKey, encoding) : "",
    [keyPair, revealed, encoding],
  );

  const generate = useCallback(() => {
    setError(null);
    try {
      const generation = generateMlKem768();
      setKeyPair(generation.keyPair);
      setDurationMs(generation.durationMs);
      setRevealed(false);
      focusResultOnNextRender();
      announce(
        `ML-KEM-768 key pair generated in ${formatDurationMs(generation.durationMs)}.`,
      );
    } catch (e) {
      setKeyPair(null);
      announce("");
      setError(
        e instanceof Error ? e.message : "Failed to generate a key pair.",
      );
    }
  }, [announce, focusResultOnNextRender]);

  useRunShortcut(generate);

  const clear = useCallback(() => {
    setKeyPair(null);
    setRevealed(false);
    setError(null);
    announce("");
    // The button goes with the keys; continue where a new pair starts.
    requestAnimationFrame(() => generateRef.current?.focus());
  }, [announce]);

  const downloadSecretKey = useCallback(() => {
    if (!keyPair) return;
    const text = `${encodeMlKemKey(keyPair.secretKey, encoding)}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ml-kem-768-private-key-${encoding}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    const pending = downloads.current;
    pending.set(
      url,
      setTimeout(() => {
        URL.revokeObjectURL(url);
        pending.delete(url);
      }, 1000),
    );
  }, [encoding, keyPair]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(TOOL_PATH)}
        description="Generate an ML-KEM-768 (FIPS 203) post-quantum key pair in your browser"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Key Encoding">
              <SegmentedControl
                value={encoding}
                onChange={setEncoding}
                ariaLabel="Key encoding"
                options={[
                  { value: "hex", label: ENCODING_LABELS.hex },
                  { value: "base64", label: ENCODING_LABELS.base64 },
                ]}
              />
            </ToolbarGroup>
          }
        />

        <ToolStatusStack>
          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
          {keyPair && (
            <AlertBox variant="success" role="presentation">
              <span>
                Key pair generated in {formatDurationMs(durationMs)}. Sizes
                checked: {bytes(ML_KEM_768.publicKeyBytes)} public,{" "}
                {bytes(ML_KEM_768.secretKeyBytes)} private.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <ToolActions hint="Each pair starts from 64 fresh random bytes from crypto.getRandomValues">
            <Button
              ref={generateRef}
              type="button"
              onClick={generate}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={faArrowsRotate}
                className="h-3 w-3"
                aria-hidden="true"
              />
              Generate
              <RunShortcutHint />
            </Button>
            {keyPair && (
              <ToolAction icon={faXmark} onClick={clear}>
                Clear both
              </ToolAction>
            )}
          </ToolActions>

          {keyPair ? (
            <>
              <section>
                <ToolFieldHeader label="Public Key" htmlFor="ml-kem-public-key">
                  <ToolMeta>
                    Encapsulation key · {bytes(keyPair.publicKey.length)}
                  </ToolMeta>
                  <CopyButton text={publicKeyText} />
                </ToolFieldHeader>
                <Textarea
                  id="ml-kem-public-key"
                  ref={resultRef}
                  readOnly
                  value={publicKeyText}
                  rows={6}
                  autoComplete="off"
                  spellCheck={false}
                  className="max-h-80 font-mono break-all"
                />
              </section>

              <section>
                <ToolFieldHeader
                  label="Private Key"
                  htmlFor={revealed ? "ml-kem-private-key" : undefined}
                >
                  <ToolMeta>
                    Decapsulation key · {bytes(keyPair.secretKey.length)}
                  </ToolMeta>
                  <ToolAction
                    icon={revealed ? faEyeSlash : faEye}
                    onClick={() => setRevealed((current) => !current)}
                  >
                    {revealed ? "Hide" : "Reveal"}
                  </ToolAction>
                  <ToolAction icon={faDownload} onClick={downloadSecretKey}>
                    Download
                  </ToolAction>
                </ToolFieldHeader>
                {revealed ? (
                  <Textarea
                    id="ml-kem-private-key"
                    readOnly
                    value={secretKeyText}
                    rows={6}
                    autoComplete="off"
                    spellCheck={false}
                    className="max-h-80 font-mono break-all"
                  />
                ) : (
                  <ToolEmptyState icon={faEyeSlash}>
                    Hidden until you click Reveal. Download saves it as a{" "}
                    {ENCODING_LABELS[encoding]} text file.
                  </ToolEmptyState>
                )}
              </section>
            </>
          ) : (
            <ToolEmptyState icon={faAtom}>
              Click Generate to create an ML-KEM-768 key pair
            </ToolEmptyState>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        For testing and learning. Keys are raw FIPS 203 bytes from{" "}
        <code className="font-mono">@noble/post-quantum</code> 0.8.0, which is
        self-audited rather than independently audited and does not claim
        constant-time execution. Nothing leaves your browser, but a web page
        cannot protect keys from extensions or malware: generate production keys
        where they will be used, with a vetted implementation or hardware
        module.
      </ToolFootnote>
    </ToolPage>
  );
}
