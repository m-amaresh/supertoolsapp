"use client";

import { faArrowsRotate } from "@fortawesome/free-solid-svg-icons/faArrowsRotate";
import { faBolt } from "@fortawesome/free-solid-svg-icons/faBolt";
import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faForward } from "@fortawesome/free-solid-svg-icons/faForward";
import { faHandshake } from "@fortawesome/free-solid-svg-icons/faHandshake";
import { faKey } from "@fortawesome/free-solid-svg-icons/faKey";
import { faLock } from "@fortawesome/free-solid-svg-icons/faLock";
import { faLockOpen } from "@fortawesome/free-solid-svg-icons/faLockOpen";
import { faRotateLeft } from "@fortawesome/free-solid-svg-icons/faRotateLeft";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { ReactNode } from "react";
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
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import {
  byteCount,
  decapsulateMlKem,
  decodeMlKemInput,
  differingBytes,
  encapsulateMlKem,
  encodeMlKemKey,
  formatDurationMs,
  generateMlKem,
  MAX_ML_KEM_INPUT_CHARS,
  ML_KEM_PARAMETER_SETS,
  type MlKemKeyEncoding,
  type MlKemKeyPair,
  type MlKemParameterSetName,
  mlKemParameterSet,
  mlKemSecretsMatch,
  tamperMlKemCiphertext,
  wipeMlKemKeyPair,
} from "@/lib/ml-kem";
import { NOBLE_POST_QUANTUM_VERSION } from "@/lib/pqc-encoding";
import { randomInt } from "@/lib/random";
import { toolName } from "@/lib/tools";

const TOOL_PATH = "/tools/pqc/ml-kem-key-exchange";

const PARAMETER_SET_OPTIONS = ML_KEM_PARAMETER_SETS.map(({ name }) => ({
  value: name,
  label: name.slice("ML-KEM-".length),
}));

const ENCODING_LABELS: Record<MlKemKeyEncoding, string> = {
  hex: "Hex",
  base64: "Base64",
};

const INPUT_LIMIT = `${(MAX_ML_KEM_INPUT_CHARS / 1024).toFixed(0)} KB`;

/** Step 1: Alice's key pair. Throwaway keys, made in this tab. */
interface AliceKeys {
  keyPair: MlKemKeyPair;
  durationMs: number;
}

/** Step 2: what Bob made from Alice's public key. */
interface BobResult {
  cipherText: Uint8Array;
  sharedSecret: Uint8Array;
  durationMs: number;
}

/** Step 3: what Alice recovered from the ciphertext that reached her. */
interface AliceResult {
  sharedSecret: Uint8Array;
  durationMs: number;
  match: boolean;
}

type Step = "keys" | "encapsulate" | "decapsulate" | "done";

const STEP_BUTTON: Record<Step, { label: string; icon: typeof faKey }> = {
  keys: { label: "Generate Alice's Keys", icon: faKey },
  encapsulate: { label: "Bob Encapsulates", icon: faLock },
  decapsulate: { label: "Alice Decapsulates", icon: faLockOpen },
  done: { label: "New Exchange", icon: faArrowsRotate },
};

const verdictAnnouncement = (match: boolean) =>
  match
    ? "Alice decapsulated. The two secrets match."
    : "Alice decapsulated. The two secrets differ: the ciphertext changed on the way.";

/** A small caption naming who acts in a step. */
function StepCaption({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
      {children}
    </p>
  );
}

