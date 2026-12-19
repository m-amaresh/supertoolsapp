"use client";

import { faArrowsRotate } from "@fortawesome/free-solid-svg-icons/faArrowsRotate";
import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faSignature } from "@fortawesome/free-solid-svg-icons/faSignature";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import { RunShortcutHint } from "@/components/tool/RunShortcutHint";
import {
  ToolAction,
  ToolActions,
  ToolEmptyState,
  ToolFieldHeader,
  ToolOutdatedNote,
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
  SIGNATURE_ALGORITHMS,
  type SignatureAlgorithm,
  type SignatureAlgorithmName,
  type SignatureFamily,
  type SignatureKeyPair,
  signatureAlgorithm,
  wipeSignatureKeyPair,
} from "@/lib/pq-signature";
import {
  byteCount,
  encodePqcBytes,
  formatDurationMs,
  NOBLE_POST_QUANTUM_VERSION,
  type PqcEncoding,
} from "@/lib/pqc-encoding";
import { toolName } from "@/lib/tools";
import type { KeygenResponse } from "./keygen.worker";

const TOOL_PATH = "/tools/pqc/ml-dsa-keygen";

const ENCODING_LABELS: Record<PqcEncoding, string> = {
  hex: "Hex",
  base64: "Base64",
};

const DEFAULTS: Record<SignatureFamily, SignatureAlgorithmName> = {
  "ML-DSA": "ML-DSA-65",
  "SLH-DSA": "SLH-DSA-SHA2-128s",
};

const ML_DSA_OPTIONS = SIGNATURE_ALGORITHMS.filter(
  (a) => a.family === "ML-DSA",
).map(({ name }) => ({ value: name, label: name.slice("ML-DSA-".length) }));

const SLH_DSA_OPTIONS = SIGNATURE_ALGORITHMS.filter(
  (a) => a.family === "SLH-DSA",
).map(({ name, variant }) => ({
  value: name,
  label: `${name.slice("SLH-DSA-".length)} · ${variant === "small" ? "small signatures" : "fast signing"}`,
}));

interface Generated {
  algorithm: Readonly<SignatureAlgorithm>;
  keyPair: SignatureKeyPair;
  durationMs: number;
}

