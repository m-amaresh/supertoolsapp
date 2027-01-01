"use client";

import { faKey } from "@fortawesome/free-solid-svg-icons/faKey";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons/faShieldHalved";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarCheckbox,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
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
  ToolLabel,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { inlineLink } from "@/components/ui/inline-link";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import { useWipeOnPageHide } from "@/hooks/useWipeOnPageHide";
import {
  estimatePassphraseEntropyBits,
  generatePassphrases,
  loadEffWordlist,
  type PassphraseOptions,
} from "@/lib/passphrase";
import {
  estimateEntropyBits,
  generatePasswords,
  MAX_PASSWORD_COUNT,
  type PasswordOptions,
  passwordSettingsError,
} from "@/lib/password";
import { toolName } from "@/lib/tools";
import { parseNonNegativeInt } from "@/lib/utils";

const lengthOptions = [
  { value: "12", label: "12" },
  { value: "16", label: "16" },
  { value: "20", label: "20" },
  { value: "24", label: "24" },
  { value: "32", label: "32" },
  { value: "48", label: "48" },
  { value: "64", label: "64" },
];

type GeneratorMode = "password" | "passphrase";

const wordCountOptions = [
  { value: "4", label: "4" },
  { value: "5", label: "5" },
  { value: "6", label: "6" },
  { value: "7", label: "7" },
  { value: "8", label: "8" },
  { value: "10", label: "10" },
  { value: "12", label: "12" },
];

// Select values cannot be empty, so separators are keyed by name.
const SEPARATORS: Record<string, string> = {
  hyphen: "-",
  space: " ",
  period: ".",
  underscore: "_",
  none: "",
};

const separatorOptions = [
  { value: "hyphen", label: "Hyphen (-)" },
  { value: "space", label: "Space" },
  { value: "period", label: "Period (.)" },
  { value: "underscore", label: "Underscore (_)" },
  { value: "none", label: "None" },
];

type WordlistState =
  | { status: "idle" | "loading" | "error"; words: null }
  | { status: "ready"; words: readonly string[] };

const countOptions = [
  { value: "1", label: "1" },
  { value: "3", label: "3" },
  { value: "5", label: "5" },
  { value: "10", label: "10" },
  { value: "20", label: "20" },
  { value: "custom", label: "Custom…" },
];

const MIN_PASSWORD_COUNT = 1;

function getStrengthLabel(entropyBits: number): string {
  if (entropyBits >= 100) return "Very strong";
  if (entropyBits >= 80) return "Strong";
  if (entropyBits >= 60) return "Reasonable";
  return "Weak";
}

