"use client";

import { faBoxOpen } from "@fortawesome/free-solid-svg-icons/faBoxOpen";
import { faDice } from "@fortawesome/free-solid-svg-icons/faDice";
import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faLock } from "@fortawesome/free-solid-svg-icons/faLock";
import { faLockOpen } from "@fortawesome/free-solid-svg-icons/faLockOpen";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type * as React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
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
  byteCount,
  decapsulateMlKem,
  decodeMlKemInput,
  encapsulateMlKem,
  encodeMlKemKey,
  formatDurationMs,
  generateMlKem,
  inspectMlKemInput,
  MAX_ML_KEM_INPUT_CHARS,
  ML_KEM_PARAMETER_SETS,
  type MlKemInputInspection,
  type MlKemKeyEncoding,
  type MlKemKeyPair,
  type MlKemParameterSet,
  type MlKemParameterSetName,
  type MlKemValueKind,
  mlKemParameterSet,
  mlKemPrivateKeySetFor,
  wipeMlKemKeyPair,
} from "@/lib/ml-kem";
import { NOBLE_POST_QUANTUM_VERSION } from "@/lib/pqc-encoding";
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

const IMPLICIT_REJECTION =
  "ML-KEM never reports a wrong ciphertext: one that was changed, or made for another key, still decapsulates, to an unrelated secret. When testing, compare the two secrets here; in a real protocol, rely on key confirmation or authenticated decryption, never on sending the secret.";

const INPUT_LIMIT = `${(MAX_ML_KEM_INPUT_CHARS / 1024).toFixed(0)} KB`;