export default function SignatureKeyGenerator() {
  const [announcement, announce] = useAnnouncer();
  const [algorithmName, setAlgorithmName] =
    useState<SignatureAlgorithmName>("ML-DSA-65");
  const [encoding, setEncoding] = useState<PqcEncoding>("hex");
  // The pair on screen keeps the algorithm it was made with, so picking
  // another one afterwards cannot relabel keys it did not make.
  const [generated, setGenerated] = useState<Generated | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultRef, focusResultOnNextRender] =
    useFocusResult<HTMLTextAreaElement>();
  const generateRef = useRef<HTMLButtonElement>(null);
  // The worker of the request in flight, if any; one per request.
  const workerRef = useRef<Worker | null>(null);
  // Blob URLs holding an exported private key, until they are revoked.
  const downloads = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const selected = signatureAlgorithm(algorithmName);
  const keyPair = generated?.keyPair ?? null;
  const shown = generated?.algorithm ?? selected;
  const outdated = generated !== null && generated.algorithm !== selected;

  // A replaced, cleared or abandoned private key is zeroed.
  useEffect(() => {
    if (!keyPair) return;
    return () => wipeSignatureKeyPair(keyPair);
  }, [keyPair]);

  // Stop a request in flight: its answer is no longer wanted.
  const cancelGeneration = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setGenerating(false);
  }, []);
  useEffect(() => cancelGeneration, [cancelGeneration]);

  // A Download link is revoked shortly after the click, and at once on
  // Clear both, a new pair or leaving, so no Blob URL holding a private key
  // outlives the key on screen.
  const revokeDownloads = useCallback(() => {
    const pending = downloads.current;
    for (const [url, timer] of pending) {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
    }
    pending.clear();
  }, []);
  useEffect(() => revokeDownloads, [revokeDownloads]);

  // Leaving for another document can keep this one in the back/forward
  // cache, where unmount never runs. Wipe and drop the keys, and the
  // announcement of them, before the page is frozen.
  const generatedRef = useRef(generated);
  useEffect(() => {
    generatedRef.current = generated;
  }, [generated]);
  useEffect(() => {
    const onPageHide = () => {
      const current = generatedRef.current;
      if (current) wipeSignatureKeyPair(current.keyPair);
      revokeDownloads();
      cancelGeneration();
      flushSync(() => {
        announce("");
        setGenerated(null);
        setRevealed(false);
      });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [announce, cancelGeneration, revokeDownloads]);

  const publicKeyText = useMemo(
    () => (keyPair ? encodePqcBytes(keyPair.publicKey, encoding) : ""),
    [keyPair, encoding],
  );
  const secretKeyText = useMemo(
    () =>
      keyPair && revealed ? encodePqcBytes(keyPair.secretKey, encoding) : "",
    [keyPair, revealed, encoding],
  );

  const generate = useCallback(() => {
    cancelGeneration();
    revokeDownloads();
    setError(null);
    setGenerating(true);
    const algorithm = selected;
    const failed = () => {
      announce("");
      setError("Key generation failed to start in this browser.");
    };
    // Construction itself can throw (a blocked or unsupported worker),
    // before any error handler exists.
    let worker: Worker;
    try {
      worker = new Worker(new URL("./keygen.worker.ts", import.meta.url));
    } catch {
      setGenerating(false);
      failed();
      return;
    }
    workerRef.current = worker;
    const finish = () => {
      worker.terminate();
      if (workerRef.current === worker) {
        workerRef.current = null;
        setGenerating(false);
      }
    };
    worker.onmessage = (event: MessageEvent<KeygenResponse>) => {
      const answer = event.data;
      // An answer for a request that was replaced or cancelled is dropped.
      if (workerRef.current !== worker) {
        if (answer.ok) answer.secretKey.fill(0);
        worker.terminate();
        return;
      }
      finish();
      if (!answer.ok) {
        announce("");
        setGenerated(null);
        setError(answer.error);
        return;
      }
      setGenerated({
        algorithm,
        keyPair: { publicKey: answer.publicKey, secretKey: answer.secretKey },
        durationMs: answer.durationMs,
      });
      setRevealed(false);
      focusResultOnNextRender();
      announce(
        `${algorithm.name} key pair generated in ${formatDurationMs(answer.durationMs)}.`,
      );
    };
    worker.onerror = () => {
      if (workerRef.current !== worker) return;
      finish();
      failed();
    };
    try {
      worker.postMessage({ algorithm: algorithm.name });
    } catch {
      finish();
      failed();
    }
  }, [
    announce,
    cancelGeneration,
    focusResultOnNextRender,
    revokeDownloads,
    selected,
  ]);

  useRunShortcut(generate);

  const changeAlgorithm = (name: SignatureAlgorithmName) => {
    // A pair for the old choice may still be on its way: drop it.
    cancelGeneration();
    setAlgorithmName(name);
  };
  const changeFamily = (family: SignatureFamily) => {
    if (signatureAlgorithm(algorithmName).family !== family) {
      changeAlgorithm(DEFAULTS[family]);
    }
  };

  const clear = useCallback(() => {
    cancelGeneration();
    revokeDownloads();
    setGenerated(null);
    setRevealed(false);
    setError(null);
    announce("");
    // The button goes with the keys; continue where a new pair starts.
    requestAnimationFrame(() => generateRef.current?.focus());
  }, [announce, cancelGeneration, revokeDownloads]);

  const downloadSecretKey = useCallback(() => {
    if (!generated) return;
    const text = `${encodePqcBytes(generated.keyPair.secretKey, encoding)}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${generated.algorithm.name.toLowerCase()}-private-key-${encoding}.txt`;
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
  }, [encoding, generated]);

  const hint =
    selected.family === "ML-DSA"
      ? `FIPS 204, NIST security category ${selected.securityCategory}. Signatures are ${byteCount(selected.signatureBytes)}.`
      : `FIPS 205, NIST security category ${selected.securityCategory}. Signatures are ${byteCount(selected.signatureBytes)}${selected.variant === "small" ? "; small sets take a moment to generate and to sign" : ""}.`;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(TOOL_PATH)}
        description="Generate ML-DSA (FIPS 204) or SLH-DSA (FIPS 205) post-quantum signature key pairs in your browser"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Algorithm">
                <SegmentedControl
                  value={selected.family}
                  onChange={changeFamily}
                  ariaLabel="Signature algorithm"
                  options={[
                    { value: "ML-DSA", label: "ML-DSA" },
                    { value: "SLH-DSA", label: "SLH-DSA" },
                  ]}
                />
              </ToolbarGroup>
              {selected.family === "ML-DSA" ? (
                <ToolbarGroup label="ML-DSA">
                  <SegmentedControl
                    value={algorithmName}
                    onChange={changeAlgorithm}
                    ariaLabel="ML-DSA parameter set"
                    options={ML_DSA_OPTIONS}
                  />
                </ToolbarGroup>
              ) : (
                <ToolbarGroup label="SLH-DSA" htmlFor="sig-keygen-slh-set">
                  <ToolbarSelect
                    id="sig-keygen-slh-set"
                    value={algorithmName}
                    onChange={(value) =>
                      changeAlgorithm(value as SignatureAlgorithmName)
                    }
                    options={SLH_DSA_OPTIONS}
                  />
                </ToolbarGroup>
              )}
            </>
          }
        >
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
        </ToolOptionsBar>

        <ToolStatusStack>
          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
          {generated && (
            <AlertBox variant="success" role="presentation">
              <span>
                {generated.algorithm.name} key pair generated in{" "}
                {formatDurationMs(generated.durationMs)}. Sizes checked:{" "}
                {byteCount(generated.algorithm.publicKeyBytes)} public,{" "}
                {byteCount(generated.algorithm.secretKeyBytes)} private.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <ToolActions hint={hint}>
            <Button
              ref={generateRef}
              type="button"
              onClick={generate}
              aria-busy={generating}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={faArrowsRotate}
                className="h-3 w-3"
                aria-hidden="true"
              />
              {generating ? "Generating…" : "Generate"}
              <RunShortcutHint />
            </Button>
          </ToolActions>

          {keyPair ? (
            <>
              <section>
                <ToolFieldHeader
                  label={`${shown.name} Public Key`}
                  htmlFor="sig-public-key"
                >
                  <ToolMeta>
                    Verification key · {byteCount(keyPair.publicKey.length)}
                  </ToolMeta>
                  <ToolAction icon={faXmark} onClick={clear}>
                    Clear both
                  </ToolAction>
                  <CopyButton text={publicKeyText} />
                </ToolFieldHeader>
                {outdated && (
                  <ToolOutdatedNote>
                    The algorithm changed after this pair was generated.
                    Generate again to make an {selected.name} pair.
                  </ToolOutdatedNote>
                )}
                <Textarea
                  id="sig-public-key"
                  name="sig-public-key"
                  ref={resultRef}
                  readOnly
                  value={publicKeyText}
                  rows={keyPair.publicKey.length > 256 ? 6 : 2}
                  autoComplete="off"
                  spellCheck={false}
                  className="max-h-80 font-mono break-all"
                />
              </section>

              <section>
                <ToolFieldHeader
                  label={`${shown.name} Private Key`}
                  htmlFor={revealed ? "sig-private-key" : undefined}
                >
                  <ToolMeta>
                    Signing key · {byteCount(keyPair.secretKey.length)}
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
                    id="sig-private-key"
                    name="sig-private-key"
                    readOnly
                    value={secretKeyText}
                    rows={keyPair.secretKey.length > 256 ? 6 : 2}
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
            <ToolEmptyState icon={faSignature}>
              Click Generate to create an {selected.name} key pair
            </ToolEmptyState>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        For testing and learning. Keys are raw FIPS 204 or FIPS 205 bytes from{" "}
        <code className="font-mono">@noble/post-quantum</code>{" "}
        {NOBLE_POST_QUANTUM_VERSION}. Its authors report a self-audit (of
        version 0.6.1) and no independent audit, and make no constant-time
        guarantee. Nothing leaves your browser, but a web page cannot protect
        keys from extensions or malware: generate production keys where they
        will be used, with a vetted implementation or hardware module.
      </ToolFootnote>
    </ToolPage>
  );
}