export default function PasswordGenerator() {
  const [mode, setMode] = useState<GeneratorMode>("password");
  const [length, setLength] = useState("20");
  const [wordCount, setWordCount] = useState("6");
  const [separator, setSeparator] = useState("hyphen");
  const [capitalize, setCapitalize] = useState(false);
  const [includeNumber, setIncludeNumber] = useState(false);
  const [wordlist, setWordlist] = useState<WordlistState>({
    status: "idle",
    words: null,
  });
  const [countMode, setCountMode] = useState("5");
  const [customCount, setCustomCount] = useState("5");
  const [options, setOptions] = useState<Omit<PasswordOptions, "length">>({
    includeUppercase: true,
    includeLowercase: true,
    includeNumbers: true,
    includeSymbols: true,
    excludeSimilar: true,
    excludeChars: "",
  });
  const [announcement, announce] = useAnnouncer();
  const [passwords, setPasswords] = useState<string[]>([]);
  // The batch on screen keeps the strength and settings it was made with, so
  // changing a setting afterwards cannot relabel passwords it did not make.
  const [batchEntropy, setBatchEntropy] = useState(0);
  const [batchMode, setBatchMode] = useState<GeneratorMode>("password");
  const [generatedWith, setGeneratedWith] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fullOptions: PasswordOptions = useMemo(
    () => ({
      ...options,
      length: Number.parseInt(length, 10),
    }),
    [options, length],
  );

  const passphraseOptions: PassphraseOptions = useMemo(
    () => ({
      words: Number.parseInt(wordCount, 10),
      separator: SEPARATORS[separator] ?? "-",
      capitalize,
      includeNumber,
    }),
    [wordCount, separator, capitalize, includeNumber],
  );

  const isPassphrase = mode === "passphrase";

  const entropy = useMemo(
    () =>
      isPassphrase
        ? estimatePassphraseEntropyBits(passphraseOptions)
        : estimateEntropyBits(fullOptions),
    [fullOptions, isPassphrase, passphraseOptions],
  );

  // The wordlist is a separate ~60 KB chunk, fetched only once Passphrase is
  // chosen and cached after that. A failed load is retried the next time
  // Passphrase is chosen.
  useEffect(() => {
    if (!isPassphrase) return;
    let active = true;
    setWordlist((current) =>
      current.status === "ready" ? current : { status: "loading", words: null },
    );
    loadEffWordlist().then(
      (words) => {
        if (active) setWordlist({ status: "ready", words });
      },
      () => {
        if (active) setWordlist({ status: "error", words: null });
      },
    );
    return () => {
      active = false;
    };
  }, [isPassphrase]);

  const countInput = countMode === "custom" ? customCount : countMode;
  const parsedCustomCount = parseNonNegativeInt(countInput);
  const countError =
    parsedCustomCount === null
      ? "Count must be a whole number."
      : parsedCustomCount < MIN_PASSWORD_COUNT ||
          parsedCustomCount > MAX_PASSWORD_COUNT
        ? `Count must be between ${MIN_PASSWORD_COUNT} and ${MAX_PASSWORD_COUNT}.`
        : null;

  const settingsKey = JSON.stringify(
    isPassphrase
      ? [mode, passphraseOptions, countInput]
      : [mode, fullOptions, countInput],
  );
  const outdated = passwords.length > 0 && generatedWith !== settingsKey;

  const [resultRef, focusResultOnNextRender] =
    useFocusResult<HTMLTextAreaElement>();

  const generate = useCallback(() => {
    if (parsedCustomCount === null || countError) {
      setPasswords([]);
      setError(null);
      return;
    }
    if (isPassphrase && wordlist.status !== "ready") return;
    setError(null);
    try {
      const generated =
        isPassphrase && wordlist.words
          ? generatePassphrases(
              passphraseOptions,
              wordlist.words,
              parsedCustomCount,
            )
          : generatePasswords(fullOptions, parsedCustomCount);
      setPasswords(generated);
      setBatchEntropy(entropy);
      setBatchMode(mode);
      setGeneratedWith(settingsKey);
      focusResultOnNextRender();
      announce(
        `${generated.length} ${mode}${generated.length === 1 ? "" : "s"} generated, ${entropy.toFixed(0)} bits each.`,
      );
    } catch (e) {
      setPasswords([]);
      setError(e instanceof Error ? e.message : `Failed to generate ${mode}s`);
    }
  }, [
    announce,
    countError,
    entropy,
    focusResultOnNextRender,
    fullOptions,
    isPassphrase,
    mode,
    parsedCustomCount,
    passphraseOptions,
    settingsKey,
    wordlist,
  ]);

  const settingsError = isPassphrase
    ? null
    : passwordSettingsError(fullOptions);
  const wordlistPending = isPassphrase && wordlist.status !== "ready";
  const canGenerate = !countError && !settingsError && !wordlistPending;

  useRunShortcut(generate, canGenerate);

  const clear = useCallback(() => {
    setPasswords([]);
    setError(null);
    announce("");
  }, [announce]);

  // Back can show this page as it was left, so the generated batch goes
  // first. `generatedWith` holds only settings, which stay.
  useWipeOnPageHide(clear);

  const output = passwords.join("\n");

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/ids/password")}
        description="Cryptographically secure passwords and passphrases using Web Crypto with unbiased random sampling"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Type">
                <SegmentedControl
                  value={mode}
                  onChange={setMode}
                  ariaLabel="Generator type"
                  options={[
                    { value: "password", label: "Password" },
                    { value: "passphrase", label: "Passphrase" },
                  ]}
                />
              </ToolbarGroup>
              {isPassphrase ? (
                <ToolbarGroup label="Words" htmlFor="passphrase-words">
                  <ToolbarSelect
                    id="passphrase-words"
                    value={wordCount}
                    onChange={setWordCount}
                    options={wordCountOptions}
                  />
                </ToolbarGroup>
              ) : (
                <ToolbarGroup label="Length" htmlFor="password-length">
                  <ToolbarSelect
                    id="password-length"
                    value={length}
                    onChange={setLength}
                    options={lengthOptions}
                  />
                </ToolbarGroup>
              )}
              <ToolbarGroup label="Count" htmlFor="password-count">
                <ToolbarSelect
                  id="password-count"
                  value={countMode}
                  onChange={(value) => {
                    setCountMode(value);
                    if (value !== "custom") {
                      setCustomCount(value);
                    }
                  }}
                  options={countOptions}
                />
              </ToolbarGroup>
              {countMode === "custom" && (
                <ToolbarGroup label="Custom">
                  <Input
                    type="text"
                    value={customCount}
                    onChange={(e) => setCustomCount(e.target.value)}
                    aria-label={`Custom ${mode} count`}
                    className="h-9 w-20 font-mono"
                    inputMode="numeric"
                    spellCheck={false}
                  />
                </ToolbarGroup>
              )}
            </>
          }
        >
          <div className="hidden h-4 w-px bg-border sm:block" />

          {isPassphrase ? (
            <div className="flex flex-wrap items-center gap-4">
              <ToolbarGroup label="Separator" htmlFor="passphrase-separator">
                <ToolbarSelect
                  id="passphrase-separator"
                  value={separator}
                  onChange={setSeparator}
                  options={separatorOptions}
                />
              </ToolbarGroup>
              <ToolbarCheckbox
                checked={capitalize}
                onChange={setCapitalize}
                label="Capitalize words"
              />
              <ToolbarCheckbox
                checked={includeNumber}
                onChange={setIncludeNumber}
                label="Add a number"
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <ToolbarCheckbox
                checked={options.includeUppercase}
                onChange={(checked) =>
                  setOptions((previous) => ({
                    ...previous,
                    includeUppercase: checked,
                  }))
                }
                label="Uppercase"
              />
              <ToolbarCheckbox
                checked={options.includeLowercase}
                onChange={(checked) =>
                  setOptions((previous) => ({
                    ...previous,
                    includeLowercase: checked,
                  }))
                }
                label="Lowercase"
              />
              <ToolbarCheckbox
                checked={options.includeNumbers}
                onChange={(checked) =>
                  setOptions((previous) => ({
                    ...previous,
                    includeNumbers: checked,
                  }))
                }
                label="Numbers"
              />
              <ToolbarCheckbox
                checked={options.includeSymbols}
                onChange={(checked) =>
                  setOptions((previous) => ({
                    ...previous,
                    includeSymbols: checked,
                  }))
                }
                label="Symbols"
              />
              <ToolbarCheckbox
                checked={options.excludeSimilar}
                onChange={(checked) =>
                  setOptions((previous) => ({
                    ...previous,
                    excludeSimilar: checked,
                  }))
                }
                label="Exclude similar (Il1O0o)"
              />
            </div>
          )}
        </ToolOptionsBar>

        <ToolStatusStack>
          {countError && (
            <AlertBox variant="error">
              <span>{countError}</span>
            </AlertBox>
          )}

          {settingsError && (
            <AlertBox variant="error">
              <span>{settingsError}</span>
            </AlertBox>
          )}

          {isPassphrase && wordlist.status === "error" && (
            <AlertBox variant="error">
              <span>
                The wordlist could not be loaded. Check your connection, then
                choose Password and Passphrase again to retry.
              </span>
            </AlertBox>
          )}

          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        {!isPassphrase && (
          <ToolBody>
            <div>
              <ToolLabel htmlFor="password-exclude-chars">
                Exclude specific characters
              </ToolLabel>
              <Input
                id="password-exclude-chars"
                type="text"
                value={options.excludeChars}
                onChange={(e) =>
                  setOptions((previous) => ({
                    ...previous,
                    excludeChars: e.target.value,
                  }))
                }
                placeholder="e.g. @%#"
                className="h-10 font-mono"
                spellCheck={false}
              />
            </div>
          </ToolBody>
        )}

        <ToolBody>
          <ToolActions
            hint={`≈${entropy.toFixed(0)} bits, ${getStrengthLabel(entropy)}, with these settings`}
          >
            <Button
              type="button"
              onClick={generate}
              disabled={!canGenerate}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={faShieldHalved}
                className="h-3 w-3"
                aria-hidden="true"
              />
              Generate
              <RunShortcutHint />
            </Button>
          </ToolActions>
          {passwords.length > 0 ? (
            <section>
              <ToolFieldHeader
                label={
                  batchMode === "passphrase"
                    ? "Generated Passphrases"
                    : "Generated Passwords"
                }
                htmlFor="password-output"
              >
                <ToolMeta className="mr-1">
                  {batchEntropy.toFixed(1)} bits each,{" "}
                  {getStrengthLabel(batchEntropy)}
                </ToolMeta>
                <ToolAction icon={faXmark} onClick={clear}>
                  Clear
                </ToolAction>
                <CopyButton text={output} />
              </ToolFieldHeader>
              {outdated && (
                <ToolOutdatedNote>
                  Settings changed after these were generated. Generate again to
                  apply them.
                </ToolOutdatedNote>
              )}
              <Textarea
                id="password-output"
                readOnly
                ref={resultRef}
                value={output}
                rows={Math.min(20, passwords.length + 1)}
                aria-label={`Generated ${batchMode}s`}
                className="max-h-[32rem] font-mono"
              />
            </section>
          ) : (
            <ToolEmptyState icon={faKey}>
              {wordlistPending
                ? "Loading the wordlist…"
                : `Click Generate to create secure ${mode}s`}
            </ToolEmptyState>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Generated with{" "}
        <code className="font-mono">crypto.getRandomValues()</code>, never saved
        to localStorage, cookies, URL params, or server logs. Passphrases draw
        from the{" "}
        <a
          href="https://www.eff.org/dice"
          className={inlineLink}
          rel="noopener noreferrer"
          target="_blank"
        >
          EFF large wordlist
        </a>{" "}
        (7,776 words, CC BY 3.0 US); the strength shown assumes an attacker
        knows the list and your settings.
      </ToolFootnote>
    </ToolPage>
  );
}
