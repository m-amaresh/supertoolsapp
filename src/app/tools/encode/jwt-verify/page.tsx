"use client";

import { faFlask } from "@fortawesome/free-solid-svg-icons/faFlask";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons/faShieldHalved";
import { faSignature } from "@fortawesome/free-solid-svg-icons/faSignature";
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
  ToolAction,
  ToolActions,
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
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  type HmacSecretEncoding,
  JWS_ALGORITHMS,
  type JwsAlgorithm,
  signJwt,
  tokenAlgorithm,
  usesSecret,
  type VerifyJwtResult,
  verifyJwt,
} from "@/lib/jwt-sign";
import { toolName } from "@/lib/tools";

type Mode = "verify" | "sign";

const PATH = "/tools/encode/jwt-verify";

const ALGORITHM_OPTIONS = JWS_ALGORITHMS.map((alg) => ({
  value: alg,
  label: alg,
}));

const SECRET_ENCODING_OPTIONS = [
  { value: "utf8", label: "UTF-8" },
  { value: "base64", label: "Base64" },
  { value: "base64url", label: "Base64URL" },
  { value: "hex", label: "Hex" },
];

const DEFAULT_HEADER = '{\n  "typ": "JWT"\n}';
const SAMPLE_SECRET = "supertools-sample-secret-with-at-least-32-bytes";
const SAMPLE_PAYLOAD = '{\n  "sub": "1234567890",\n  "name": "Ada Lovelace"\n}';

function formatDate(date: Date): string {
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
}

