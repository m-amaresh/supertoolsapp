"use client";

import { faDice } from "@fortawesome/free-solid-svg-icons/faDice";
import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faFile } from "@fortawesome/free-solid-svg-icons/faFile";
import { faFileSignature } from "@fortawesome/free-solid-svg-icons/faFileSignature";
import { faPenNib } from "@fortawesome/free-solid-svg-icons/faPenNib";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons/faShieldHalved";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarCheckbox,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import { RunShortcutHint } from "@/components/tool/RunShortcutHint";
import {
  ToolAction,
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
  ToolHint,
  ToolLiveRegion,
  ToolMeta,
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
import {
  decodeSignatureInput,
  encodeSignatureContext,
  MAX_CONTEXT_BYTES,
  MAX_SIGNATURE_INPUT_CHARS,
  MAX_SIGNATURE_MESSAGE_BYTES,
  misplacedSignatureInput,
  SIGNATURE_ALGORITHMS,
  type SignatureAlgorithm,
  type SignatureAlgorithmName,
  SignatureError,
  type SignatureFamily,
  type SignatureValueKind,
  signatureAlgorithm,
} from "@/lib/pq-signature";
import {
  byteCount,
  encodePqcBytes,
  formatDurationMs,
  NOBLE_POST_QUANTUM_VERSION,
  type PqcEncoding,
} from "@/lib/pqc-encoding";
import { formatBytes } from "@/lib/qpdf";
import { toolName } from "@/lib/tools";
import type { KeygenResponse } from "../ml-dsa-keygen/keygen.worker";
import type { SignRequest, SignResponse } from "./sign.worker";

const TOOL_PATH = "/tools/pqc/sign-verify";

type Mode = "sign" | "verify";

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

const KIND_LABELS: Record<SignatureValueKind, string> = {
  publicKey: "public key",
  secretKey: "private key",
  signature: "signature",
};

const MAX_MESSAGE_LABEL = formatBytes(MAX_SIGNATURE_MESSAGE_BYTES);

interface MessageFile {
  name: string;
  bytes: Uint8Array;
}

interface Signed {
  /** Counts signatures, so an offered signature has a stable identity. */
  id: number;
  algorithm: Readonly<SignatureAlgorithm>;
  inputKey: string;
  signature: Uint8Array;
  durationMs: number;
  deterministic: boolean;
}

interface Verdict {
  algorithm: Readonly<SignatureAlgorithm>;
  inputKey: string;
  valid: boolean;
  durationMs: number;
}

type FieldStatus =
  | { state: "empty" }
  | { state: "valid"; text: string; ambiguous: boolean }
  | { state: "invalid"; text: string; privateKeyHere?: boolean };

/** What a key or signature field holds, for the line under it. */
function inspect(
  algorithm: SignatureAlgorithm,
  kind: SignatureValueKind,
  text: string,
): FieldStatus {
  if (!text.trim()) return { state: "empty" };
  try {
    const { bytes, encoding, ambiguous } = decodeSignatureInput(
      algorithm,
      kind,
      text,
    );
    const size = bytes.length;
    bytes.fill(0);
    return {
      state: "valid",
      text: `${algorithm.name} ${KIND_LABELS[kind]} (${ENCODING_LABELS[encoding]}), ${byteCount(size)}.${ambiguous ? " Read as Base64; if you meant hex, it is too short." : ""}`,
      ambiguous,
    };
  } catch (e) {
    if (!(e instanceof SignatureError)) throw e;
    // A size that belongs to another algorithm, or to a private key in a
    // public-key field: say which.
    const { privateKeyHere, others } =
      e.found === undefined
        ? { privateKeyHere: false, others: [] }
        : misplacedSignatureInput(algorithm, kind, e.found);
    if (privateKeyHere) {
      return {
        state: "invalid",
        text: "This is the size of a private key, not a public key. Clear it: a private key belongs only in Sign's private key field.",
        privateKeyHere: true,
      };
    }
    return {
      state: "invalid",
      text: `${e.message}${others.length ? ` It is the size of an ${others.map((a) => a.name).join(" or ")} ${KIND_LABELS[kind]}: choose it above.` : ""}`,
    };
  }
}

function StatusLine({ id, status }: { id: string; status: FieldStatus }) {
  if (status.state === "empty") return null;
  return (
    <ToolHint
      id={id}
      className={
        status.state === "invalid" ? "text-error-foreground" : undefined
      }
    >
      {status.text}
    </ToolHint>
  );
}

export default function PqcSignVerifyPage() {
  const [announcement, announce] = useAnnouncer();
  const [mode, setMode] = useState<Mode>("sign");
  const [algorithmName, setAlgorithmName] =
    useState<SignatureAlgorithmName>("ML-DSA-65");
  const [encoding, setEncoding] = useState<PqcEncoding>("hex");
  const [deterministic, setDeterministic] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [messageFile, setMessageFile] = useState<MessageFile | null>(null);
  const [readingFile, setReadingFile] = useState<string | null>(null);
  const [contextText, setContextText] = useState("");
  const [secretKeyText, setSecretKeyText] = useState("");
  // A private key from Load sample stays out of the page until Reveal; one
  // the user types or pastes is their own text and shows as entered.
  const [secretKeyIsSample, setSecretKeyIsSample] = useState(false);
  const [sampleKeyRevealed, setSampleKeyRevealed] = useState(false);
  const [publicKeyText, setPublicKeyText] = useState("");
  // Until edited, Verify offers the latest signature made here.
  const [signatureInput, setSignatureInput] = useState<string | null>(null);
  // Edit counters identify what a result was computed from, without
  // keeping another copy of a private key in state.
  const [revisions, setRevisions] = useState({
    msg: 0,
    ctx: 0,
    sk: 0,
    pk: 0,
    sig: 0,
  });
  const [signed, setSigned] = useState<Signed | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [busy, setBusy] = useState<"sign" | "verify" | "sample" | null>(null);
  const [runError, setRunError] = useState<{
    inputKey: string;
    message: string;
  } | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [signatureRef, focusSignature] = useFocusResult<HTMLTextAreaElement>();
  const [verdictRef, focusVerdict] = useFocusResult<HTMLDivElement>();
  const secretKeyFieldRef = useRef<HTMLTextAreaElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const signCount = useRef(0);
  const fileAttempt = useAttempt();
  // The signature file read, abandoned by an edit, Paste, or a mode,
  // algorithm or encoding change, like the message file read above.
  const signatureFileAttempt = useAttempt();

  const algorithm = signatureAlgorithm(algorithmName);
  const isSign = mode === "sign";
  const secretKeyHidden = secretKeyIsSample && !sampleKeyRevealed;

  const signatureText =
    signatureInput ??
    (signed ? encodePqcBytes(signed.signature, encoding) : "");

  const signKey = `${algorithmName}|m${revisions.msg}|c${revisions.ctx}|sk${revisions.sk}|${deterministic ? "d" : "h"}`;
  const verifyKey = `${algorithmName}|m${revisions.msg}|c${revisions.ctx}|pk${revisions.pk}|${
    signatureInput === null && signed
      ? `signed${signed.id}`
      : `sig${revisions.sig}`
  }`;
  const inputKey = isSign ? signKey : verifyKey;

  const bump = useCallback((field: keyof typeof revisions) => {
    setRevisions((current) => ({ ...current, [field]: current[field] + 1 }));
  }, []);

  // Stop a request in flight: its answer is no longer wanted.
  const cancelWork = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setBusy(null);
  }, []);
  useEffect(() => cancelWork, [cancelWork]);

  const secretKeyStatus = useMemo(
    () => inspect(algorithm, "secretKey", secretKeyText),
    [algorithm, secretKeyText],
  );
  const publicKeyStatus = useMemo(
    () => inspect(algorithm, "publicKey", publicKeyText),
    [algorithm, publicKeyText],
  );
  const signatureStatus = useMemo(
    () => inspect(algorithm, "signature", signatureText),
    [algorithm, signatureText],
  );
  const contextStatus = useMemo((): FieldStatus => {
    if (!contextText) return { state: "empty" };
    const size = new TextEncoder().encode(contextText).length;
    return size > MAX_CONTEXT_BYTES
      ? {
          state: "invalid",
          text: `${byteCount(size)} of UTF-8: a context string is at most ${MAX_CONTEXT_BYTES} bytes.`,
        }
      : {
          state: "valid",
          text: `${byteCount(size)} of UTF-8, signed together with the message. Verify needs the same context.`,
          ambiguous: false,
        };
  }, [contextText]);

  // Every edit, typed or pasted, goes through here. Text over the limit is
  // refused whole, never truncated.
  const editField = useCallback(
    (field: "sk" | "pk" | "sig", text: string) => {
      if (text.length > MAX_SIGNATURE_INPUT_CHARS) {
        setInputError(
          `That ${field === "sk" ? "private key" : field === "pk" ? "public key" : "signature"} is longer than any ${field === "sig" ? "signature" : "key"}, so it was not entered.`,
        );
        return;
      }
      setInputError(null);
      if (field === "sk") {
        setSecretKeyText(text);
        setSecretKeyIsSample(false);
        setSampleKeyRevealed(false);
      }
      if (field === "pk") setPublicKeyText(text);
      if (field === "sig") {
        signatureFileAttempt.invalidate();
        setSignatureInput(text);
      }
      bump(field);
      announce("");
    },
    [announce, bump, signatureFileAttempt],
  );

  const editMessage = useCallback(
    (text: string) => {
      if (text.length > MAX_SIGNATURE_MESSAGE_BYTES) {
        setInputError(
          `That message is over ${MAX_MESSAGE_LABEL}, so it was not entered.`,
        );
        return;
      }
      fileAttempt.invalidate();
      setReadingFile(null);
      setInputError(null);
      setMessageFile(null);
      setMessageText(text);
      bump("msg");
      announce("");
    },
    [announce, bump, fileAttempt],
  );

  const pasteMessage = useGuardedPaste(messageText, editMessage, () =>
    fileAttempt.invalidate(),
  );
  const pasteSecret = useGuardedPaste(secretKeyText, (text) =>
    editField("sk", text),
  );
  const pastePublic = useGuardedPaste(publicKeyText, (text) =>
    editField("pk", text),
  );
  const pasteSignature = useGuardedPaste(
    signatureText,
    (text) => editField("sig", text),
    () => signatureFileAttempt.invalidate(),
  );
  const pasteError =
    pasteMessage.pasteError ||
    pasteSecret.pasteError ||
    pastePublic.pasteError ||
    pasteSignature.pasteError;
  const cancelPastes = useCallback(() => {
    signatureFileAttempt.invalidate();
    pasteMessage.cancel();
    pasteSecret.cancel();
    pastePublic.cancel();
    pasteSignature.cancel();
  }, [
    signatureFileAttempt,
    pasteMessage.cancel,
    pasteSecret.cancel,
    pastePublic.cancel,
    pasteSignature.cancel,
  ]);

  const chooseMessageFile = useCallback(
    async (file: File) => {
      pasteMessage.cancel();
      const attempt = fileAttempt.begin();
      if (file.size > MAX_SIGNATURE_MESSAGE_BYTES) {
        setInputError(
          `That file is ${formatBytes(file.size)}. The limit is ${MAX_MESSAGE_LABEL}, so the tab stays responsive.`,
        );
        return;
      }
      setInputError(null);
      setReadingFile(file.name);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!fileAttempt.isCurrent(attempt)) return;
        setMessageFile({ name: file.name, bytes });
        setMessageText("");
        bump("msg");
        announce("");
      } catch {
        if (fileAttempt.isCurrent(attempt))
          setInputError("That file could not be read.");
      } finally {
        if (fileAttempt.isCurrent(attempt)) setReadingFile(null);
      }
    },
    [announce, bump, fileAttempt, pasteMessage.cancel],
  );

  const chooseSignatureFile = useCallback(
    async (file: File) => {
      pasteSignature.cancel();
      const attempt = signatureFileAttempt.begin();
      if (file.size > MAX_SIGNATURE_INPUT_CHARS) {
        setInputError(
          `That file is ${formatBytes(file.size)}, larger than any signature.`,
        );
        return;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        // A signature typed or pasted while the file was read wins.
        if (!signatureFileAttempt.isCurrent(attempt)) return;
        editField("sig", encodePqcBytes(bytes, encoding));
      } catch {
        if (signatureFileAttempt.isCurrent(attempt))
          setInputError("That file could not be read.");
      }
    },
    [editField, encoding, pasteSignature.cancel, signatureFileAttempt],
  );

  const clearMessage = useCallback(() => {
    editMessage("");
  }, [editMessage]);

  const fail = useCallback(
    (key: string, message: string) => {
      announce("");
      setRunError({ inputKey: key, message });
    },
    [announce],
  );

  const messageBytes = useCallback(
    (): Uint8Array =>
      messageFile
        ? messageFile.bytes.slice()
        : new TextEncoder().encode(messageText),
    [messageFile, messageText],
  );

  /** One worker per request; its answer is dropped once replaced. */
  const startWorker = useCallback(
    (
      request: SignRequest,
      transfer: ArrayBuffer[],
      onAnswer: (answer: SignResponse) => void,
      key: string,
    ) => {
      cancelWork();
      setBusy(request.op);
      const failed = () =>
        fail(key, "The signature worker failed to start in this browser.");
      // Construction itself can throw (a blocked or unsupported worker),
      // before any error handler exists.
      let worker: Worker;
      try {
        worker = new Worker(new URL("./sign.worker.ts", import.meta.url));
      } catch {
        setBusy(null);
        failed();
        return;
      }
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<SignResponse>) => {
        worker.terminate();
        if (workerRef.current !== worker) return;
        workerRef.current = null;
        setBusy(null);
        onAnswer(event.data);
      };
      worker.onerror = () => {
        worker.terminate();
        if (workerRef.current !== worker) return;
        workerRef.current = null;
        setBusy(null);
        failed();
      };
      try {
        worker.postMessage(request, transfer);
      } catch {
        worker.terminate();
        workerRef.current = null;
        setBusy(null);
        failed();
      }
    },
    [cancelWork, fail],
  );

  const sign = useCallback(() => {
    setRunError(null);
    const key = signKey;
    let secretKey: Uint8Array | undefined;
    try {
      if (!secretKeyText.trim()) throw new Error("Paste a private key first.");
      const context = encodeSignatureContext(contextText);
      secretKey = decodeSignatureInput(
        algorithm,
        "secretKey",
        secretKeyText,
      ).bytes;
      const message = messageBytes();
      const request: SignRequest = {
        op: "sign",
        algorithm: algorithm.name,
        message: message.buffer as ArrayBuffer,
        secretKey: secretKey.buffer as ArrayBuffer,
        context: context.buffer as ArrayBuffer,
        deterministic,
      };
      // Transferred: the page keeps no copy of the private key's bytes.
      const transfer = [request.message, request.secretKey, request.context];
      const used = algorithm;
      const usedDeterministic = deterministic;
      startWorker(
        request,
        transfer,
        (answer) => {
          if (!answer.ok) {
            fail(key, answer.error);
            return;
          }
          if (answer.op !== "sign") return;
          signCount.current += 1;
          setSigned({
            id: signCount.current,
            algorithm: used,
            inputKey: key,
            signature: answer.signature,
            durationMs: answer.durationMs,
            deterministic: usedDeterministic,
          });
          setSignatureInput((current) =>
            current !== null && !current.trim() ? null : current,
          );
          focusSignature();
          announce(
            `Signed with ${used.name} in ${formatDurationMs(answer.durationMs)}: ${byteCount(answer.signature.length)}.`,
          );
        },
        key,
      );
    } catch (e) {
      secretKey?.fill(0);
      fail(key, e instanceof Error ? e.message : "Signing failed.");
    }
  }, [
    algorithm,
    announce,
    contextText,
    deterministic,
    fail,
    focusSignature,
    messageBytes,
    secretKeyText,
    signKey,
    startWorker,
  ]);

  const verify = useCallback(() => {
    setRunError(null);
    const key = verifyKey;
    try {
      if (!publicKeyText.trim()) throw new Error("Paste a public key first.");
      if (!signatureText.trim()) throw new Error("Paste a signature first.");
      const context = encodeSignatureContext(contextText);
      const publicKey = decodeSignatureInput(
        algorithm,
        "publicKey",
        publicKeyText,
      ).bytes;
      const signature = decodeSignatureInput(
        algorithm,
        "signature",
        signatureText,
      ).bytes;
      const message = messageBytes();
      const request: SignRequest = {
        op: "verify",
        algorithm: algorithm.name,
        message: message.buffer as ArrayBuffer,
        publicKey: publicKey.buffer as ArrayBuffer,
        signature: signature.buffer as ArrayBuffer,
        context: context.buffer as ArrayBuffer,
      };
      const used = algorithm;
      startWorker(
        request,
        [
          request.message,
          request.publicKey,
          request.signature,
          request.context,
        ],
        (answer) => {
          if (!answer.ok) {
            fail(key, answer.error);
            return;
          }
          if (answer.op !== "verify") return;
          setVerdict({
            algorithm: used,
            inputKey: key,
            valid: answer.valid,
            durationMs: answer.durationMs,
          });
          focusVerdict();
          // An invalid verdict is an alert, which speaks for itself.
          announce(
            answer.valid
              ? `Signature is valid. Checked in ${formatDurationMs(answer.durationMs)}.`
              : "",
          );
        },
        key,
      );
    } catch (e) {
      fail(key, e instanceof Error ? e.message : "Verification failed.");
    }
  }, [
    algorithm,
    announce,
    contextText,
    fail,
    focusVerdict,
    messageBytes,
    publicKeyText,
    signatureText,
    startWorker,
    verifyKey,
  ]);

  const run = isSign ? sign : verify;
  useRunShortcut(run);

  // A test key pair for this algorithm, made in the key generator's
  // worker: the private key goes into Sign (hidden), the public key into
  // Verify.
  const loadSample = useCallback(() => {
    cancelWork();
    setRunError(null);
    setBusy("sample");
    const used = algorithm;
    const failed = () =>
      fail(inputKey, "Key generation failed to start in this browser.");
    // Construction itself can throw (a blocked or unsupported worker),
    // before any error handler exists.
    let worker: Worker;
    try {
      worker = new Worker(
        new URL("../ml-dsa-keygen/keygen.worker.ts", import.meta.url),
      );
    } catch {
      setBusy(null);
      failed();
      return;
    }
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<KeygenResponse>) => {
      worker.terminate();
      const answer = event.data;
      if (workerRef.current !== worker) {
        if (answer.ok) answer.secretKey.fill(0);
        return;
      }
      workerRef.current = null;
      setBusy(null);
      if (!answer.ok) {
        fail(inputKey, answer.error);
        return;
      }
      editField("pk", encodePqcBytes(answer.publicKey, encoding));
      editField("sk", encodePqcBytes(answer.secretKey, encoding));
      answer.secretKey.fill(0);
      setSecretKeyIsSample(true);
      setSampleKeyRevealed(false);
      announce(
        `New ${used.name} test key pair loaded. The private key is hidden until you reveal it; the public key is in Verify.`,
      );
    };
    worker.onerror = () => {
      worker.terminate();
      if (workerRef.current !== worker) return;
      workerRef.current = null;
      setBusy(null);
      failed();
    };
    try {
      worker.postMessage({ algorithm: used.name });
    } catch {
      worker.terminate();
      workerRef.current = null;
      setBusy(null);
      failed();
    }
  }, [algorithm, announce, cancelWork, editField, encoding, fail, inputKey]);

  const changeMode = (next: Mode) => {
    cancelPastes();
    cancelWork();
    setInputError(null);
    announce("");
    setMode(next);
  };
  const changeAlgorithm = (name: SignatureAlgorithmName) => {
    cancelPastes();
    cancelWork();
    announce("");
    setAlgorithmName(name);
  };
  const changeFamily = (family: SignatureFamily) => {
    if (algorithm.family !== family) changeAlgorithm(DEFAULTS[family]);
  };

  // Leaving for another document can keep this one in the back/forward
  // cache, where unmount never runs. Drop the private key, a private key
  // pasted into the public key field by mistake, any work in flight and
  // the announcement before the page is frozen.
  const leaveRef = useRef({ publicKeyText, publicKeyStatus });
  const cancelPastesRef = useRef(cancelPastes);
  useEffect(() => {
    leaveRef.current = { publicKeyText, publicKeyStatus };
    cancelPastesRef.current = cancelPastes;
  }, [publicKeyText, publicKeyStatus, cancelPastes]);
  useEffect(() => {
    const onPageHide = () => {
      cancelPastesRef.current();
      cancelWork();
      const misplaced =
        leaveRef.current.publicKeyStatus.state === "invalid" &&
        leaveRef.current.publicKeyStatus.privateKeyHere === true;
      flushSync(() => {
        announce("");
        setSecretKeyText("");
        setSecretKeyIsSample(false);
        setSampleKeyRevealed(false);
        if (misplaced) setPublicKeyText("");
        setVerdict(null);
        setRunError(null);
      });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [announce, cancelWork]);

  const shownError =
    runError && runError.inputKey === inputKey ? runError.message : null;
  const signedCurrent = signed !== null && signed.inputKey === signKey;
  const verdictCurrent = verdict !== null && verdict.inputKey === verifyKey;
  const busyLabel =
    busy === "sign" ? "Signing…" : busy === "verify" ? "Verifying…" : null;

  const downloadSignature = useCallback(() => {
    if (!signed) return;
    const url = URL.createObjectURL(
      new Blob([signed.signature.slice()], {
        type: "application/octet-stream",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${signed.algorithm.name.toLowerCase()}.sig`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [signed]);

  const messageSection = (
    <section>
      <ToolFieldHeader
        label={isSign ? "Message to Sign" : "Message to Verify"}
        htmlFor={messageFile ? undefined : "sig-message"}
      >
        <InputActions
          onPaste={pasteMessage.paste}
          onClear={messageText || messageFile ? clearMessage : undefined}
        >
          <UploadAction onChange={chooseMessageFile} />
        </InputActions>
      </ToolFieldHeader>
      {messageFile ? (
        <ToolEmptyState icon={faFile}>
          {messageFile.name} · {formatBytes(messageFile.bytes.length)}, signed
          and verified byte for byte. Clear it to type a message instead.
        </ToolEmptyState>
      ) : (
        <Textarea
          id="sig-message"
          name="sig-message"
          value={messageText}
          onChange={(e) => editMessage(e.target.value)}
          placeholder="Text to sign, or Upload a file"
          rows={4}
          spellCheck={false}
          aria-describedby="sig-message-hint"
          className="min-h-32 font-mono"
        />
      )}
      {!messageFile && (
        <ToolHint id="sig-message-hint">
          {messageText
            ? `${byteCount(new TextEncoder().encode(messageText).length)} of UTF-8.`
            : `Text is signed as UTF-8; a file up to ${MAX_MESSAGE_LABEL} as its bytes.`}
        </ToolHint>
      )}
    </section>
  );

  const contextSection = (
    <section>
      <ToolFieldHeader
        label="Context String (optional)"
        htmlFor="sig-context"
      />
      <Input
        id="sig-context"
        name="sig-context"
        value={contextText}
        onChange={(e) => {
          setContextText(e.target.value);
          bump("ctx");
          announce("");
        }}
        placeholder="For example: my-app-v1"
        autoComplete="off"
        spellCheck={false}
        aria-describedby="sig-context-hint"
        aria-invalid={contextStatus.state === "invalid"}
        className="font-mono"
      />
      {contextStatus.state === "empty" ? (
        <ToolHint id="sig-context-hint">
          Optional label (FIPS 204 and 205), up to {MAX_CONTEXT_BYTES} bytes.
          Verify must use the same context.
        </ToolHint>
      ) : (
        <StatusLine id="sig-context-hint" status={contextStatus} />
      )}
    </section>
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(TOOL_PATH)}
        description="Sign text or files with an ML-DSA or SLH-DSA private key, or verify a post-quantum signature, in your browser"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Operation">
                <SegmentedControl
                  value={mode}
                  onChange={changeMode}
                  ariaLabel="Operation"
                  options={[
                    { value: "sign", label: "Sign" },
                    { value: "verify", label: "Verify" },
                  ]}
                />
              </ToolbarGroup>
              <ToolbarGroup label="Algorithm">
                <SegmentedControl
                  value={algorithm.family}
                  onChange={changeFamily}
                  ariaLabel="Signature algorithm"
                  options={[
                    { value: "ML-DSA", label: "ML-DSA" },
                    { value: "SLH-DSA", label: "SLH-DSA" },
                  ]}
                />
              </ToolbarGroup>
              {algorithm.family === "ML-DSA" ? (
                <ToolbarGroup label="ML-DSA">
                  <SegmentedControl
                    value={algorithmName}
                    onChange={changeAlgorithm}
                    ariaLabel="ML-DSA parameter set"
                    options={ML_DSA_OPTIONS}
                  />
                </ToolbarGroup>
              ) : (
                <ToolbarGroup label="SLH-DSA" htmlFor="sig-slh-set">
                  <ToolbarSelect
                    id="sig-slh-set"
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
          {isSign && (
            <ToolbarCheckbox
              checked={deterministic}
              onChange={(value) => {
                setDeterministic(value);
                announce("");
              }}
              label="Deterministic signing"
            />
          )}
        </ToolOptionsBar>

        <ToolStatusStack>
          {pasteError && (
            <AlertBox variant="error">
              <span>
                Clipboard access denied — use Ctrl+V / Cmd+V to paste directly.
              </span>
            </AlertBox>
          )}
          {inputError && (
            <AlertBox variant="error">
              <span>{inputError}</span>
            </AlertBox>
          )}
          {readingFile && (
            <AlertBox variant="warn">
              <span>Reading {readingFile}…</span>
            </AlertBox>
          )}
          {shownError && (
            <AlertBox variant="error">
              <span>{shownError}</span>
            </AlertBox>
          )}
          {isSign && signed && signedCurrent && !shownError && (
            <AlertBox variant="success" role="presentation">
              <span>
                Signed with {signed.algorithm.name} in{" "}
                {formatDurationMs(signed.durationMs)}
                {signed.deterministic ? ", deterministically" : ""}. Share the
                signature with the message and your public key.
              </span>
            </AlertBox>
          )}
          {!isSign && verdict && verdictCurrent && !shownError && (
            // Focus lands here, by script only, after a verdict: it draws
            // the focus outline whenever it has focus.
            <div
              ref={verdictRef}
              tabIndex={-1}
              className="space-y-2 rounded-md focus:outline-2 focus:outline-offset-2 focus:outline-ring"
            >
              {verdict.valid ? (
                <AlertBox variant="success" role="presentation">
                  <span>
                    Signature is valid: it was made with the private key that
                    belongs to this {verdict.algorithm.name} public key, over
                    exactly this message{contextText ? " and context" : ""}.
                  </span>
                </AlertBox>
              ) : (
                <AlertBox variant="error">
                  <span>
                    Signature is invalid: the message, context, public key or
                    signature is not what was signed.
                  </span>
                </AlertBox>
              )}
            </div>
          )}
        </ToolStatusStack>

        <ToolBody>
          {messageSection}
          {contextSection}

          {isSign ? (
            <section>
              <ToolFieldHeader
                label="Private Key to Sign With"
                htmlFor={secretKeyHidden ? undefined : "sig-private-key"}
              >
                {secretKeyIsSample && (
                  <ToolAction
                    icon={sampleKeyRevealed ? faEyeSlash : faEye}
                    onClick={() => setSampleKeyRevealed((current) => !current)}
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
                  onClear={
                    secretKeyText
                      ? () => {
                          editField("sk", "");
                          requestAnimationFrame(() =>
                            secretKeyFieldRef.current?.focus(),
                          );
                        }
                      : undefined
                  }
                />
              </ToolFieldHeader>
              {secretKeyHidden ? (
                <ToolEmptyState icon={faEyeSlash}>
                  Sample private key loaded, hidden until you click Reveal.
                </ToolEmptyState>
              ) : (
                <Textarea
                  ref={secretKeyFieldRef}
                  id="sig-private-key"
                  name="sig-private-key"
                  value={secretKeyText}
                  onChange={(e) => editField("sk", e.target.value)}
                  placeholder="Your private key, as hex or Base64"
                  rows={3}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="sig-private-key-status"
                  aria-invalid={secretKeyStatus.state === "invalid"}
                  className="max-h-60 min-h-24 font-mono break-all"
                />
              )}
              <StatusLine
                id="sig-private-key-status"
                status={secretKeyStatus}
              />
            </section>
          ) : (
            <>
              <section>
                <ToolFieldHeader
                  label="Public Key to Verify With"
                  htmlFor="sig-public-key"
                >
                  <InputActions
                    onPaste={pastePublic.paste}
                    onClear={
                      publicKeyText ? () => editField("pk", "") : undefined
                    }
                  />
                </ToolFieldHeader>
                <Textarea
                  id="sig-public-key"
                  name="sig-public-key"
                  value={publicKeyText}
                  onChange={(e) => editField("pk", e.target.value)}
                  placeholder="The signer's public key, as hex or Base64"
                  rows={3}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="sig-public-key-status"
                  aria-invalid={publicKeyStatus.state === "invalid"}
                  className="max-h-60 min-h-24 font-mono break-all"
                />
                <StatusLine
                  id="sig-public-key-status"
                  status={publicKeyStatus}
                />
              </section>
              <section>
                <ToolFieldHeader
                  label="Signature to Verify"
                  htmlFor="sig-signature-input"
                >
                  <InputActions
                    onPaste={pasteSignature.paste}
                    onClear={
                      signatureText ? () => editField("sig", "") : undefined
                    }
                  >
                    <UploadAction onChange={chooseSignatureFile} />
                  </InputActions>
                </ToolFieldHeader>
                <Textarea
                  id="sig-signature-input"
                  name="sig-signature-input"
                  value={signatureText}
                  onChange={(e) => editField("sig", e.target.value)}
                  placeholder="The signature, as hex or Base64, or Upload a .sig file"
                  rows={4}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="sig-signature-status"
                  aria-invalid={signatureStatus.state === "invalid"}
                  className="max-h-60 min-h-24 font-mono break-all"
                />
                <StatusLine
                  id="sig-signature-status"
                  status={signatureStatus}
                />
              </section>
            </>
          )}

          <ToolActions
            hint={
              isSign
                ? deterministic
                  ? "Deterministic: the same key and message always give the same signature."
                  : "Hedged: each signature mixes in fresh randomness, so signing twice gives two different valid signatures."
                : undefined
            }
          >
            <Button
              type="button"
              onClick={run}
              aria-busy={busy === "sign" || busy === "verify"}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={isSign ? faPenNib : faShieldHalved}
                className="h-3 w-3"
                aria-hidden="true"
              />
              {busyLabel ?? (isSign ? "Sign" : "Verify")}
              <RunShortcutHint />
            </Button>
            <ToolAction icon={faDice} onClick={loadSample}>
              {busy === "sample" ? "Making key pair…" : "Load sample key pair"}
            </ToolAction>
          </ToolActions>

          {isSign &&
            (signed ? (
              <section>
                <ToolFieldHeader
                  label={`${signed.algorithm.name} Signature`}
                  htmlFor="sig-signature-output"
                >
                  <ToolMeta>
                    {byteCount(signed.signature.length)} ·{" "}
                    {formatDurationMs(signed.durationMs)}
                  </ToolMeta>
                  <ToolAction icon={faDownload} onClick={downloadSignature}>
                    Download
                  </ToolAction>
                  <CopyButton
                    text={encodePqcBytes(signed.signature, encoding)}
                  />
                </ToolFieldHeader>
                {!signedCurrent && (
                  <ToolOutdatedNote>
                    The message, context, key or settings changed after this was
                    signed. Sign again to use them.
                  </ToolOutdatedNote>
                )}
                <Textarea
                  id="sig-signature-output"
                  name="sig-signature-output"
                  ref={signatureRef}
                  readOnly
                  value={encodePqcBytes(signed.signature, encoding)}
                  rows={5}
                  autoComplete="off"
                  spellCheck={false}
                  className="max-h-80 font-mono break-all"
                />
              </section>
            ) : (
              <ToolEmptyState icon={faFileSignature}>
                Click Sign to create a signature
              </ToolEmptyState>
            ))}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        For testing and learning. Uses{" "}
        <code className="font-mono">@noble/post-quantum</code>{" "}
        {NOBLE_POST_QUANTUM_VERSION}; its authors report a self-audit (of
        version 0.6.1) and no independent audit, and make no constant-time
        guarantee. Messages, keys and signatures stay in this tab; signing runs
        in a Web Worker. Pure signing only: the pre-hash variants (HashML-DSA,
        HashSLH-DSA) are not offered. A valid signature shows who holds the
        private key, not who that is: trust in a public key comes from somewhere
        else, such as a certificate.
      </ToolFootnote>
    </ToolPage>
  );
}