interface Encapsulated {
  /** Counts encapsulations, so a prefilled ciphertext has a stable identity. */
  id: number;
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
        {byteCount(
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
    if (inspection.privateKeySet) {
      // Not the size message: what matters is that a private key is here.
      return (
        <ToolHint id={id} className="text-error-foreground">
          This is the size of an {inspection.privateKeySet.name} private key,
          not a {KIND_LABELS[kind]}. Clear it: a private key belongs only in
          Decapsulate's private key field.
        </ToolHint>
      );
    }
    return (
      <ToolHint id={id} className="text-error-foreground">
        {inspection.error.message}
        {inspection.otherSet &&
          ` It is the size of an ${inspection.otherSet.name} ${KIND_LABELS[kind]}: choose ${inspection.otherSet.name.slice("ML-KEM-".length)} above.`}
      </ToolHint>
    );
  }
  const fingerprint = encodeMlKemKey(inspection.bytes, "hex");
  const ambiguity = inspection.ambiguous
    ? " Read as Base64; if you meant hex, it is too short."
    : "";
  return (
    <ToolHint id={id}>
      {kind === "secretKey"
        ? `${params.name} private key (${ENCODING_LABELS[inspection.encoding]}), checks passed. Its public key starts ${fingerprint.slice(0, 16)}… and ends …${fingerprint.slice(-16)}.`
        : `${params.name} ${KIND_LABELS[kind]} (${ENCODING_LABELS[inspection.encoding]}), ${byteCount(inspection.bytes.length)}${kind === "publicKey" ? ", checks passed" : ""}.`}
      {ambiguity}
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
  // A private key from Load sample stays out of the page until Reveal, as
  // generated private keys do in the key generator. A key the user types or
  // pastes is their own text and shows as entered.
  const [secretKeyIsSample, setSecretKeyIsSample] = useState(false);
  const [sampleKeyRevealed, setSampleKeyRevealed] = useState(false);
  // Until edited, Decapsulate offers the latest encapsulated ciphertext.
  const [cipherTextInput, setCipherTextInput] = useState<string | null>(null);
  // Edit counters identify what a result was computed from. They stand in
  // for the field text, so no extra copy of a private key is kept in state.
  const [revisions, setRevisions] = useState({ pk: 0, sk: 0, ct: 0 });
  const [encapsulated, setEncapsulated] = useState<Encapsulated | null>(null);
  const [decapsulated, setDecapsulated] = useState<Decapsulated | null>(null);
  const [revealSent, setRevealSent] = useState(false);
  const [revealReceived, setRevealReceived] = useState(false);
  const [runError, setRunError] = useState<{
    inputKey: string;
    message: string;
  } | null>(null);
  const [limitError, setLimitError] = useState<MlKemValueKind | null>(null);
  const [cipherTextRef, focusCipherText] =
    useFocusResult<HTMLTextAreaElement>();
  const [revealRef, focusReveal] = useFocusResult<HTMLButtonElement>();
  const secretKeyFieldRef = useRef<HTMLTextAreaElement>(null);
  const encapsulationCount = useRef(0);

  const params = mlKemParameterSet(paramsName);
  const isEncapsulate = mode === "encapsulate";
  const secretKeyHidden = secretKeyIsSample && !sampleKeyRevealed;

  const cipherTextText =
    cipherTextInput ??
    (encapsulated ? encodeMlKemKey(encapsulated.cipherText, encoding) : "");

  const encapsulateKey = `${paramsName}|pk${revisions.pk}`;
  const decapsulateKey = `${paramsName}|sk${revisions.sk}|${
    cipherTextInput === null && encapsulated
      ? `encapsulation${encapsulated.id}`
      : `ct${revisions.ct}`
  }`;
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

  // Leaving for another document can keep this one in the back/forward
  // cache, where unmount never runs. Wipe the secrets and drop them, and the
  // private key text, before the page is frozen, so Back shows none of them.
  // A paste still waiting on the clipboard is cancelled, so it cannot land
  // after Back, and the last announcement goes with the result it described.
  // A private key pasted into the public key or ciphertext field by
  // mistake goes too.
  const secretsRef = useRef({
    encapsulated,
    decapsulated,
    publicKeyText,
    cipherTextInput,
  });
  const cancelPastesRef = useRef(() => {});
  useEffect(() => {
    secretsRef.current = {
      encapsulated,
      decapsulated,
      publicKeyText,
      cipherTextInput,
    };
  }, [encapsulated, decapsulated, publicKeyText, cipherTextInput]);
  useEffect(() => {
    const onPageHide = () => {
      const current = secretsRef.current;
      current.encapsulated?.sharedSecret.fill(0);
      current.decapsulated?.sharedSecret.fill(0);
      cancelPastesRef.current();
      const misplacedPublic = Boolean(
        mlKemPrivateKeySetFor(current.publicKeyText),
      );
      const misplacedCipherText = Boolean(
        current.cipherTextInput &&
          mlKemPrivateKeySetFor(current.cipherTextInput),
      );
      flushSync(() => {
        announce("");
        setSecretKeyText("");
        setSecretKeyIsSample(false);
        setSampleKeyRevealed(false);
        if (misplacedPublic) setPublicKeyText("");
        if (misplacedCipherText) setCipherTextInput("");
        setEncapsulated(null);
        setDecapsulated(null);
        setRevealSent(false);
        setRevealReceived(false);
        setRunError(null);
      });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [announce]);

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

  // Every edit, typed or pasted, goes through here. Text over the limit is
  // refused whole, never truncated, and never stored.
  const edit = useCallback(
    (kind: MlKemValueKind, text: string) => {
      if (text.length > MAX_ML_KEM_INPUT_CHARS) {
        setLimitError(kind);
        return;
      }
      setLimitError(null);
      if (kind === "publicKey") setPublicKeyText(text);
      if (kind === "secretKey") {
        setSecretKeyText(text);
        setSecretKeyIsSample(false);
        setSampleKeyRevealed(false);
      }
      if (kind === "ciphertext") setCipherTextInput(text);
      const field =
        kind === "publicKey" ? "pk" : kind === "secretKey" ? "sk" : "ct";
      setRevisions((current) => ({ ...current, [field]: current[field] + 1 }));
      announce("");
    },
    [announce],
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
      encapsulationCount.current += 1;
      // An empty Decapsulate ciphertext field takes this new ciphertext; a
      // ciphertext the user entered is never replaced.
      setCipherTextInput((current) =>
        current !== null && !current.trim() ? null : current,
      );
      setEncapsulated({
        id: encapsulationCount.current,
        params,
        inputKey: encapsulateKey,
        ...result,
      });
      setRevealSent(false);
      focusCipherText();
      announce(
        `Encapsulated in ${formatDurationMs(result.durationMs)}: ${byteCount(result.cipherText.length)} of ciphertext.`,
      );
    } catch (e) {
      fail(encapsulateKey, e);
    }
  }, [announce, encapsulateKey, fail, focusCipherText, params, publicKeyText]);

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
      focusReveal();
      announce(
        `Decapsulated in ${formatDurationMs(result.durationMs)}. This does not confirm the ciphertext was genuine.`,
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
    focusReveal,
    params,
    secretKeyText,
  ]);

  const run = isEncapsulate ? encapsulate : decapsulate;
  useRunShortcut(run);

  // A test key pair in both key fields, so the tool can be tried end to end.
  // Results from the previous pair go, so its ciphertext is not offered to
  // the new private key. A ciphertext the user typed or pasted stays.
  const loadSample = useCallback(() => {
    let keyPair: MlKemKeyPair | undefined;
    try {
      keyPair = generateMlKem(params).keyPair;
      edit("publicKey", encodeMlKemKey(keyPair.publicKey, encoding));
      edit("secretKey", encodeMlKemKey(keyPair.secretKey, encoding));
      setSecretKeyIsSample(true);
      setSampleKeyRevealed(false);
      setEncapsulated(null);
      setDecapsulated(null);
      setRunError(null);
      announce(
        `New ${params.name} test key pair loaded. The private key is hidden until you reveal it.`,
      );
    } catch (e) {
      fail(inputKey, e);
    } finally {
      if (keyPair) wipeMlKemKeyPair(keyPair);
    }
  }, [announce, edit, encoding, fail, inputKey, params]);

  const clearPublicKey = useCallback(() => {
    edit("publicKey", "");
    setEncapsulated(null);
    setRunError(null);
  }, [edit]);
  const clearSecretKey = useCallback(() => {
    edit("secretKey", "");
    setDecapsulated(null);
    setRunError(null);
    // A hidden sample key has no field to return to until this render
    // brings the empty one back.
    requestAnimationFrame(() => secretKeyFieldRef.current?.focus());
  }, [edit]);
  const clearCipherText = useCallback(() => {
    edit("ciphertext", "");
    setDecapsulated(null);
    setRunError(null);
  }, [edit]);

  const pastePublic = useGuardedPaste(publicKeyText, (text) =>
    edit("publicKey", text),
  );
  const pasteSecret = useGuardedPaste(secretKeyText, (text) =>
    edit("secretKey", text),
  );
  const pasteCipherText = useGuardedPaste(cipherTextText, (text) =>
    edit("ciphertext", text),
  );
  const pasteError =
    pastePublic.pasteError ||
    pasteSecret.pasteError ||
    pasteCipherText.pasteError;

  // A paste still waiting on the clipboard must not land in a field that
  // has been switched out of view, such as a hidden private key.
  const cancelPastes = useCallback(() => {
    pastePublic.cancel();
    pasteSecret.cancel();
    pasteCipherText.cancel();
  }, [pastePublic.cancel, pasteSecret.cancel, pasteCipherText.cancel]);
  useEffect(() => {
    cancelPastesRef.current = cancelPastes;
  }, [cancelPastes]);

  const changeMode = (next: Mode) => {
    cancelPastes();
    setLimitError(null);
    announce("");
    setMode(next);
  };
  const changeParams = (next: MlKemParameterSetName) => {
    cancelPastes();
    announce("");
    setParamsName(next);
  };

  const shownError =
    runError && runError.inputKey === inputKey ? runError.message : null;
  const encapsulationCurrent =
    encapsulated !== null && encapsulated.inputKey === encapsulateKey;
  const decapsulationCurrent =
    decapsulated !== null && decapsulated.inputKey === decapsulateKey;

  const sharedSecretSection = (
    which: "sent" | "received",
    revealed: boolean,
    setRevealed: (update: (current: boolean) => boolean) => void,
    text: string,
    meta: string,
    ref?: React.Ref<HTMLButtonElement>,
  ) => {
    const id = `ml-kem-shared-secret-${which}`;
    return (
      <section>
        <ToolFieldHeader
          label="Shared Secret"
          htmlFor={revealed ? id : undefined}
        >
          <ToolMeta>{meta}</ToolMeta>
          <ToolAction
            ref={ref}
            icon={revealed ? faEyeSlash : faEye}
            onClick={() => setRevealed((current) => !current)}
            aria-label={
              revealed ? "Hide shared secret" : "Reveal shared secret"
            }
          >
            {revealed ? "Hide" : "Reveal"}
          </ToolAction>
          {revealed && <CopyButton text={text} />}
        </ToolFieldHeader>
        {revealed ? (
          <Textarea
            id={id}
            name={id}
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
                  onChange={changeMode}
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
                  onChange={changeParams}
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
          {limitError && (
            <AlertBox variant="error">
              <span>
                That {KIND_LABELS[limitError]} is over {INPUT_LIMIT}, longer
                than any ML-KEM value, so it was not entered. Check what was
                copied.
              </span>
            </AlertBox>
          )}
          {shownError && (
            <AlertBox variant="error">
              <span>{shownError}</span>
            </AlertBox>
          )}
          {isEncapsulate &&
            encapsulated &&
            encapsulationCurrent &&
            !shownError && (
              <AlertBox variant="success" role="presentation">
                <span>
                  Encapsulated to an {encapsulated.params.name} public key in{" "}
                  {formatDurationMs(encapsulated.durationMs)}. Send the
                  ciphertext; keep the shared secret.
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
                name="ml-kem-public-key-input"
                value={publicKeyText}
                onChange={(e) => edit("publicKey", e.target.value)}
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
                  htmlFor={
                    secretKeyHidden ? undefined : "ml-kem-private-key-input"
                  }
                >
                  {secretKeyIsSample && (
                    <ToolAction
                      icon={sampleKeyRevealed ? faEyeSlash : faEye}
                      onClick={() =>
                        setSampleKeyRevealed((current) => !current)
                      }
                      aria-label={
                        sampleKeyRevealed
                          ? "Hide private key"
                          : "Reveal private key"
                      }
                    >
                      {sampleKeyRevealed ? "Hide" : "Reveal"}
                    </ToolAction>
                  )}
                  <InputActions
                    onPaste={pasteSecret.paste}
                    onClear={secretKeyText ? clearSecretKey : undefined}
                  />
                </ToolFieldHeader>
                {secretKeyHidden ? (
                  <ToolEmptyState icon={faEyeSlash}>
                    Sample private key loaded, hidden until you click Reveal.
                  </ToolEmptyState>
                ) : (
                  <Textarea
                    ref={secretKeyFieldRef}
                    id="ml-kem-private-key-input"
                    name="ml-kem-private-key-input"
                    value={secretKeyText}
                    onChange={(e) => edit("secretKey", e.target.value)}
                    placeholder="Your private key, as hex or Base64"
                    rows={5}
                    autoComplete="off"
                    spellCheck={false}
                    aria-describedby="ml-kem-private-key-status"
                    aria-invalid={secretKeyStatus.state === "invalid"}
                    className="max-h-80 min-h-40 font-mono break-all"
                  />
                )}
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
                  name="ml-kem-ciphertext-input"
                  value={cipherTextText}
                  onChange={(e) => edit("ciphertext", e.target.value)}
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
                    <ToolMeta>
                      {byteCount(encapsulated.cipherText.length)}
                    </ToolMeta>
                    <CopyButton
                      text={encodeMlKemKey(encapsulated.cipherText, encoding)}
                    />
                  </ToolFieldHeader>
                  {!encapsulationCurrent && (
                    <ToolOutdatedNote>
                      The public key or parameter set changed after this was
                      made. Encapsulate again to use them.
                    </ToolOutdatedNote>
                  )}
                  <Textarea
                    id="ml-kem-ciphertext-output"
                    name="ml-kem-ciphertext-output"
                    ref={cipherTextRef}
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
                  revealSent,
                  setRevealSent,
                  sentSecretText,
                  byteCount(encapsulated.sharedSecret.length),
                )}
              </>
            ) : (
              <ToolEmptyState icon={faBoxOpen}>
                Click Encapsulate to make a ciphertext and shared secret
              </ToolEmptyState>
            ))}

          {!isEncapsulate &&
            (decapsulated ? (
              <div>
                {!decapsulationCurrent && (
                  <ToolOutdatedNote>
                    The key, ciphertext or parameter set changed after this was
                    recovered. Decapsulate again to use them.
                  </ToolOutdatedNote>
                )}
                {sharedSecretSection(
                  "received",
                  revealReceived,
                  setRevealReceived,
                  receivedSecretText,
                  `${byteCount(decapsulated.sharedSecret.length)} · ${formatDurationMs(decapsulated.durationMs)}`,
                  revealRef,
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
        For testing and learning, with test keys. Uses{" "}
        <code className="font-mono">@noble/post-quantum</code>{" "}
        {NOBLE_POST_QUANTUM_VERSION}; its authors report a self-audit (of
        version 0.6.1) and no independent audit, and make no constant-time
        guarantee. Keys, ciphertexts and secrets stay in this tab. Secret bytes
        are zeroed when replaced, cleared or left; text in the fields and copies
        the browser makes cannot be.
      </ToolFootnote>
    </ToolPage>
  );
}