export default function JwtVerifyPage() {
  const [mode, setMode] = useState<Mode>("verify");
  const [token, setToken] = useState("");
  const [header, setHeader] = useState(DEFAULT_HEADER);
  const [payload, setPayload] = useState("");
  const [key, setKey] = useState("");
  const [signAlg, setSignAlg] = useState<JwsAlgorithm>("HS256");
  const [secretEncoding, setSecretEncoding] =
    useState<HmacSecretEncoding>("utf8");

  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState<VerifyJwtResult | null>(null);
  const [signed, setSigned] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [announcement, announce] = useAnnouncer();
  const [resultRef, focusResultOnNextRender] = useFocusResult<HTMLElement>();

  // Any edit, mode change or Clear supersedes a run still in flight, and a
  // result for inputs that have since changed is no longer a result.
  const attempt = useRef(0);
  useEffect(
    () => () => {
      attempt.current += 1;
    },
    [],
  );
  const cancelPending = useCallback(() => {
    attempt.current += 1;
    setIsProcessing(false);
  }, []);
  const invalidate = useCallback(() => {
    cancelPending();
    announce("");
    setError(null);
    setVerified(null);
    setSigned("");
    setWarnings([]);
  }, [cancelPending, announce]);

  const edit =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      invalidate();
    };

  const detectedAlg = useMemo(
    () => (token.length > MAX_INPUT_SIZE ? null : tokenAlgorithm(token)),
    [token],
  );
  const activeAlg = mode === "sign" ? signAlg : detectedAlg;
  const needsSecret = activeAlg !== null && usesSecret(activeAlg);

  const keyLabel = needsSecret
    ? "Secret"
    : mode === "sign"
      ? "Private Key (PEM or JWK)"
      : "Public Key (PEM, JWK or JWK Set)";
  const keyPlaceholder = needsSecret
    ? "Shared secret used to compute the HMAC"
    : mode === "sign"
      ? "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
      : "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----\n\nor a JWK / JWK Set as JSON";

  const applyPasteToken = useCallback(
    (text: string) => {
      setToken(text);
      invalidate();
    },
    [invalidate],
  );
  const {
    paste: handlePasteToken,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(token, applyPasteToken, cancelPending);

  // Back can show this page as it was left, so the key, the tokens (which
  // are credentials too) and the results go first.
  useWipeOnPageHide(() => {
    cancelPaste();
    setKey("");
    setToken("");
    invalidate();
  });

  const handleSample = useCallback(async () => {
    cancelPaste();
    invalidate();
    const current = attempt.current;
    if (mode === "sign") {
      setKey(SAMPLE_SECRET);
      setSecretEncoding("utf8");
      setSignAlg("HS256");
      setHeader(DEFAULT_HEADER);
      setPayload(SAMPLE_PAYLOAD);
      return;
    }
    try {
      const { token: sample } = await signJwt({
        alg: "HS256",
        header: DEFAULT_HEADER,
        payload: SAMPLE_PAYLOAD,
        key: SAMPLE_SECRET,
      });
      if (current !== attempt.current) return;
      setKey(SAMPLE_SECRET);
      setSecretEncoding("utf8");
      applyPasteToken(sample);
    } catch {
      if (current === attempt.current)
        setError("Could not create the sample token.");
    }
  }, [applyPasteToken, cancelPaste, invalidate, mode]);

  const handleRun = useCallback(async () => {
    if (isProcessing) return;
    invalidate();
    const current = attempt.current;

    if (mode === "verify" && !token.trim()) {
      setError("Token is required");
      return;
    }
    if (mode === "sign" && !payload.trim()) {
      setError("Payload is required");
      return;
    }
    if (!key) {
      setError(needsSecret ? "Secret is required" : "Key is required");
      return;
    }
    if ([token, header, payload, key].some((v) => v.length > MAX_INPUT_SIZE)) {
      setError("Input exceeds 1MB — reduce input size before processing");
      return;
    }

    setIsProcessing(true);
    try {
      if (mode === "verify") {
        const result = await verifyJwt({ token, key, secretEncoding });
        if (current !== attempt.current) return;
        setVerified(result);
        setWarnings(result.warnings);
        if (result.valid) {
          announce(`Signature verified. ${result.alg}.`);
          focusResultOnNextRender();
        }
        // An invalid result renders as role="alert", which announces itself.
      } else {
        const result = await signJwt({
          alg: signAlg,
          header,
          payload,
          key,
          secretEncoding,
        });
        if (current !== attempt.current) return;
        setSigned(result.token);
        setWarnings(result.warnings);
        announce(`Token signed with ${signAlg}.`);
        focusResultOnNextRender();
      }
    } catch (e) {
      if (current !== attempt.current) return;
      setError(e instanceof Error ? e.message : "Operation failed");
    } finally {
      if (current === attempt.current) setIsProcessing(false);
    }
  }, [
    announce,
    focusResultOnNextRender,
    isProcessing,
    header,
    invalidate,
    key,
    mode,
    needsSecret,
    payload,
    secretEncoding,
    signAlg,
    token,
  ]);

  useRunShortcut(handleRun, !isProcessing);

  const actionLabel = mode === "verify" ? "Verify" : "Sign";

  const runActions = (
    <ToolActions>
      <Button
        type="button"
        onClick={handleRun}
        aria-disabled={isProcessing}
        aria-keyshortcuts="Meta+Enter Control+Enter"
      >
        <FontAwesomeIcon
          icon={mode === "verify" ? faShieldHalved : faSignature}
          className="h-3 w-3"
          aria-hidden="true"
        />
        {isProcessing ? "Working..." : actionLabel}
        <RunShortcutHint />
      </Button>
      <ToolAction icon={faFlask} onClick={handleSample}>
        {mode === "verify"
          ? "Load sample token and key"
          : "Load all sample inputs"}
      </ToolAction>
    </ToolActions>
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName(PATH)}
        description="Verify JWT signatures and sign new tokens with HMAC, RSA, ECDSA or EdDSA keys"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Operation">
              <SegmentedControl
                value={mode}
                onChange={(value) => {
                  setMode(value as Mode);
                  invalidate();
                }}
                ariaLabel="JWT operation"
                options={[
                  { value: "verify", label: "Verify" },
                  { value: "sign", label: "Sign" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          {mode === "sign" && (
            <ToolbarGroup label="Algorithm" htmlFor="jwt-verify-alg">
              <ToolbarSelect
                id="jwt-verify-alg"
                value={signAlg}
                onChange={edit((value: string) =>
                  setSignAlg(value as JwsAlgorithm),
                )}
                options={ALGORITHM_OPTIONS}
              />
            </ToolbarGroup>
          )}

          {needsSecret && (
            <ToolbarGroup
              label="Secret Encoding"
              htmlFor="jwt-verify-secret-encoding"
            >
              <ToolbarSelect
                id="jwt-verify-secret-encoding"
                value={secretEncoding}
                onChange={edit((value: string) =>
                  setSecretEncoding(value as HmacSecretEncoding),
                )}
                options={SECRET_ENCODING_OPTIONS}
              />
            </ToolbarGroup>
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
          {mode === "sign" && error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
          {mode === "sign" && warnings.length > 0 && (
            <AlertBox variant="warn">
              <span>{warnings.join(" ")}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          {mode === "verify" ? (
            <>
              <section>
                <ToolFieldHeader
                  label="Token to Verify"
                  htmlFor="jwt-verify-token"
                >
                  <InputActions
                    onPaste={handlePasteToken}
                    onClear={token ? () => edit(setToken)("") : undefined}
                  />
                </ToolFieldHeader>
                <Textarea
                  id="jwt-verify-token"
                  value={token}
                  onChange={(e) => edit(setToken)(e.target.value)}
                  placeholder="Paste a JWT (eyJhbGciOi...), with or without Bearer"
                  rows={4}
                  className="font-mono min-h-32 break-all"
                  spellCheck={false}
                />
                <ToolMeta className="mt-2 block">
                  {detectedAlg
                    ? `Algorithm from the token header: ${detectedAlg}`
                    : "The algorithm is read from the token header"}
                </ToolMeta>
              </section>

              <section>
                <ToolFieldHeader label={keyLabel} htmlFor="jwt-verify-key">
                  <InputActions
                    onClear={key ? () => edit(setKey)("") : undefined}
                  />
                </ToolFieldHeader>
                <Textarea
                  id="jwt-verify-key"
                  value={key}
                  onChange={(e) => edit(setKey)(e.target.value)}
                  placeholder={keyPlaceholder}
                  rows={needsSecret ? 3 : 8}
                  className="font-mono"
                  spellCheck={false}
                  autoComplete="off"
                />
              </section>

              {runActions}
              <section>
                <ToolFieldHeader label="Result" />
                <div
                  ref={resultRef as React.RefObject<HTMLDivElement>}
                  tabIndex={-1}
                  className="space-y-2 outline-none"
                >
                  {error && (
                    <AlertBox variant="error">
                      <span>{error}</span>
                    </AlertBox>
                  )}
                  {verified?.valid && (
                    <AlertBox variant="success" role="presentation">
                      <span>
                        Signature verified ({verified.alg}
                        {verified.kid ? `, kid ${verified.kid}` : ""})
                      </span>
                    </AlertBox>
                  )}
                  {verified && !verified.valid && (
                    <AlertBox variant="error">
                      <span>
                        Signature is invalid
                        {verified.reason ? ` — ${verified.reason}` : ""}
                      </span>
                    </AlertBox>
                  )}
                  {verified?.isExpired && verified.expiresAt && (
                    <AlertBox variant="warn">
                      <span>
                        The token expired {formatDate(verified.expiresAt)}, so a
                        verifier checking exp would reject it.
                      </span>
                    </AlertBox>
                  )}
                  {verified?.isNotYetValid && verified.notBefore && (
                    <AlertBox variant="warn">
                      <span>
                        The token is not valid until{" "}
                        {formatDate(verified.notBefore)} (nbf).
                      </span>
                    </AlertBox>
                  )}
                  {warnings.length > 0 && (
                    <AlertBox variant="warn">
                      <span>{warnings.join(" ")}</span>
                    </AlertBox>
                  )}
                  {!error && !verified && (
                    <p className="rounded-md border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                      Click Verify to check the signature
                    </p>
                  )}
                </div>
              </section>
            </>
          ) : (
            <>
              <section>
                <ToolFieldHeader
                  label="Header Fields"
                  htmlFor="jwt-verify-header"
                >
                  <InputActions
                    onClear={
                      header !== DEFAULT_HEADER
                        ? () => edit(setHeader)(DEFAULT_HEADER)
                        : undefined
                    }
                  />
                </ToolFieldHeader>
                <Textarea
                  id="jwt-verify-header"
                  value={header}
                  onChange={(e) => edit(setHeader)(e.target.value)}
                  placeholder='{ "typ": "JWT", "kid": "..." }'
                  rows={3}
                  className="font-mono"
                  spellCheck={false}
                />
                <ToolMeta className="mt-2 block">
                  alg is set from the Algorithm option and overrides any alg
                  here.
                </ToolMeta>
              </section>

              <section>
                <ToolFieldHeader
                  label="Payload to Sign"
                  htmlFor="jwt-verify-payload"
                >
                  <InputActions
                    onClear={payload ? () => edit(setPayload)("") : undefined}
                  />
                </ToolFieldHeader>
                <Textarea
                  id="jwt-verify-payload"
                  value={payload}
                  onChange={(e) => edit(setPayload)(e.target.value)}
                  placeholder='{ "sub": "123", "exp": 1767225600 }'
                  rows={6}
                  className="font-mono"
                  spellCheck={false}
                />
              </section>

              <section>
                <ToolFieldHeader label={keyLabel} htmlFor="jwt-verify-key">
                  <InputActions
                    onClear={key ? () => edit(setKey)("") : undefined}
                  />
                </ToolFieldHeader>
                <Textarea
                  id="jwt-verify-key"
                  value={key}
                  onChange={(e) => edit(setKey)(e.target.value)}
                  placeholder={keyPlaceholder}
                  rows={needsSecret ? 3 : 8}
                  className="font-mono"
                  spellCheck={false}
                  autoComplete="off"
                />
              </section>

              {runActions}
              <section>
                <ToolFieldHeader label="Signed JWT" htmlFor="jwt-verify-output">
                  {signed && <CopyButton text={signed} />}
                </ToolFieldHeader>
                <Textarea
                  id="jwt-verify-output"
                  ref={resultRef as React.RefObject<HTMLTextAreaElement>}
                  value={signed}
                  readOnly
                  placeholder="Click Sign to create a token"
                  rows={4}
                  className="font-mono min-h-32 break-all"
                  spellCheck={false}
                />
              </section>
            </>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Uses @noble/hashes for HMAC, @noble/curves for ECDSA and EdDSA, and the
        Web Crypto API for RSA. Tokens, secrets and keys never leave your
        browser. Verification checks the signature only; check exp, aud and iss
        against your own policy.
      </ToolFootnote>
    </ToolPage>
  );
}