export default function MlKemKeyExchangePage() {
  const [announcement, announce] = useAnnouncer();
  const [paramsName, setParamsName] =
    useState<MlKemParameterSetName>("ML-KEM-768");
  const [encoding, setEncoding] = useState<MlKemKeyEncoding>("hex");
  const [aliceKeys, setAliceKeys] = useState<AliceKeys | null>(null);
  const [bob, setBob] = useState<BobResult | null>(null);
  const [aliceResult, setAliceResult] = useState<AliceResult | null>(null);
  // The ciphertext on its way to Alice. Null until edited: it is then
  // exactly what Bob sent, in the chosen encoding.
  const [wireText, setWireText] = useState<string | null>(null);
  const [revealPrivateKey, setRevealPrivateKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitError, setLimitError] = useState(false);
  const [publicKeyRef, focusPublicKey] = useFocusResult<HTMLTextAreaElement>();
  const [wireRef, focusWire] = useFocusResult<HTMLTextAreaElement>();
  const [aliceSecretRef, focusAliceSecret] =
    useFocusResult<HTMLTextAreaElement>();
  const runButtonRef = useRef<HTMLButtonElement>(null);

  const params = mlKemParameterSet(paramsName);
  const step: Step = !aliceKeys
    ? "keys"
    : !bob
      ? "encapsulate"
      : !aliceResult
        ? "decapsulate"
        : "done";

  // Secret bytes are zeroed when replaced, cleared or left behind.
  useEffect(() => {
    if (!aliceKeys) return;
    return () => wipeMlKemKeyPair(aliceKeys.keyPair);
  }, [aliceKeys]);
  useEffect(() => {
    if (!bob) return;
    return () => {
      bob.sharedSecret.fill(0);
    };
  }, [bob]);
  useEffect(() => {
    if (!aliceResult) return;
    return () => {
      aliceResult.sharedSecret.fill(0);
    };
  }, [aliceResult]);

  const resetAll = useCallback(() => {
    setAliceKeys(null);
    setBob(null);
    setAliceResult(null);
    setWireText(null);
    setRevealPrivateKey(false);
    setError(null);
    setLimitError(false);
  }, []);

  // Leaving for another document can keep this one in the back/forward
  // cache, where unmount never runs. Wipe and drop the exchange, and the
  // announcement of it, before the page is frozen.
  const stateRef = useRef({ aliceKeys, bob, aliceResult });
  useEffect(() => {
    stateRef.current = { aliceKeys, bob, aliceResult };
  }, [aliceKeys, bob, aliceResult]);
  useEffect(() => {
    const onPageHide = () => {
      const current = stateRef.current;
      if (current.aliceKeys) wipeMlKemKeyPair(current.aliceKeys.keyPair);
      current.bob?.sharedSecret.fill(0);
      current.aliceResult?.sharedSecret.fill(0);
      flushSync(() => {
        announce("");
        resetAll();
      });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [announce, resetAll]);

  const bobCipherText = useMemo(
    () => (bob ? encodeMlKemKey(bob.cipherText, encoding) : ""),
    [bob, encoding],
  );
  const shownWireText = wireText ?? bobCipherText;

  // What the ciphertext on the wire is now, compared with what Bob sent.
  const wireStatus = useMemo(():
    | { state: "empty" | "unchanged" }
    | { state: "changed"; positions: number[] }
    | { state: "invalid"; message: string } => {
    if (!bob) return { state: "empty" };
    if (wireText === null) return { state: "unchanged" };
    if (!wireText.trim()) {
      return { state: "invalid", message: "Paste or restore a ciphertext." };
    }
    try {
      const { bytes } = decodeMlKemInput(params, "ciphertext", wireText);
      const positions = differingBytes(bob.cipherText, bytes) ?? [];
      return positions.length
        ? { state: "changed", positions }
        : { state: "unchanged" };
    } catch (e) {
      return {
        state: "invalid",
        message: e instanceof Error ? e.message : "Not a ciphertext.",
      };
    }
  }, [bob, wireText, params]);

  const generateKeys = useCallback(() => {
    const generation = generateMlKem(params);
    setAliceKeys(generation);
    setBob(null);
    setAliceResult(null);
    setWireText(null);
    setRevealPrivateKey(false);
    return generation;
  }, [params]);

  const encapsulate = useCallback(
    (keys: AliceKeys) => {
      const result = encapsulateMlKem(params, keys.keyPair.publicKey);
      setBob(result);
      setAliceResult(null);
      setWireText(null);
      return result;
    },
    [params],
  );

  const decapsulate = useCallback(
    (keys: AliceKeys, sent: BobResult, onWire: string | null) => {
      const cipherText =
        onWire === null
          ? sent.cipherText
          : decodeMlKemInput(params, "ciphertext", onWire).bytes;
      const { sharedSecret, durationMs } = decapsulateMlKem(
        params,
        cipherText,
        keys.keyPair.secretKey,
      );
      const result = {
        sharedSecret,
        durationMs,
        match: mlKemSecretsMatch(sharedSecret, sent.sharedSecret),
      };
      setAliceResult(result);
      return result;
    },
    [params],
  );

  // One step forward: the run button and Ctrl+Enter.
  const advance = useCallback(() => {
    setError(null);
    setLimitError(false);
    try {
      if (step === "keys" || step === "done") {
        const keys = generateKeys();
        focusPublicKey();
        announce(
          `Alice generated an ${params.name} key pair in ${formatDurationMs(keys.durationMs)} and sent her public key to Bob.`,
        );
      } else if (step === "encapsulate" && aliceKeys) {
        const result = encapsulate(aliceKeys);
        focusWire();
        announce(
          `Bob encapsulated in ${formatDurationMs(result.durationMs)}, kept his shared secret and sent ${byteCount(result.cipherText.length)} of ciphertext to Alice.`,
        );
      } else if (step === "decapsulate" && aliceKeys && bob) {
        const result = decapsulate(aliceKeys, bob, wireText);
        focusAliceSecret();
        announce(verdictAnnouncement(result.match));
      }
    } catch (e) {
      announce("");
      setError(e instanceof Error ? e.message : "That step failed.");
    }
  }, [
    step,
    params,
    aliceKeys,
    bob,
    wireText,
    generateKeys,
    encapsulate,
    decapsulate,
    focusPublicKey,
    focusWire,
    focusAliceSecret,
    announce,
  ]);

  // Every remaining step at once; from the start, or after a finished
  // exchange, a whole new one.
  const runRemaining = useCallback(() => {
    setError(null);
    setLimitError(false);
    try {
      const fresh = step === "keys" || step === "done";
      const keys = fresh || !aliceKeys ? generateKeys() : aliceKeys;
      const sent = fresh || !bob ? encapsulate(keys) : bob;
      const onWire = fresh || !bob ? null : wireText;
      const result = decapsulate(keys, sent, onWire);
      focusAliceSecret();
      announce(verdictAnnouncement(result.match));
    } catch (e) {
      announce("");
      setError(e instanceof Error ? e.message : "The exchange failed.");
    }
  }, [
    step,
    aliceKeys,
    bob,
    wireText,
    generateKeys,
    encapsulate,
    decapsulate,
    focusAliceSecret,
    announce,
  ]);

  useRunShortcut(advance);

  const startOver = useCallback(() => {
    resetAll();
    announce("");
    // The results go; continue where a new exchange starts.
    requestAnimationFrame(() => runButtonRef.current?.focus());
  }, [announce, resetAll]);

  const changeParams = (next: MlKemParameterSetName) => {
    // Keys of one size cannot finish an exchange of another: start again.
    resetAll();
    announce("");
    setParamsName(next);
  };

  // Typing in the ciphertext on the wire, or tampering with it, changes what
  // Alice will receive, so her earlier result no longer applies.
  const editWire = useCallback(
    (text: string | null) => {
      if (text !== null && text.length > MAX_ML_KEM_INPUT_CHARS) {
        setLimitError(true);
        return;
      }
      setLimitError(false);
      setError(null);
      setWireText(text);
      setAliceResult(null);
      announce("");
    },
    [announce],
  );

  const tamper = useCallback(() => {
    if (!bob) return;
    try {
      const current =
        wireText === null
          ? bob.cipherText
          : decodeMlKemInput(params, "ciphertext", wireText).bytes;
      const index = randomInt(current.length);
      editWire(encodeMlKemKey(tamperMlKemCiphertext(current, index), encoding));
      announce(`One bit of byte ${index} was flipped on the way to Alice.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fix the ciphertext first.");
    }
  }, [bob, wireText, params, encoding, editWire, announce]);

  const runButton = STEP_BUTTON[step];
  const runAllLabel =
    step === "encapsulate" || step === "decapsulate"
      ? "Run Remaining Steps"
      : "Run All Steps";
  const stepHint = {
    keys: "Step 1 of 3: Alice makes a key pair and sends her public key to Bob.",
    encapsulate:
      "Step 2 of 3: Bob encapsulates a fresh secret to Alice's public key and sends her the ciphertext.",
    decapsulate:
      "Step 3 of 3: Alice decapsulates the ciphertext that reached her. Change it first to see what tampering does.",
    done: "Exchange complete. Change the ciphertext to see what tampering does, or start a new exchange.",
  }[step];

  const aliceSecretText = aliceResult
    ? encodeMlKemKey(aliceResult.sharedSecret, encoding)
    : "";
  const bobSecretText = bob ? encodeMlKemKey(bob.sharedSecret, encoding) : "";
  const privateKeyText =
    aliceKeys && revealPrivateKey
      ? encodeMlKemKey(aliceKeys.keyPair.secretKey, encoding)
      : "";

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(TOOL_PATH)}
        description="Watch Alice and Bob agree on a shared secret with ML-KEM, step by step, and see what happens when the ciphertext is changed on the way"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="ML-KEM">
              <SegmentedControl
                value={paramsName}
                onChange={changeParams}
                ariaLabel="ML-KEM parameter set"
                options={PARAMETER_SET_OPTIONS}
              />
            </ToolbarGroup>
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
          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
          {limitError && (
            <AlertBox variant="error">
              <span>
                That text is over {INPUT_LIMIT}, longer than any ML-KEM
                ciphertext, so it was not entered.
              </span>
            </AlertBox>
          )}
          {aliceResult &&
            (aliceResult.match ? (
              <AlertBox variant="success" role="presentation">
                <span>
                  The secrets match: Alice and Bob now hold the same 32-byte
                  key, and the secret itself never crossed the wire.
                </span>
              </AlertBox>
            ) : (
              <AlertBox variant="warn" role="presentation">
                <span>
                  The secrets differ. The ciphertext changed on the way, yet
                  Alice's decapsulation raised no error: ML-KEM returns an
                  unrelated secret instead. The first message encrypted with it
                  would fail to decrypt.
                </span>
              </AlertBox>
            ))}
        </ToolStatusStack>

        <ToolBody>
          <ToolActions hint={stepHint}>
            <Button
              ref={runButtonRef}
              type="button"
              onClick={advance}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={runButton.icon}
                className="h-3 w-3"
                aria-hidden="true"
              />
              {runButton.label}
              <RunShortcutHint />
            </Button>
            {step !== "done" && (
              <ToolAction icon={faForward} onClick={runRemaining}>
                {runAllLabel}
              </ToolAction>
            )}
            {aliceKeys && (
              <ToolAction icon={faXmark} onClick={startOver}>
                Start Over
              </ToolAction>
            )}
          </ToolActions>

          {/* Step 1: Alice */}
          {aliceKeys ? (
            <>
              <StepCaption>Step 1 · Alice makes a key pair</StepCaption>
              <section>
                <ToolFieldHeader
                  label="Alice's Public Key"
                  htmlFor="kex-public-key"
                >
                  <ToolMeta>
                    Sent to Bob ·{" "}
                    {byteCount(aliceKeys.keyPair.publicKey.length)}
                  </ToolMeta>
                  <CopyButton
                    text={encodeMlKemKey(aliceKeys.keyPair.publicKey, encoding)}
                  />
                </ToolFieldHeader>
                <Textarea
                  id="kex-public-key"
                  name="kex-public-key"
                  ref={publicKeyRef}
                  readOnly
                  value={encodeMlKemKey(aliceKeys.keyPair.publicKey, encoding)}
                  rows={3}
                  autoComplete="off"
                  spellCheck={false}
                  className="max-h-40 font-mono break-all"
                />
              </section>
              <section>
                <ToolFieldHeader
                  label="Alice's Private Key"
                  htmlFor={revealPrivateKey ? "kex-private-key" : undefined}
                >
                  <ToolMeta>
                    Stays with Alice ·{" "}
                    {byteCount(aliceKeys.keyPair.secretKey.length)}
                  </ToolMeta>
                  <ToolAction
                    icon={revealPrivateKey ? faEyeSlash : faEye}
                    onClick={() => setRevealPrivateKey((current) => !current)}
                  >
                    {revealPrivateKey ? "Hide" : "Reveal"}
                  </ToolAction>
                </ToolFieldHeader>
                {revealPrivateKey ? (
                  <Textarea
                    id="kex-private-key"
                    name="kex-private-key"
                    readOnly
                    value={privateKeyText}
                    rows={3}
                    autoComplete="off"
                    spellCheck={false}
                    className="max-h-40 font-mono break-all"
                  />
                ) : (
                  <ToolEmptyState icon={faEyeSlash}>
                    Hidden until you click Reveal. It never leaves Alice.
                  </ToolEmptyState>
                )}
              </section>
            </>
          ) : (
            <ToolEmptyState icon={faHandshake}>
              Click Generate Alice's Keys to start the exchange
            </ToolEmptyState>
          )}

          {/* Step 2: Bob */}
          {aliceKeys &&
            (bob ? (
              <>
                <StepCaption>Step 2 · Bob encapsulates</StepCaption>
                <section>
                  <ToolFieldHeader
                    label="Bob's Shared Secret"
                    htmlFor="kex-bob-secret"
                  >
                    <ToolMeta>
                      Kept by Bob · {byteCount(bob.sharedSecret.length)} ·{" "}
                      {formatDurationMs(bob.durationMs)}
                    </ToolMeta>
                    <CopyButton text={bobSecretText} />
                  </ToolFieldHeader>
                  <Textarea
                    id="kex-bob-secret"
                    name="kex-bob-secret"
                    readOnly
                    value={bobSecretText}
                    rows={2}
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono break-all"
                  />
                </section>
                <StepCaption>On the wire · Bob → Alice</StepCaption>
                <section>
                  <ToolFieldHeader
                    label="Ciphertext to Decapsulate"
                    htmlFor="kex-ciphertext"
                  >
                    <ToolMeta>{byteCount(bob.cipherText.length)}</ToolMeta>
                    <ToolAction icon={faBolt} onClick={tamper}>
                      Tamper
                    </ToolAction>
                    {wireText !== null && (
                      <ToolAction
                        icon={faRotateLeft}
                        onClick={() => editWire(null)}
                      >
                        Restore
                      </ToolAction>
                    )}
                    <CopyButton text={shownWireText} />
                  </ToolFieldHeader>
                  <Textarea
                    id="kex-ciphertext"
                    name="kex-ciphertext"
                    ref={wireRef}
                    value={shownWireText}
                    onChange={(e) => editWire(e.target.value)}
                    rows={4}
                    autoComplete="off"
                    spellCheck={false}
                    aria-describedby="kex-ciphertext-status"
                    aria-invalid={wireStatus.state === "invalid"}
                    className="max-h-60 font-mono break-all"
                  />
                  {wireStatus.state === "invalid" ? (
                    <ToolHint
                      id="kex-ciphertext-status"
                      className="text-error-foreground"
                    >
                      {wireStatus.message}
                    </ToolHint>
                  ) : (
                    <ToolHint id="kex-ciphertext-status">
                      {wireStatus.state === "changed"
                        ? `Changed on the way: ${wireStatus.positions.length === 1 ? `byte ${wireStatus.positions[0]} differs` : `${wireStatus.positions.length} bytes differ`} from what Bob sent.`
                        : "Exactly what Bob sent. Edit it or click Tamper to change it in transit."}
                    </ToolHint>
                  )}
                </section>
              </>
            ) : (
              <ToolEmptyState icon={faLock}>
                Click Bob Encapsulates to make a shared secret and a ciphertext
              </ToolEmptyState>
            ))}

          {/* Step 3: Alice */}
          {bob &&
            (aliceResult ? (
              <>
                <StepCaption>Step 3 · Alice decapsulates</StepCaption>
                <section>
                  <ToolFieldHeader
                    label="Alice's Shared Secret"
                    htmlFor="kex-alice-secret"
                  >
                    <ToolMeta>
                      {aliceResult.match
                        ? "Matches Bob's"
                        : "Differs from Bob's"}{" "}
                      · {formatDurationMs(aliceResult.durationMs)}
                    </ToolMeta>
                    <CopyButton text={aliceSecretText} />
                  </ToolFieldHeader>
                  <Textarea
                    id="kex-alice-secret"
                    name="kex-alice-secret"
                    ref={aliceSecretRef}
                    readOnly
                    value={aliceSecretText}
                    rows={2}
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono break-all"
                  />
                </section>
              </>
            ) : (
              <ToolEmptyState icon={faLockOpen}>
                Click Alice Decapsulates to recover her copy of the secret
              </ToolEmptyState>
            ))}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        For learning, with throwaway keys made in this tab. Uses{" "}
        <code className="font-mono">@noble/post-quantum</code>{" "}
        {NOBLE_POST_QUANTUM_VERSION}; its authors report a self-audit (of
        version 0.6.1) and no independent audit, and make no constant-time
        guarantee. Matching secrets show that Alice and Bob agree, not who Bob
        is: real protocols also authenticate the public key, for example with a
        certificate.
      </ToolFootnote>
    </ToolPage>
  );
}
