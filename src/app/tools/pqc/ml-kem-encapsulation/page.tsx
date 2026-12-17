"use client";

import { faBoxOpen } from "@fortawesome/free-solid-svg-icons/faBoxOpen";
import { faDice } from "@fortawesome/free-solid-svg-icons/faDice";
import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faLock } from "@fortawesome/free-solid-svg-icons/faLock";
import { faLockOpen } from "@fortawesome/free-solid-svg-icons/faLockOpen";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { SegmentedControl, ToolbarGroup } from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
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
  ToolHint,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import {
  decapsulateMlKem,
  decodeMlKemInput,
  encapsulateMlKem,
  encodeMlKemKey,
  formatDurationMs,
  generateMlKem,
  inspectMlKemInput,
  ML_KEM_PARAMETER_SETS,
  type MlKemInputInspection,
  type MlKemKeyEncoding,
  type MlKemParameterSet,
  type MlKemParameterSetName,
  type MlKemValueKind,
  mlKemParameterSet,
  wipeMlKemKeyPair,
} from "@/lib/ml-kem";
import { toolName } from "@/lib/tools";

const TOOL_PATH = "/tools/pqc/ml-kem-encapsulation";

type Mode = "encapsulate" | "decapsulate";

const PARAMETER_SET_OPTIONS = ML_KEM_PARAMETER_SETS.map(({ name }) => ({
  value: name,
  label: name.slice("ML-KEM-".length),
}));

const ENCODING_LABELS: Record<MlKemKeyEncoding, string> = {
  hex: "Hex",
  base64: "Base64",
};

const KIND_LABELS: Record<MlKemValueKind, string> = {
  publicKey: "public key",
  secretKey: "private key",
  ciphertext: "ciphertext",
};

const bytes = (n: number) => `${n.toLocaleString("en-US")} bytes`;

const IMPLICIT_REJECTION =
  "ML-KEM never reports a wrong ciphertext: one that was changed, or made for another key, still decapsulates, to an unrelated secret. Only comparing secrets with the sender shows that you agree.";

interface Encapsulated {
  params: Readonly<MlKemParameterSet>;
  /** The inputs it was computed from, to tell when it has gone stale. */
  inputKey: string;
  cipherText: Uint8Array;
  sharedSecret: Uint8Array;
  durationMs: number;
}

interface Decapsulated {
  params: Readonly<MlKemParameterSet>;
  inputKey: string;
  sharedSecret: Uint8Array;
  durationMs: number;
}

/** The line under a key or ciphertext field saying what it holds. */
function InputStatus({
  id,
  params,
  kind,
  inspection,
}: {
  id: string;
  params: MlKemParameterSet;
  kind: MlKemValueKind;
  inspection: MlKemInputInspection;
}) {
  if (inspection.state === "empty") {
    return (
      <ToolHint id={id}>
        An {params.name} {KIND_LABELS[kind]}:{" "}
        {bytes(
          kind === "publicKey"
            ? params.publicKeyBytes
            : kind === "secretKey"
              ? params.secretKeyBytes
              : params.ciphertextBytes,
        )}{" "}
        as hex or Base64.
      </ToolHint>
    );
  }
  if (inspection.state === "invalid") {
    return (
      <ToolHint id={id} className="text-error-foreground">
        {inspection.error.message}
        {inspection.otherSet &&
          ` It is the size of an ${inspection.otherSet.name} ${KIND_LABELS[kind]}: choose ${inspection.otherSet.name.slice("ML-KEM-".length)} above.`}
      </ToolHint>
    );
  }
  const fingerprint = encodeMlKemKey(inspection.bytes, "hex");
  return (
    <ToolHint id={id}>
      {kind === "secretKey"
        ? `${params.name} private key (${ENCODING_LABELS[inspection.encoding]}), checks passed. Its public key starts ${fingerprint.slice(0, 16)}… and ends …${fingerprint.slice(-16)}.`
        : `${params.name} ${KIND_LABELS[kind]} (${ENCODING_LABELS[inspection.encoding]}), ${bytes(inspection.bytes.length)}${kind === "publicKey" ? ", checks passed" : ""}.`}
    </ToolHint>
  );
}

