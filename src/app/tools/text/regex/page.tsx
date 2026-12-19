"use client";

import { faAsterisk } from "@fortawesome/free-solid-svg-icons/faAsterisk";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarCheckbox, ToolbarGroup } from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import { ToolEmptyState, ToolFieldHeader } from "@/components/tool/ToolFields";
import { ToolPresets } from "@/components/tool/ToolPresets";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLabel,
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  type RegexMatch,
  type RegexResult,
  regexFlagStateFromFlags,
  regexFlagsToString,
  regexPresets,
} from "@/lib/regex";
import { toolName } from "@/lib/tools";

const EMPTY_RESULT: RegexResult = {
  matches: [],
  error: null,
  truncated: false,
};
const REGEX_TIMEOUT_MS = 500;
/** How long the worker's script may take to load before it is given up. */
const REGEX_STARTUP_TIMEOUT_MS = 10_000;

/** What the worker posts: "ready" once loaded, then the result. */
type RegexWorkerMessage = { ready: true } | RegexResult;

export default function RegexTester() {
  const [pattern, setPattern] = useState("");
  const [testString, setTestString] = useState("");
  const [flagG, setFlagG] = useState(true);
  const [flagI, setFlagI] = useState(false);
  const [flagM, setFlagM] = useState(false);
  const [flagS, setFlagS] = useState(false);
  const [flagU, setFlagU] = useState(false);
  const flags = useMemo(() => {
    return regexFlagsToString({
      g: flagG,
      i: flagI,
      m: flagM,
      s: flagS,
      u: flagU,
    });
  }, [flagG, flagI, flagM, flagS, flagU]);

  const oversized =
    testString.length > MAX_INPUT_SIZE || pattern.length > MAX_INPUT_SIZE;
  const request = useMemo(
    () => ({ pattern, flags, testString }),
    [pattern, flags, testString],
  );
  const [completed, setCompleted] = useState<{
    request: typeof request;
    result: RegexResult;
  } | null>(null);
  const current = completed?.request === request ? completed.result : null;
  const result = current ?? EMPTY_RESULT;
  const announcement = useAnnouncement(
    !current || result.error || !testString
      ? ""
      : result.truncated
        ? "Showing the first 10,000 matches."
        : result.matches.length
          ? `${result.matches.length} match${result.matches.length === 1 ? "" : "es"} found.`
          : "No matches found.",
    500,
    current,
  );

  useEffect(() => {
    setCompleted(null);
    if (oversized || !request.pattern) return;
    const failure = {
      ...EMPTY_RESULT,
      error: "Regex worker failed to execute",
    };
    // A new handler on a reused worker could receive the previous answer.
    // Construction itself can throw (a blocked or unsupported worker); the
    // error is shown rather than thrown from this effect.
    let worker: Worker;
    try {
      worker = new Worker(new URL("./regex.worker.ts", import.meta.url));
    } catch {
      setCompleted({ request, result: failure });
      return;
    }
    let active = true;
    let timeoutId: number | undefined;
    function stop() {
      active = false;
      window.clearTimeout(timeoutId);
      worker.terminate();
    }
    function finish(result: RegexResult) {
      if (!active) return;
      stop();
      setCompleted({ request, result });
    }
    function deadline(ms: number, error: string) {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(
        () => finish({ ...EMPTY_RESULT, error }),
        ms,
      );
    }
    // Loading the worker's script is not the pattern's time: the execution
    // budget starts when the worker says it is ready, under its own
    // start-up deadline.
    deadline(
      REGEX_STARTUP_TIMEOUT_MS,
      "The regex worker took too long to start. Try again.",
    );
    worker.onmessage = (event: MessageEvent<RegexWorkerMessage>) => {
      if ("ready" in event.data) {
        deadline(
          REGEX_TIMEOUT_MS,
          `Regex execution timed out after ${REGEX_TIMEOUT_MS}ms`,
        );
        return;
      }
      finish(event.data);
    };
    worker.onerror = () => finish(failure);
    try {
      worker.postMessage(request);
    } catch {
      finish(failure);
    }
    return stop;
  }, [oversized, request]);

  const handlePreset = useCallback((preset: (typeof regexPresets)[number]) => {
    const flagState = regexFlagStateFromFlags(preset.flags);
    setPattern(preset.pattern);
    setFlagG(flagState.g);
    setFlagI(flagState.i);
    setFlagM(flagState.m);
    setFlagS(flagState.s);
    setFlagU(flagState.u);
  }, []);

  const { paste: handlePaste, pasteError } = useGuardedPaste(
    testString,
    setTestString,
  );

  const highlightedHtml = useMemo(() => {
    if (
      !testString ||
      !pattern ||
      result.error ||
      result.matches.length === 0
    ) {
      return null;
    }

    const parts: { text: string; highlight: boolean; id: string }[] = [];
    let lastIndex = 0;

    for (const match of result.matches) {
      if (match.index > lastIndex) {
        parts.push({
          text: testString.slice(lastIndex, match.index),
          highlight: false,
          id: `t-${lastIndex}-${match.index}`,
        });
      }
      if (match.index >= lastIndex) {
        parts.push({
          text: match.fullMatch,
          highlight: true,
          id: `m-${match.index}-${match.length}`,
        });
        lastIndex = match.index + match.length;
      }
    }

    if (lastIndex < testString.length) {
      parts.push({
        text: testString.slice(lastIndex),
        highlight: false,
        id: `t-${lastIndex}-end`,
      });
    }

    return parts;
  }, [testString, pattern, result]);

  const matchesText = result.matches
    .map((m, i) => `Match ${i + 1}: "${m.fullMatch}" at index ${m.index}`)
    .join("\n");

  const activePreset = useMemo(
    () =>
      regexPresets.find(
        (preset) => preset.pattern === pattern && preset.flags === flags,
      )?.name ?? null,
    [pattern, flags],
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/text/regex")}
        description="Test regular expressions with live matching and capture groups"
      />

      <ToolCard>
        <ToolOptionsBar>
          <ToolbarGroup label="Flags">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <ToolbarCheckbox
                checked={flagG}
                onChange={setFlagG}
                label="Global (g)"
              />
              <ToolbarCheckbox
                checked={flagI}
                onChange={setFlagI}
                label="Case insensitive (i)"
              />
              <ToolbarCheckbox
                checked={flagM}
                onChange={setFlagM}
                label="Multiline (m)"
              />
              <ToolbarCheckbox
                checked={flagS}
                onChange={setFlagS}
                label="Dotall (s)"
              />
              <ToolbarCheckbox
                checked={flagU}
                onChange={setFlagU}
                label="Unicode (u)"
              />
            </div>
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
          {oversized && (
            <AlertBox variant="warn">
              <span>
                The pattern and test string are each limited to 1,000,000
                characters.
              </span>
            </AlertBox>
          )}
          {result.truncated && (
            <AlertBox variant="warn">
              Only the first 10,000 matches are shown and copied.
            </AlertBox>
          )}
          {result.error && (
            <AlertBox variant="error">
              <span className="font-mono">{result.error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <div>
            <ToolFieldHeader label="Pattern" htmlFor="regex-pattern">
              <InputActions
                onClear={pattern ? () => setPattern("") : undefined}
              />
            </ToolFieldHeader>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base text-muted-foreground">
                /
              </span>
              <Input
                id="regex-pattern"
                type="text"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="Enter regex pattern..."
                aria-label="Regex pattern"
                className="h-10 flex-1 font-mono"
                spellCheck={false}
              />
              <span className="font-mono text-base text-muted-foreground">
                /{flags}
              </span>
            </div>
          </div>

          <ToolPresets label="Common Patterns" count={regexPresets.length}>
            {regexPresets.map((preset) => {
              const isActive = activePreset === preset.name;

              return (
                <Button
                  key={preset.name}
                  type="button"
                  variant="secondary"
                  size="sm"
                  className={isActive ? "ring-1 ring-ring" : undefined}
                  onClick={() => handlePreset(preset)}
                  title={preset.description}
                  aria-pressed={isActive}
                >
                  {preset.name}
                </Button>
              );
            })}
          </ToolPresets>

          <div>
            <ToolFieldHeader label="Test String" htmlFor="regex-test-string">
              <InputActions
                onPaste={handlePaste}
                onClear={testString ? () => setTestString("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="regex-test-string"
              value={testString}
              onChange={(e) => setTestString(e.target.value)}
              placeholder="Enter text to test against..."
              rows={8}
              aria-label="Test string"
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
            />
          </div>

          {highlightedHtml && (
            <div>
              <ToolLabel>Highlighted Matches</ToolLabel>
              <div className="bg-muted/40 whitespace-pre-wrap break-all rounded-md border border-border p-3 font-mono text-base leading-relaxed">
                {highlightedHtml.map((part) =>
                  part.highlight ? (
                    <mark
                      key={part.id}
                      className="rounded-sm bg-match px-0.5 text-match-foreground underline decoration-match-underline decoration-2 underline-offset-4"
                    >
                      {part.text}
                    </mark>
                  ) : (
                    <span key={part.id} className="text-foreground">
                      {part.text}
                    </span>
                  ),
                )}
              </div>
            </div>
          )}
        </ToolBody>

        {result.matches.length > 0 ? (
          <div className="border-t border-border">
            <ToolFieldHeader
              label={
                <>
                  {result.matches.length} match
                  {result.matches.length > 1 ? "es" : ""} found
                </>
              }
              className="mb-0 px-4 py-3"
            >
              <CopyButton text={matchesText} />
            </ToolFieldHeader>
            <div className="max-h-64 divide-y divide-border overflow-y-auto">
              {result.matches.map((match: RegexMatch, i: number) => {
                const matchKey = `m-${match.index}-${match.length}-${match.fullMatch}`;
                const groupCounts = new Map<string, number>();
                let captureNumber = 0;
                const captureGroups = match.groups.map((group) => {
                  captureNumber += 1;
                  const seen = groupCounts.get(group) ?? 0;
                  groupCounts.set(group, seen + 1);
                  return {
                    key: `g-${match.index}-${captureNumber}-${seen}-${group}`,
                    label: `$${captureNumber}`,
                    value: group,
                  };
                });

                return (
                  <div key={matchKey} className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="min-w-6 flex-shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground">
                        {i + 1}
                      </span>
                      <code className="flex-1 break-all font-mono text-sm text-foreground">
                        {match.fullMatch}
                      </code>
                      <span className="flex-shrink-0 text-xs tabular-nums text-muted-foreground">
                        idx {match.index}
                      </span>
                      <CopyButton text={match.fullMatch} />
                    </div>

                    {captureGroups.length > 0 && (
                      <div className="ml-9 mt-1.5 flex flex-wrap gap-1.5">
                        {captureGroups.map((group) => (
                          <span
                            key={group.key}
                            className="inline-flex max-w-full items-center gap-1 break-all rounded border border-border bg-muted px-2 py-0.5 font-mono text-xs"
                          >
                            <span className="text-muted-foreground">
                              {group.label}
                            </span>
                            <span className="text-foreground">
                              {group.value}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {Object.keys(match.namedGroups).length > 0 && (
                      <div className="ml-9 mt-1.5 flex flex-wrap gap-1.5">
                        {Object.entries(match.namedGroups).map(
                          ([name, value]) => (
                            <span
                              key={`ng-${match.index}-${name}`}
                              className="inline-flex max-w-full items-center gap-1 break-all rounded border border-border bg-accent px-2 py-0.5 font-mono text-xs"
                            >
                              <span className="text-muted-foreground">
                                {name}
                              </span>
                              <span className="text-accent-foreground">
                                {value}
                              </span>
                            </span>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          current &&
          pattern &&
          testString &&
          !result.error && (
            <div className="border-t border-border py-8 text-center">
              <p className="text-sm text-muted-foreground">No matches found</p>
            </div>
          )
        )}

        {!pattern && !testString && (
          <ToolEmptyState icon={faAsterisk} className="mx-4 mb-4">
            Matches appear here as you type
          </ToolEmptyState>
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Runs locally with JavaScript <code>RegExp</code>. Matching stops after
        500 ms and displays up to 10,000 matches.
      </ToolFootnote>
    </ToolPage>
  );
}
