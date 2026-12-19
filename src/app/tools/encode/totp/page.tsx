"use client";

import { faClock } from "@fortawesome/free-solid-svg-icons/faClock";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarGroup, ToolbarSelect } from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import { ToolEmptyState, ToolFieldHeader } from "@/components/tool/ToolFields";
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
import { Input } from "@/components/ui/input";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { toolName } from "@/lib/tools";
import {
  DEFAULT_TOTP,
  decodeSecret,
  groupCode,
  MAX_TOTP_INPUT,
  parseOtpauthUri,
  secondsRemaining,
  type TotpAlgorithm,
  type TotpSettings,
  totp,
  totpCounter,
} from "@/lib/totp";

const algorithmOptions: { value: TotpAlgorithm; label: string }[] = [
  { value: "SHA-1", label: "SHA-1 (standard)" },
  { value: "SHA-256", label: "SHA-256" },
  { value: "SHA-512", label: "SHA-512" },
];
const digitOptions = [
  { value: "6", label: "6 digits" },
  { value: "8", label: "8 digits" },
];
const periodOptions = [
  { value: "30", label: "30 seconds" },
  { value: "60", label: "60 seconds" },
];

/** What one computation was for, so a late answer can be matched to it. */
interface CodeRequest {
  key: Uint8Array;
  settings: TotpSettings;
  counter: number;
}

type Computed = CodeRequest &
  ({ ok: true; current: string; next: string } | { ok: false });

function sameRequest(a: CodeRequest, b: CodeRequest): boolean {
  return (
    a.key === b.key &&
    a.settings.algorithm === b.settings.algorithm &&
    a.settings.digits === b.settings.digits &&
    a.settings.period === b.settings.period
  );
}

const CRYPTO_ERROR =
  "This browser could not compute the code with Web Crypto. Try again, or use another browser.";

