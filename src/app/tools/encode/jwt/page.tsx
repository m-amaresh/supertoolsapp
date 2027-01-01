"use client";

import { faFlask } from "@fortawesome/free-solid-svg-icons/faFlask";
import { faKey } from "@fortawesome/free-solid-svg-icons/faKey";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons/faShieldHalved";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { InputActions } from "@/components/tool/InputActions";
import {
  ToolAction,
  ToolEmptyState,
  ToolFieldHeader,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolCodeBlock,
  ToolFootnote,
  ToolHeader,
  ToolHint,
  ToolLiveRegion,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { inlineLink } from "@/components/ui/inline-link";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import { decodeJwt, msUntilExpiryChange } from "@/lib/jwt";
import { toolName } from "@/lib/tools";

const SAMPLE_HEADER = { alg: "HS256", typ: "JWT" };
const SAMPLE_PAYLOAD = {
  sub: "1234567890",
  name: "John Doe",
  iat: 1516239022,
};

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

export default function JwtDecoder() {
  const [{ input }, { setInput, handleClear }] = useToolState();

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const oversized = input.length > MAX_INPUT_SIZE;
  // Set when the clock may have crossed the token's exp, so the verdict is
  // recomputed with the current time, not the time of the last edit.
  const [clockCheckedAt, setClockCheckedAt] = useState(0);
  const result = useMemo(
    () =>
      oversized ? null : decodeJwt(input, Math.max(Date.now(), clockCheckedAt)),
    [input, oversized, clockCheckedAt],
  );

  const expiresAtMs = result?.expiresAt?.getTime() ?? null;
  const isExpired = result?.isExpired ?? null;
  useEffect(() => {
    if (expiresAtMs === null || isExpired !== false) return;
    const refresh = () => setClockCheckedAt(Date.now());
    // A wait past setTimeout's ~24.8-day limit is capped, so the timer arms
    // itself again until the expiry instant has actually passed.
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      const wait = msUntilExpiryChange(new Date(expiresAtMs), Date.now());
      timer = setTimeout(() => {
        if (Date.now() < expiresAtMs) arm();
        else refresh();
      }, wait ?? 0);
    };
    arm();
    // Timers pause in background tabs; recheck when the tab is shown.
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [expiresAtMs, isExpired]);

  const announcement = useAnnouncement(
    result?.decoded
      ? `JWT decoded. Algorithm ${String(result.decoded.header.alg ?? "unknown")}.`
      : "",
    500,
    input,
  );

  const {
    paste: handlePaste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(input, setInput);

  // Back can show this page as it was left. A token is a credential, so it
  // and everything decoded from it go first.
  useWipeOnPageHide(() => {
    cancelPaste();
    handleClear();
  });

  const handleSample = useCallback(() => {
    const header = btoa(JSON.stringify(SAMPLE_HEADER))
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    const payload = btoa(JSON.stringify(SAMPLE_PAYLOAD))
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    setInput(
      `${header}.${payload}.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c`,
    );
  }, [setInput]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/jwt")}
        description="Decode JSON Web Tokens to inspect header, payload, and expiration"
      />

      <ToolCard>
        <ToolStatusStack>
          {pasteError && (
            <AlertBox variant="error">
              <span>
                Clipboard access denied — use Ctrl+V / Cmd+V to paste directly.
              </span>
            </AlertBox>
          )}
          {result?.decoded && (
            <AlertBox variant="warn">
              <span>
                Signature not verified — this tool decodes JWTs but does not
                validate token integrity.
              </span>
            </AlertBox>
          )}
          {oversized && (
            <AlertBox variant="warn">
              <span>Input exceeds 1MB — reduce input size to decode.</span>
            </AlertBox>
          )}
          {result?.error && (
            <AlertBox variant="error">
              <span>{result.error}</span>
            </AlertBox>
          )}
          {mounted && result?.decoded && result.isExpired !== null && (
            <AlertBox variant={result.isExpired ? "error" : "success"}>
              <span>
                {result.isExpired ? "Token is expired" : "Token is not expired"}
                {result.expiresAt &&
                  ` — expires ${formatDate(result.expiresAt)}`}
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader label="JWT Token" htmlFor="jwt-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? handleClear : undefined}
              >
                <ToolAction icon={faFlask} onClick={handleSample}>
                  Load sample
                </ToolAction>
              </InputActions>
            </ToolFieldHeader>
            <Textarea
              id="jwt-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste a JWT token here (eyJhbGciOi...)..."
              rows={4}
              className="font-mono min-h-40"
              spellCheck={false}
              aria-describedby="jwt-input-hint"
            />
            <ToolHint id="jwt-input-hint">
              <FontAwesomeIcon
                icon={faShieldHalved}
                className="mr-1.5 size-3"
                aria-hidden="true"
              />
              Decoding only — the signature is not verified.
            </ToolHint>
          </section>
        </ToolBody>

        {result?.decoded ? (
          <div className="border-t border-border">
            {mounted && (result.issuedAt || result.notBefore) && (
              <div className="flex flex-wrap gap-4 px-4 pt-3">
                {result.issuedAt && (
                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium">Issued:</span>{" "}
                    {formatDate(result.issuedAt)}
                  </div>
                )}
                {result.notBefore && (
                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium">Not before:</span>{" "}
                    {formatDate(result.notBefore)}
                  </div>
                )}
              </div>
            )}

            <div className="p-4 pb-0">
              <ToolFieldHeader label="Header">
                <CopyButton text={result.decoded.headerRaw} />
              </ToolFieldHeader>
              <ToolCodeBlock>{result.decoded.headerRaw}</ToolCodeBlock>
            </div>

            <div className="p-4">
              <ToolFieldHeader label="Payload">
                <CopyButton text={result.decoded.payloadRaw} />
              </ToolFieldHeader>
              <ToolCodeBlock>{result.decoded.payloadRaw}</ToolCodeBlock>
            </div>

            <div className="px-4 pb-4">
              <ToolFieldHeader label="Signature">
                <CopyButton text={result.decoded.signature} />
              </ToolFieldHeader>
              <ToolCodeBlock className="break-all whitespace-pre-wrap">
                {result.decoded.signature}
              </ToolCodeBlock>
            </div>
          </div>
        ) : (
          !result?.error &&
          !input && (
            <ToolEmptyState icon={faKey} className="mx-4 mb-4">
              The decoded token appears here as you type
            </ToolEmptyState>
          )
        )}
        <ToolLiveRegion message={result?.decoded ? announcement : ""} />
      </ToolCard>

      <ToolFootnote>
        Decodes JWT tokens locally without checking the signature. To verify
        one, use the{" "}
        <Link
          prefetch={false}
          href="/tools/encode/jwt-verify"
          className={`inline-flex min-h-6 items-center ${inlineLink}`}
        >
          JWT Verifier &amp; Signer
        </Link>
        . All processing happens in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
