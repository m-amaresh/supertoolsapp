"use client";

import { faClock } from "@fortawesome/free-solid-svg-icons/faClock";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { useClipboard } from "@/hooks/useClipboard";
import { toolName } from "@/lib/tools";
import {
  DEFAULT_TOTP,
  decodeSecret,
  groupCode,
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

interface Codes {
  counter: number;
  current: string;
  next: string;
}

export default function TotpGenerator() {
  const { readText, pasteError } = useClipboard();
  const [input, setInput] = useState("");
  const [settings, setSettings] = useState<TotpSettings>(DEFAULT_TOTP);
  const [now, setNow] = useState(() => Date.now());
  const [codes, setCodes] = useState<Codes | null>(null);

  // A pasted otpauth:// link carries its own secret and settings.
  const parsed = useMemo(() => {
    const trimmed = input.trim();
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
  const error =
    parsed && !parsed.ok
      ? parsed.message
      : decoded && !decoded.ok
        ? decoded.message
        : null;

  const update = useCallback((value: string) => {
    setInput(value);
    const link = value.trim();
    if (link.toLowerCase().startsWith("otpauth:")) {
      const result = parseOtpauthUri(link);
      if (result.ok) setSettings(result.settings);
    }
  }, []);

  // One tick a second while there is a key; the code itself only changes
  // when the time step does.
  useEffect(() => {
    if (!key) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [key]);

  const counter = totpCounter(now, settings.period);
  useEffect(() => {
    if (!key) {
      setCodes(null);
      return;
    }
    let active = true;
    const at = counter * settings.period * 1000;
    Promise.all([
      totp(key, at, settings),
      totp(key, at + settings.period * 1000, settings),
    ]).then(
      ([current, next]) => {
        if (active) setCodes({ counter, current, next });
      },
      () => {
        if (active) setCodes(null);
      },
    );
    return () => {
      active = false;
    };
  }, [counter, key, settings]);

  const remaining = secondsRemaining(now, settings.period);
  const shown = codes && key ? codes : null;

  // Digits read one by one, and announced once per new code.
  const announcement = useAnnouncement(
    shown ? `Code ${shown.current.split("").join(" ")}.` : "",
    300,
    shown ? `${shown.counter}|${shown.current}` : "",
  );

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) update(text);
  }, [readText, update]);

  const clear = useCallback(() => {
    setInput("");
    setSettings(DEFAULT_TOTP);
  }, []);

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
              {label && <ToolMeta className="mr-1">{label}</ToolMeta>}
              <CopyButton text={shown.current} />
            </ToolFieldHeader>
            <output
              className="block font-mono text-4xl font-semibold tracking-wider text-foreground tabular-nums"
              data-slot="totp-code"
            >
              {groupCode(shown.current)}
            </output>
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
              Changes in {remaining} s · next code {groupCode(shown.next)}
            </ToolMeta>
          </div>
        ) : (
          !error && (
            <ToolEmptyState icon={faClock} className="mx-4 mb-4">
              The current code appears here as you type
            </ToolEmptyState>
          )
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Codes follow RFC 6238 and are computed with Web Crypto from your
        device&apos;s clock, so they match your authenticator only if the clock
        is right. The secret stays in this tab: it is not saved, logged or sent
        anywhere. Anyone with the secret can make your codes, so treat it like a
        password and avoid pasting it on a shared computer.
      </ToolFootnote>
    </ToolPage>
  );
}
