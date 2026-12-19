"use client";

import { faArrowsRotate } from "@fortawesome/free-solid-svg-icons/faArrowsRotate";
import { faAtom } from "@fortawesome/free-solid-svg-icons/faAtom";
import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { SegmentedControl, ToolbarGroup } from "@/components/Toolbar";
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
  encodeMlKemKey,
  formatDurationMs,
  generateMlKem,
  ML_KEM_PARAMETER_SETS,
  type MlKemKeyEncoding,
  type MlKemKeyPair,
  type MlKemParameterSet,
  type MlKemParameterSetName,
  mlKemParameterSet,
  wipeMlKemKeyPair,
} from "@/lib/ml-kem";
import { NOBLE_POST_QUANTUM_VERSION } from "@/lib/pqc-encoding";
import { toolName } from "@/lib/tools";

const TOOL_PATH = "/tools/pqc/ml-kem-keygen";

const ENCODING_LABELS: Record<MlKemKeyEncoding, string> = {
  hex: "Hex",
  base64: "Base64",
};

const PARAMETER_SET_OPTIONS = ML_KEM_PARAMETER_SETS.map(({ name }) => ({
  value: name,
  // "512" rather than "ML-KEM-512": three full names do not fit at 375px,
  // and the group label already says ML-KEM.
  label: name.slice("ML-KEM-".length),
}));

const bytes = (n: number) => `${n.toLocaleString("en-US")} bytes`;

interface Generated {
  params: Readonly<MlKemParameterSet>;
  keyPair: MlKemKeyPair;
  durationMs: number;
}

export default function MlKemKeyGenerator() {
  const [announcement, announce] = useAnnouncer();
  const [paramsName, setParamsName] =
    useState<MlKemParameterSetName>("ML-KEM-768");
  const [encoding, setEncoding] = useState<MlKemKeyEncoding>("hex");
  // The pair on screen keeps the parameter set it was made with, so picking
  // another set afterwards cannot relabel keys it did not make.
  const [generated, setGenerated] = useState<Generated | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultRef, focusResultOnNextRender] =
    useFocusResult<HTMLTextAreaElement>();
  const generateRef = useRef<HTMLButtonElement>(null);
  // Blob URLs holding an exported private key, until they are revoked.
  const downloads = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const selected = mlKemParameterSet(paramsName);
  const keyPair = generated?.keyPair ?? null;
  const shown = generated?.params ?? selected;
  const outdated = generated !== null && generated.params !== selected;

  // A replaced, cleared or abandoned private key is zeroed. Text copies the
  // browser made (the encoded string, the revealed field) cannot be, which
  // is why the key is only encoded once Reveal or Download asks for it.
  useEffect(() => {
    if (!keyPair) return;
    return () => wipeMlKemKeyPair(keyPair);
  }, [keyPair]);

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
  // announcement of them, before the page is frozen, synchronously, so Back
  // shows an empty tool.
  const generatedRef = useRef(generated);
  useEffect(() => {
    generatedRef.current = generated;
  }, [generated]);
  useEffect(() => {
    const onPageHide = () => {
      const current = generatedRef.current;
      if (current) wipeMlKemKeyPair(current.keyPair);
      revokeDownloads();
      flushSync(() => {
        announce("");
        setGenerated(null);
        setRevealed(false);
      });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [announce, revokeDownloads]);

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
    revokeDownloads();
    try {
      const generation = generateMlKem(selected);
      setGenerated({ params: selected, ...generation });
      setRevealed(false);
      focusResultOnNextRender();
      announce(
        `${selected.name} key pair generated in ${formatDurationMs(generation.durationMs)}.`,
      );
    } catch (e) {
      setGenerated(null);
      announce("");
      setError(
        e instanceof Error ? e.message : "Failed to generate a key pair.",
      );
    }
  }, [announce, focusResultOnNextRender, revokeDownloads, selected]);

  useRunShortcut(generate);

  const clear = useCallback(() => {
    revokeDownloads();
    setGenerated(null);
    setRevealed(false);
    setError(null);
    announce("");
    // The button goes with the keys; continue where a new pair starts.
    requestAnimationFrame(() => generateRef.current?.focus());
  }, [announce, revokeDownloads]);

  const downloadSecretKey = useCallback(() => {
    if (!generated) return;
    const text = `${encodeMlKemKey(generated.keyPair.secretKey, encoding)}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${generated.params.name.toLowerCase()}-private-key-${encoding}.txt`;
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

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(TOOL_PATH)}
        description="Generate an ML-KEM-512, ML-KEM-768 or ML-KEM-1024 (FIPS 203) post-quantum key pair in your browser"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="ML-KEM">
              <SegmentedControl
                value={paramsName}
                onChange={setParamsName}
                ariaLabel="ML-KEM parameter set"
                options={PARAMETER_SET_OPTIONS}
              />
            </ToolbarGroup>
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
                {generated.params.name} key pair generated in{" "}
                {formatDurationMs(generated.durationMs)}. Sizes checked:{" "}
                {bytes(generated.params.publicKeyBytes)} public,{" "}
                {bytes(generated.params.secretKeyBytes)} private.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <ToolActions
            hint={`NIST security category ${selected.securityCategory}. Each pair starts from 64 fresh random bytes from crypto.getRandomValues.`}
          >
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
          </ToolActions>

          {keyPair ? (
            <>
              <section>
                <ToolFieldHeader
                  label={`${shown.name} Public Key`}
                  htmlFor="ml-kem-public-key"
                >
                  <ToolMeta>
                    Encapsulation key · {bytes(keyPair.publicKey.length)}
                  </ToolMeta>
                  <ToolAction icon={faXmark} onClick={clear}>
                    Clear both
                  </ToolAction>
                  <CopyButton text={publicKeyText} />
                </ToolFieldHeader>
                {outdated && (
                  <ToolOutdatedNote>
                    The parameter set changed after this pair was generated.
                    Generate again to make an {selected.name} pair.
                  </ToolOutdatedNote>
                )}
                <Textarea
                  id="ml-kem-public-key"
                  name="ml-kem-public-key"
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
                  label={`${shown.name} Private Key`}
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
                    name="ml-kem-private-key"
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
              Click Generate to create an {selected.name} key pair
            </ToolEmptyState>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        For testing and learning. Keys are raw FIPS 203 bytes from{" "}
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
