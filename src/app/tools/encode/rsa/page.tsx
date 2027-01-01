"use client";

import { faFilePen } from "@fortawesome/free-solid-svg-icons/faFilePen";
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
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import { useToolState } from "@/hooks/useToolState";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import type { ByteTextEncoding } from "@/lib/bytes";
import { MAX_INPUT_SIZE, TEXT_ENCODING_OPTIONS } from "@/lib/constants";
import {
  isOnlyRsaPublicKeyPem,
  type RsaSignatureEncoding,
  signRsaSha256,
  verifyRsaSha256,
} from "@/lib/rsa";
import { toolName } from "@/lib/tools";

type Mode = "sign" | "verify";

const signatureEncodingOptions = [
  { value: "base64", label: "Base64" },
  { value: "base64url", label: "Base64URL" },
  { value: "hex", label: "Hex" },
] as const;

export default function RsaSignVerifyPage() {
  const [{ error }, { setError }] = useToolState();

  const [mode, setMode] = useState<Mode>("sign");
  const [message, setMessage] = useState("");
  const [keyPem, setKeyPem] = useState("");
  const [generated, setGenerated] = useState("");
  // Until the user edits Verify, offer the latest generated signature there.
  // Once edited, neither mode overwrites the other mode's field.
  const [verificationInput, setVerificationInput] = useState<string | null>(
    null,
  );
  const signature =
    mode === "sign" ? generated : (verificationInput ?? generated);
  const [messageEncoding, setMessageEncoding] =
    useState<ByteTextEncoding>("utf8");
  const [signatureEncoding, setSignatureEncoding] =
    useState<RsaSignatureEncoding>("base64");
  const [isProcessing, setIsProcessing] = useState(false);
  const [announcement, announce] = useAnnouncer();
  const [success, setSuccess] = useState<string | null>(null);

  const keyLabel = useMemo(
    () => (mode === "sign" ? "Private Key (PEM)" : "Public Key (PEM)"),
    [mode],
  );

  const keyPlaceholder = useMemo(
    () =>
      mode === "sign"
        ? "-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----"
        : "-----BEGIN PUBLIC KEY-----\\n...\\n-----END PUBLIC KEY-----",
    [mode],
  );

  const messageLabel =
    mode === "sign" ? "Message to Sign" : "Message to Verify";
  const signatureLabel =
    mode === "sign" ? "Signature Output" : "Signature to Verify";

  // Each Clear empties its own field and the result computed from it. In
  // sign mode the signature is that result; in verify mode it is an input
  // with its own field, so it stays.
  const clearResult = useCallback(() => {
    if (mode === "sign") {
      setGenerated("");
      setSignedWith("");
    }
    setRanWith("");
    setSuccess(null);
    setError(null);
  }, [mode, setError]);

  const clearMessage = useCallback(() => {
    setMessage("");
    clearResult();
  }, [clearResult]);

  const clearKey = useCallback(() => {
    setKeyPem("");
    clearResult();
  }, [clearResult]);

  const applyPasteMessage = useCallback(
    (text: string) => {
      setMessage(text);
      setError(null);
      setSuccess(null);
    },
    [setError],
  );
  const {
    paste: handlePasteMessage,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(message, applyPasteMessage);

  // Signing produces the signature textarea; verifying produces a status
  // message, and keeps verification edits separate from the generated output.
  const [resultRef, focusResultOnNextRender] = useFocusResult<HTMLElement>();

  // What the result on screen was computed from. A verdict on other inputs is
  // hidden rather than left to vouch for text it never checked.
  const inputKey = JSON.stringify([
    mode,
    message,
    keyPem,
    mode === "verify" ? signature : "",
    messageEncoding,
    signatureEncoding,
  ]);
  const [ranWith, setRanWith] = useState("");
  const [signedWith, setSignedWith] = useState("");
  const resultIsCurrent = ranWith === inputKey;

  // Signing and verifying are asynchronous. Any change to what they read
  // (an edit, Paste, Clear, a mode or encoding change) or unmounting
  // abandons the run in flight, so a verdict on old inputs can never be
  // published over the current ones, or beside another verdict.
  const attemptRef = useRef(0);
  useEffect(() => {
    // Runs on mount too, which costs nothing: no run is in flight yet.
    void inputKey;
    attemptRef.current += 1;
    setIsProcessing(false);
  }, [inputKey]);
  useEffect(() => {
    return () => {
      attemptRef.current += 1;
    };
  }, []);

  const handleExecute = useCallback(async () => {
    if (isProcessing) return;
    const attempt = ++attemptRef.current;
    const current = () => attempt === attemptRef.current;
    announce("");
    setRanWith(inputKey);
    setSuccess(null);
    setError(null);

    if (!message.trim()) {
      setError("Message is required");
      return;
    }

    if (!keyPem.trim()) {
      setError(
        mode === "sign"
          ? "Private key PEM is required"
          : "Public key PEM is required",
      );
      return;
    }

    if (mode === "verify" && !signature.trim()) {
      setError("Signature is required for verification");
      return;
    }

    if (
      message.length > MAX_INPUT_SIZE ||
      keyPem.length > MAX_INPUT_SIZE ||
      (mode === "verify" && signature.length > MAX_INPUT_SIZE)
    ) {
      setError("Input exceeds 1MB — reduce input size before processing");
      return;
    }

    setIsProcessing(true);

    try {
      if (mode === "sign") {
        const nextSignature = await signRsaSha256(message, keyPem, {
          messageEncoding,
          signatureEncoding,
        });
        if (!current()) return;
        setSignedWith(inputKey);
        setGenerated(nextSignature);
        setSuccess("Signature generated");
        focusResultOnNextRender();
        announce("Signature generated.");
      } else {
        const valid = await verifyRsaSha256(message, signature, keyPem, {
          messageEncoding,
          signatureEncoding,
        });
        if (!current()) return;

        // One verdict at a time: setting one clears the other.
        if (valid) {
          setError(null);
          setSuccess("Signature is valid");
          announce("Signature is valid.");
          focusResultOnNextRender();
        } else {
          // The AlertBox carries role="alert", which announces this already.
          setSuccess(null);
          setError("Signature is invalid");
        }
      }
    } catch (e) {
      if (!current()) return;
      setSuccess(null);
      setError(
        e instanceof Error ? e.message : "Failed to process RSA operation",
      );
    } finally {
      if (current()) setIsProcessing(false);
    }
  }, [
    inputKey,
    isProcessing,
    announce,
    focusResultOnNextRender,
    keyPem,
    message,
    messageEncoding,
    mode,
    setError,
    signature,
    signatureEncoding,
  ]);

  useRunShortcut(handleExecute, !isProcessing);

  // Back can show this page as it was left, so the private key and what was
  // made with it go first. Both modes share the key field, so anything in it
  // but a public key is treated as private. `ranWith` and `signedWith` hold a
  // copy of the key too.
  useWipeOnPageHide(() => {
    cancelPaste();
    attemptRef.current += 1;
    setIsProcessing(false);
    if (!isOnlyRsaPublicKeyPem(keyPem)) setKeyPem("");
    setGenerated("");
    setSignedWith("");
    setRanWith("");
    setSuccess(null);
    setError(null);
    announce("");
  });

  const runActions = (
    <ToolActions>
      <Button
        type="button"
        onClick={handleExecute}
        // Not `disabled`: that would drop focus to the page mid-run. The
        // handler ignores a second press until the first one answers.
        aria-disabled={isProcessing}
        aria-keyshortcuts="Meta+Enter Control+Enter"
      >
        <FontAwesomeIcon
          icon={faFilePen}
          className="h-3 w-3"
          aria-hidden="true"
        />
        {isProcessing ? "Working..." : mode === "sign" ? "Sign" : "Verify"}
        <RunShortcutHint />
      </Button>
    </ToolActions>
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/rsa")}
        description="Sign and verify messages with RSA (SHA-256) using PEM keys"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Operation">
              <SegmentedControl
                value={mode}
                onChange={(value) => {
                  setMode(value as Mode);
                  setError(null);
                  setSuccess(null);
                }}
                ariaLabel="RSA operation"
                options={[
                  { value: "sign", label: "Sign" },
                  { value: "verify", label: "Verify" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Message Encoding" htmlFor="rsa-message-encoding">
            <ToolbarSelect
              id="rsa-message-encoding"
              value={messageEncoding}
              onChange={(value) =>
                setMessageEncoding(value as ByteTextEncoding)
              }
              options={TEXT_ENCODING_OPTIONS}
            />
          </ToolbarGroup>

          <ToolbarGroup
            label="Signature Encoding"
            htmlFor="rsa-signature-encoding"
          >
            <ToolbarSelect
              id="rsa-signature-encoding"
              value={signatureEncoding}
              onChange={(value) =>
                setSignatureEncoding(value as RsaSignatureEncoding)
              }
              options={[...signatureEncodingOptions]}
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
          {mode === "verify" && resultIsCurrent && (success || error) && (
            // Focus lands here, by script only, after a valid verdict. It
            // draws the global focus outline whenever it has focus: Firefox
            // does not count script focus after Ctrl+Enter as keyboard
            // focus, so :focus-visible alone would leave no visible focus.
            <div
              ref={resultRef as React.RefObject<HTMLDivElement>}
              tabIndex={-1}
              className="space-y-2 rounded-md focus:outline-2 focus:outline-offset-2 focus:outline-ring"
            >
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
            </div>
          )}

          {mode === "sign" && success && resultIsCurrent && (
            <AlertBox variant="success" role="presentation">
              <span>{success}</span>
            </AlertBox>
          )}

          {mode === "sign" && error && resultIsCurrent && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader label={messageLabel} htmlFor="rsa-message">
              <InputActions
                onPaste={handlePasteMessage}
                onClear={message ? clearMessage : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="rsa-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter message to sign or verify..."
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
            />
          </section>

          <section>
            <ToolFieldHeader label={keyLabel} htmlFor="rsa-key">
              <InputActions onClear={keyPem ? clearKey : undefined} />
            </ToolFieldHeader>
            <Textarea
              id="rsa-key"
              value={keyPem}
              onChange={(e) => setKeyPem(e.target.value)}
              placeholder={keyPlaceholder}
              rows={8}
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
              aria-describedby="rsa-key-hint"
            />
            <ToolHint id="rsa-key-hint">
              PKCS#8 private keys and SPKI public keys in PEM format. The hash
              is always SHA-256.
            </ToolHint>
          </section>

          {mode === "sign" && runActions}
          <section>
            <ToolFieldHeader label={signatureLabel} htmlFor="rsa-signature">
              {mode === "sign" && signature && <CopyButton text={signature} />}
            </ToolFieldHeader>
            {mode === "sign" && signature && signedWith !== inputKey && (
              <ToolOutdatedNote>
                The message, key or encoding changed after this was signed. Sign
                again to update it.
              </ToolOutdatedNote>
            )}
            <Textarea
              id="rsa-signature"
              ref={
                mode === "sign"
                  ? (resultRef as React.RefObject<HTMLTextAreaElement>)
                  : undefined
              }
              value={signature}
              onChange={(e) => {
                setVerificationInput(e.target.value);
              }}
              readOnly={mode === "sign"}
              placeholder={
                mode === "sign"
                  ? "Signature output will appear here"
                  : "Paste signature to verify"
              }
              rows={5}
              className="font-mono min-h-40"
              spellCheck={false}
            />
          </section>
          {mode === "verify" && runActions}
        </ToolBody>
        <ToolLiveRegion
          message={resultIsCurrent && success ? announcement : ""}
        />
      </ToolCard>

      <ToolFootnote>
        Uses Web Crypto <code>RSASSA-PKCS1-v1_5</code> with SHA-256. Private
        keys never leave your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