export default function MlKemEncapsulationPage() {
  const [announcement, announce] = useAnnouncer();
  const [mode, setMode] = useState<Mode>("encapsulate");
  const [paramsName, setParamsName] =
    useState<MlKemParameterSetName>("ML-KEM-768");
  const [encoding, setEncoding] = useState<MlKemKeyEncoding>("hex");
  const [publicKeyText, setPublicKeyText] = useState("");
  const [secretKeyText, setSecretKeyText] = useState("");
  // Until edited, Decapsulate offers the latest encapsulated ciphertext.
  const [cipherTextInput, setCipherTextInput] = useState<string | null>(null);
  const [encapsulated, setEncapsulated] = useState<Encapsulated | null>(null);
  const [decapsulated, setDecapsulated] = useState<Decapsulated | null>(null);
  const [revealSent, setRevealSent] = useState(false);
  const [revealReceived, setRevealReceived] = useState(false);
  const [runError, setRunError] = useState<{
    inputKey: string;
    message: string;
  } | null>(null);
  const [resultRef, focusResultOnNextRender] = useFocusResult<HTMLElement>();

  const params = mlKemParameterSet(paramsName);
  const isEncapsulate = mode === "encapsulate";

  const cipherTextText =
    cipherTextInput ??
    (encapsulated ? encodeMlKemKey(encapsulated.cipherText, encoding) : "");

  const encapsulateKey = JSON.stringify([paramsName, publicKeyText]);
  const decapsulateKey = JSON.stringify([
    paramsName,
    secretKeyText,
    cipherTextText,
  ]);
  const inputKey = isEncapsulate ? encapsulateKey : decapsulateKey;

  // Secrets are zeroed when replaced, cleared or left behind.
  useEffect(() => {
    if (!encapsulated) return;
    return () => {
      encapsulated.sharedSecret.fill(0);
    };
  }, [encapsulated]);
  useEffect(() => {
    if (!decapsulated) return;
    return () => {
      decapsulated.sharedSecret.fill(0);
    };
  }, [decapsulated]);

  const publicKeyStatus = useMemo(
    () => inspectMlKemInput(params, "publicKey", publicKeyText),
    [params, publicKeyText],
  );
  const secretKeyStatus = useMemo(
    () => inspectMlKemInput(params, "secretKey", secretKeyText),
    [params, secretKeyText],
  );
  const cipherTextStatus = useMemo(
    () => inspectMlKemInput(params, "ciphertext", cipherTextText),
    [params, cipherTextText],
  );

  const sentSecretText = useMemo(
    () =>
      encapsulated && revealSent
        ? encodeMlKemKey(encapsulated.sharedSecret, encoding)
        : "",
    [encapsulated, revealSent, encoding],
  );
  const receivedSecretText = useMemo(
    () =>
      decapsulated && revealReceived
        ? encodeMlKemKey(decapsulated.sharedSecret, encoding)
        : "",
    [decapsulated, revealReceived, encoding],
  );

  const fail = useCallback(
    (key: string, e: unknown) => {
      announce("");
      setRunError({
        inputKey: key,
        message: e instanceof Error ? e.message : "The operation failed.",
      });
    },
    [announce],
  );

  const encapsulate = useCallback(() => {
    setRunError(null);
    try {
      if (!publicKeyText.trim()) throw new Error("Paste a public key first.");
      const { bytes: publicKey } = decodeMlKemInput(
        params,
        "publicKey",
        publicKeyText,
      );
      const result = encapsulateMlKem(params, publicKey);
      setEncapsulated({ params, inputKey: encapsulateKey, ...result });
      setRevealSent(false);
      focusResultOnNextRender();
      announce(
        `Encapsulated in ${formatDurationMs(result.durationMs)}: ${bytes(result.cipherText.length)} of ciphertext.`,
      );
    } catch (e) {
      fail(encapsulateKey, e);
    }
  }, [
    announce,
    encapsulateKey,
    fail,
    focusResultOnNextRender,
    params,
    publicKeyText,
  ]);

  const decapsulate = useCallback(() => {
    setRunError(null);
    let secretKey: Uint8Array | undefined;
    try {
      if (!secretKeyText.trim()) throw new Error("Paste a private key first.");
      if (!cipherTextText.trim()) throw new Error("Paste a ciphertext first.");
      const { bytes: cipherText } = decodeMlKemInput(
        params,
        "ciphertext",
        cipherTextText,
      );
      secretKey = decodeMlKemInput(params, "secretKey", secretKeyText).bytes;
      const result = decapsulateMlKem(params, cipherText, secretKey);
      setDecapsulated({ params, inputKey: decapsulateKey, ...result });
      setRevealReceived(false);
      focusResultOnNextRender();
      announce(
        `Decapsulated in ${formatDurationMs(result.durationMs)}. Compare the secret with the sender's.`,
      );
    } catch (e) {
      fail(decapsulateKey, e);
    } finally {
      secretKey?.fill(0);
    }
  }, [
    announce,
    cipherTextText,
    decapsulateKey,
    fail,
    focusResultOnNextRender,
    params,
    secretKeyText,
  ]);

  const run = isEncapsulate ? encapsulate : decapsulate;
  useRunShortcut(run);

  // A test key pair in both key fields, so the tool can be tried end to end.
  const loadSample = useCallback(() => {
    const { keyPair } = generateMlKem(params);
    setPublicKeyText(encodeMlKemKey(keyPair.publicKey, encoding));
    setSecretKeyText(encodeMlKemKey(keyPair.secretKey, encoding));
    wipeMlKemKeyPair(keyPair);
    setRunError(null);
    announce(`New ${params.name} test key pair loaded into both key fields.`);
  }, [announce, encoding, params]);

  const clearPublicKey = useCallback(() => {
    setPublicKeyText("");
    setEncapsulated(null);
    setRunError(null);
  }, []);
  const clearSecretKey = useCallback(() => {
    setSecretKeyText("");
    setDecapsulated(null);
    setRunError(null);
  }, []);
  const clearCipherText = useCallback(() => {
    setCipherTextInput("");
    setDecapsulated(null);
    setRunError(null);
  }, []);

  const pastePublic = useGuardedPaste(publicKeyText, (text) => {
    setPublicKeyText(text);
  });
  const pasteSecret = useGuardedPaste(secretKeyText, (text) => {
    setSecretKeyText(text);
  });
  const pasteCipherText = useGuardedPaste(cipherTextText, (text) => {
    setCipherTextInput(text);
  });
  const pasteError =
    pastePublic.pasteError ||
    pasteSecret.pasteError ||
    pasteCipherText.pasteError;

  const shownError =
    runError && runError.inputKey === inputKey ? runError.message : null;
  const encapsulationOutdated =
    encapsulated !== null && encapsulated.inputKey !== encapsulateKey;
  const decapsulationOutdated =
    decapsulated !== null && decapsulated.inputKey !== decapsulateKey;

  const sharedSecretSection = (
    which: "sent" | "received",
    result: Encapsulated | Decapsulated,
    revealed: boolean,
    setRevealed: (update: (current: boolean) => boolean) => void,
    text: string,
  ) => {
    const id = `ml-kem-shared-secret-${which}`;
    return (
      <section>
        <ToolFieldHeader
          label="Shared Secret"
          htmlFor={revealed ? id : undefined}
        >
          <ToolMeta>{bytes(result.sharedSecret.length)}</ToolMeta>
          <ToolAction
            icon={revealed ? faEyeSlash : faEye}
            onClick={() => setRevealed((current) => !current)}
          >
            {revealed ? "Hide" : "Reveal"}
          </ToolAction>
          {revealed && <CopyButton text={text} />}
        </ToolFieldHeader>
        {revealed ? (
          <Textarea
            id={id}
            readOnly
            value={text}
            rows={2}
            autoComplete="off"
            spellCheck={false}
            className="font-mono break-all"
          />
        ) : (
          <ToolEmptyState icon={faEyeSlash}>
            Hidden until you click Reveal.
          </ToolEmptyState>
        )}
      </section>
    );
  };

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(TOOL_PATH)}
        description="Encapsulate a shared secret to an ML-KEM public key, or decapsulate a ciphertext with the private key, in your browser"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Operation">
                <SegmentedControl
                  value={mode}
                  onChange={setMode}
                  ariaLabel="ML-KEM operation"
                  options={[
                    { value: "encapsulate", label: "Encapsulate" },
                    { value: "decapsulate", label: "Decapsulate" },
                  ]}
                />
              </ToolbarGroup>
              <ToolbarGroup label="ML-KEM">
                <SegmentedControl
                  value={paramsName}
                  onChange={setParamsName}
                  ariaLabel="ML-KEM parameter set"
                  options={PARAMETER_SET_OPTIONS}
                />
              </ToolbarGroup>
            </>
          }
        >
          <ToolbarGroup label="Output Encoding">
            <SegmentedControl
              value={encoding}
              onChange={setEncoding}
              ariaLabel="Output encoding"
              options={[
                { value: "hex", label: ENCODING_LABELS.hex },
                { value: "base64", label: ENCODING_LABELS.base64 },
              ]}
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
          {shownError && (
            <AlertBox variant="error">
              <span>{shownError}</span>
            </AlertBox>
          )}
          {isEncapsulate && encapsulated && (
            <AlertBox variant="success" role="presentation">
              <span>
                Encapsulated to an {encapsulated.params.name} public key in{" "}
                {formatDurationMs(encapsulated.durationMs)}. Send the
                ciphertext; keep the shared secret.
              </span>
            </AlertBox>
          )}
          {!isEncapsulate && decapsulated && (
            <AlertBox variant="success" role="presentation">
              <span>
                Decapsulated in {formatDurationMs(decapsulated.durationMs)}.
                This does not show the ciphertext was genuine: compare the
                secret with the sender&apos;s.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          {isEncapsulate ? (
            <section>
              <ToolFieldHeader
                label="Public Key to Encapsulate To"
                htmlFor="ml-kem-public-key-input"
              >
                <InputActions
                  onPaste={pastePublic.paste}
                  onClear={publicKeyText ? clearPublicKey : undefined}
                />
              </ToolFieldHeader>
              <Textarea
                id="ml-kem-public-key-input"
                value={publicKeyText}
                onChange={(e) => setPublicKeyText(e.target.value)}
                placeholder="The recipient's public key, as hex or Base64"
                rows={5}
                autoComplete="off"
                spellCheck={false}
                aria-describedby="ml-kem-public-key-status"
                aria-invalid={publicKeyStatus.state === "invalid"}
                className="max-h-80 min-h-40 font-mono break-all"
              />
              <InputStatus
                id="ml-kem-public-key-status"
                params={params}
                kind="publicKey"
                inspection={publicKeyStatus}
              />
            </section>
          ) : (
            <>
              <section>
                <ToolFieldHeader
                  label="Private Key to Decapsulate With"
                  htmlFor="ml-kem-private-key-input"
                >
                  <InputActions
                    onPaste={pasteSecret.paste}
                    onClear={secretKeyText ? clearSecretKey : undefined}
                  />
                </ToolFieldHeader>
                <Textarea
                  id="ml-kem-private-key-input"
                  value={secretKeyText}
                  onChange={(e) => setSecretKeyText(e.target.value)}
                  placeholder="Your private key, as hex or Base64"
                  rows={5}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="ml-kem-private-key-status"
                  aria-invalid={secretKeyStatus.state === "invalid"}
                  className="max-h-80 min-h-40 font-mono break-all"
                />
                <InputStatus
                  id="ml-kem-private-key-status"
                  params={params}
                  kind="secretKey"
                  inspection={secretKeyStatus}
                />
              </section>
              <section>
                <ToolFieldHeader
                  label="Ciphertext to Decapsulate"
                  htmlFor="ml-kem-ciphertext-input"
                >
                  <InputActions
                    onPaste={pasteCipherText.paste}
                    onClear={cipherTextText ? clearCipherText : undefined}
                  />
                </ToolFieldHeader>
                <Textarea
                  id="ml-kem-ciphertext-input"
                  value={cipherTextText}
                  onChange={(e) => setCipherTextInput(e.target.value)}
                  placeholder="The ciphertext the sender made, as hex or Base64"
                  rows={5}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="ml-kem-ciphertext-status"
                  aria-invalid={cipherTextStatus.state === "invalid"}
                  className="max-h-80 min-h-40 font-mono break-all"
                />
                <InputStatus
                  id="ml-kem-ciphertext-status"
                  params={params}
                  kind="ciphertext"
                  inspection={cipherTextStatus}
                />
              </section>
            </>
          )}

          <ToolActions hint={isEncapsulate ? undefined : IMPLICIT_REJECTION}>
            <Button
              type="button"
              onClick={run}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={isEncapsulate ? faLock : faLockOpen}
                className="h-3 w-3"
                aria-hidden="true"
              />
              {isEncapsulate ? "Encapsulate" : "Decapsulate"}
              <RunShortcutHint />
            </Button>
            <ToolAction icon={faDice} onClick={loadSample}>
              Load sample key pair
            </ToolAction>
          </ToolActions>

          {isEncapsulate &&
            (encapsulated ? (
              <>
                <section>
                  <ToolFieldHeader
                    label={`${encapsulated.params.name} Ciphertext`}
                    htmlFor="ml-kem-ciphertext-output"
                  >
                    <ToolMeta>{bytes(encapsulated.cipherText.length)}</ToolMeta>
                    <CopyButton
                      text={encodeMlKemKey(encapsulated.cipherText, encoding)}
                    />
                  </ToolFieldHeader>
                  {encapsulationOutdated && (
                    <ToolOutdatedNote>
                      The public key or parameter set changed after this was
                      made. Encapsulate again to use them.
                    </ToolOutdatedNote>
                  )}
                  <Textarea
                    id="ml-kem-ciphertext-output"
                    ref={resultRef as React.RefObject<HTMLTextAreaElement>}
                    readOnly
                    value={encodeMlKemKey(encapsulated.cipherText, encoding)}
                    rows={5}
                    autoComplete="off"
                    spellCheck={false}
                    className="max-h-80 font-mono break-all"
                  />
                </section>
                {sharedSecretSection(
                  "sent",
                  encapsulated,
                  revealSent,
                  setRevealSent,
                  sentSecretText,
                )}
              </>
            ) : (
              <ToolEmptyState icon={faBoxOpen}>
                Click Encapsulate to make a ciphertext and shared secret
              </ToolEmptyState>
            ))}

          {!isEncapsulate &&
            (decapsulated ? (
              <div
                ref={resultRef as React.RefObject<HTMLDivElement>}
                tabIndex={-1}
                className="outline-none"
              >
                {decapsulationOutdated && (
                  <ToolOutdatedNote>
                    The key, ciphertext or parameter set changed after this was
                    recovered. Decapsulate again to use them.
                  </ToolOutdatedNote>
                )}
                {sharedSecretSection(
                  "received",
                  decapsulated,
                  revealReceived,
                  setRevealReceived,
                  receivedSecretText,
                )}
              </div>
            ) : (
              <ToolEmptyState icon={faBoxOpen}>
                Click Decapsulate to recover the shared secret
              </ToolEmptyState>
            ))}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        For testing and learning. Uses{" "}
        <code className="font-mono">@noble/post-quantum</code> 0.8.0, which is
        self-audited rather than independently audited and does not claim
        constant-time execution. Keys, ciphertexts and secrets stay in this tab;
        shared secrets are zeroed when replaced or cleared, but text the browser
        copies cannot be.
      </ToolFootnote>
    </ToolPage>
  );
}