export default function TotpGenerator() {
  const [input, setInput] = useState("");
  const [settings, setSettings] = useState<TotpSettings>(DEFAULT_TOTP);
  const [now, setNow] = useState(() => Date.now());
  const [computed, setComputed] = useState<Computed | null>(null);

  // A pasted otpauth:// link carries its own secret and settings. Input over
  // the limit is not parsed at all; decodeSecret reports its length.
  const parsed = useMemo(() => {
    const trimmed = input.trim();
    if (input.length > MAX_TOTP_INPUT) return null;
    if (!trimmed.toLowerCase().startsWith("otpauth:")) return null;
    return parseOtpauthUri(trimmed);
  }, [input]);

  const secret = parsed?.ok ? parsed.secret : parsed ? "" : input;
  const decoded = useMemo(
    () =>
      input.trim() && (!parsed || parsed.ok) ? decodeSecret(secret) : null,
    [input, parsed, secret],
  );
  const key = decoded?.ok ? decoded.key : null;

  // A replaced key is zeroed. Zeroing in the effect's own cleanup would
  // also run on React's development re-mount and leave a zeroed key in use,
  // so the previous key is wiped when the next one arrives, and on unmount
  // only once no re-mount followed. Web Crypto copies the key when it is
  // imported, so a computation already started is unaffected. The text in
  // the field is a string, which a page cannot wipe.
  const keyRef = useRef<Uint8Array | null>(null);
  useEffect(() => {
    const previous = keyRef.current;
    if (previous && previous !== key) previous.fill(0);
    keyRef.current = key;
  }, [key]);
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      queueMicrotask(() => {
        if (!mountedRef.current) keyRef.current?.fill(0);
      });
    };
  }, []);
  const inputError =
    parsed && !parsed.ok
      ? parsed.message
      : decoded && !decoded.ok
        ? decoded.message
        : null;
  const warning = decoded?.ok ? decoded.warning : undefined;

  const update = useCallback((value: string) => {
    setInput(value);
    if (value.length > MAX_TOTP_INPUT) return;
    const link = value.trim();
    if (link.toLowerCase().startsWith("otpauth:")) {
      const result = parseOtpauthUri(link);
      if (result.ok) setSettings(result.settings);
    }
  }, []);

  // One tick per clock second while there is a key, scheduled just after
  // each second boundary rather than every 1000 ms from whenever the key was
  // entered: an interval started at x.9 s would keep showing an expired code
  // for 0.9 s after every time step. Returning to the tab or window refreshes
  // at once, since background timers are throttled.
  useEffect(() => {
    if (!key) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      timer = setTimeout(tick, 1000 - (time % 1000) + 5);
    };
    const refresh = () => {
      clearTimeout(timer);
      tick();
    };
    tick();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [key]);

  const counter = totpCounter(now, settings.period);
  useEffect(() => {
    // Without a key nothing computed for an earlier one is kept, key
    // included.
    if (!key) {
      setComputed(null);
      return;
    }
    let active = true;
    const request = { key, settings, counter };
    const at = counter * settings.period * 1000;
    Promise.all([
      totp(key, at, settings),
      totp(key, at + settings.period * 1000, settings),
    ]).then(
      ([current, next]) => {
        if (active) setComputed({ ...request, ok: true, current, next });
      },
      () => {
        if (active) setComputed({ ...request, ok: false });
      },
    );
    return () => {
      active = false;
    };
  }, [counter, key, settings]);

  const remaining = secondsRemaining(now, settings.period);
  // Only what was computed for this key and these settings is shown, so a
  // code for the previous secret never sits under the new one while the new
  // one is worked out. At a time-step change the previous run's "next" code
  // is already the current one.
  const matching =
    computed && key && sameRequest(computed, { key, settings, counter })
      ? computed
      : null;
  const shown =
    matching?.ok && matching.counter === counter
      ? { counter, current: matching.current, next: matching.next }
      : matching?.ok && matching.counter + 1 === counter
        ? { counter, current: matching.next, next: null }
        : null;
  const cryptoFailed = matching !== null && !matching.ok;
  const error = inputError ?? (cryptoFailed ? CRYPTO_ERROR : null);

  // Digits read one by one, and announced once per new code.
  const announcement = useAnnouncement(
    shown ? `Code ${shown.current.split("").join(" ")}.` : "",
    300,
    shown ? `${shown.counter}|${shown.current}` : "",
  );

  const {
    paste: handlePaste,
    pasteError,
    cancel: cancelPaste,
  } = useGuardedPaste(input, update);

  // Leaving for another document can keep this one in the back/forward
  // cache, where unmount never runs. Drop the secret, its codes and their
  // announcement before the page is frozen, synchronously, so Back shows an
  // empty field. The settings are the user's and stay.
  useEffect(() => {
    const onPageHide = () => {
      cancelPaste();
      keyRef.current?.fill(0);
      flushSync(() => {
        setInput("");
        setComputed(null);
      });
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [cancelPaste]);

  // Only the field: the options are the user's, even when a link set them.
  const clear = useCallback(() => setInput(""), []);

  const setSetting =
    <K extends keyof TotpSettings>(name: K) =>
    (value: string) =>
      setSettings((current) => ({
        ...current,
        [name]: name === "algorithm" ? value : Number(value),
      }));

  const label =
    parsed?.ok && (parsed.issuer || parsed.account)
      ? [parsed.issuer, parsed.account].filter(Boolean).join(" · ")
      : null;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/totp")}
        description="Generate the current 2FA code from a TOTP secret or otpauth:// link, like an authenticator app"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Algorithm" htmlFor="totp-algorithm">
              <ToolbarSelect
                id="totp-algorithm"
                value={settings.algorithm}
                onChange={setSetting("algorithm")}
                options={algorithmOptions}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Digits" htmlFor="totp-digits">
            <ToolbarSelect
              id="totp-digits"
              value={String(settings.digits)}
              onChange={setSetting("digits")}
              options={digitOptions}
            />
          </ToolbarGroup>
          <ToolbarGroup label="Period" htmlFor="totp-period">
            <ToolbarSelect
              id="totp-period"
              value={String(settings.period)}
              onChange={setSetting("period")}
              options={periodOptions}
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
          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
          {!error && warning && (
            <AlertBox variant="warn">
              <span>{warning}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader
              label="Secret Key or otpauth Link"
              htmlFor="totp-secret"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input ? clear : undefined}
              />
            </ToolFieldHeader>
            <Input
              id="totp-secret"
              value={input}
              onChange={(e) => update(e.target.value)}
              placeholder="JBSW Y3DP EHPK 3PXP or otpauth://totp/…"
              className="h-10 font-mono"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="totp-secret-hint"
            />
            <ToolHint id="totp-secret-hint">
              The Base32 key shown under a 2FA QR code (spaces and lowercase are
              fine), or the otpauth:// link inside it, which also sets the
              options.
            </ToolHint>
          </section>
        </ToolBody>

        {shown ? (
          <div className="border-t border-border px-4 py-4">
            <ToolFieldHeader label="Current Code">
              <CopyButton text={shown.current} />
            </ToolFieldHeader>
            {label && (
              <ToolMeta className="mb-1 block wrap-anywhere">{label}</ToolMeta>
            )}
            <div
              className="block font-mono text-lg font-semibold tracking-wider text-foreground tabular-nums"
              data-slot="totp-code"
            >
              {groupCode(shown.current)}
            </div>
            <div
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
              aria-hidden="true"
            >
              <div
                className="h-full bg-primary"
                style={{ width: `${(remaining / settings.period) * 100}%` }}
              />
            </div>
            <ToolMeta className="mt-2 block tabular-nums">
              Changes in {remaining} s
              {shown.next && ` · next code ${groupCode(shown.next)}`}
            </ToolMeta>
          </div>
        ) : (
          !error && (
            <ToolEmptyState icon={faClock} className="mx-4 mb-4">
              The current code appears here as you type
            </ToolEmptyState>
          )
        )}
        <ToolLiveRegion message={key ? announcement : ""} />
      </ToolCard>

      <ToolFootnote>
        Codes follow RFC 6238 and are computed with Web Crypto from your
        device&apos;s clock, so they match your authenticator only if the clock
        is right. The input limit is 2,048 characters. The secret stays in this
        tab: it is not saved, logged or sent anywhere. Anyone with the secret
        can make your codes, so treat it like a password and avoid pasting it on
        a shared computer.
      </ToolFootnote>
    </ToolPage>
  );
}
