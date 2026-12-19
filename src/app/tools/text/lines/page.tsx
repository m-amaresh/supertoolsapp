"use client";

import { faArrowDownAZ } from "@fortawesome/free-solid-svg-icons/faArrowDownAZ";
import { faTurnDown } from "@fortawesome/free-solid-svg-icons/faTurnDown";
import { useCallback, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  ToolbarCheckbox,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import {
  ToolAction,
  ToolEmptyState,
  ToolFieldHeader,
} from "@/components/tool/ToolFields";
import {
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolHint,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolPane,
  ToolSplitBody,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useLiveResult } from "@/hooks/useLiveResult";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  DEFAULT_LINE_OPTIONS,
  type LineOptions,
  type LineSort,
  processLines,
} from "@/lib/lines";
import { toolName } from "@/lib/tools";

const sortOptions: { value: LineSort; label: string }[] = [
  { value: "none", label: "Keep order" },
  { value: "asc", label: "A → Z" },
  { value: "desc", label: "Z → A" },
  { value: "natural", label: "Natural (1, 2, 10)" },
  { value: "shortest", label: "Shortest first" },
  { value: "longest", label: "Longest first" },
];

function plural(n: number, word: string) {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

export default function LineTools() {
  const [input, setInput] = useState("");
  const [options, setOptions] = useState<LineOptions>({
    ...DEFAULT_LINE_OPTIONS,
    removeDuplicates: true,
  });

  const oversized = input.length > MAX_INPUT_SIZE;

  const set = useCallback(
    <K extends keyof LineOptions>(key: K) =>
      (value: LineOptions[K]) =>
        setOptions((current) => ({ ...current, [key]: value })),
    [],
  );

  const compute = useCallback(
    () => processLines(input, options),
    [input, options],
  );
  const live = useLiveResult(input && !oversized ? compute : null, {
    delayMs: 200,
    key: JSON.stringify(options),
  });
  const result = live.value;
  // While an edit waits for its result, the output is the previous input's:
  // it must not replace the newer text or be copied as if it were current.
  const outputStale = live.pending;
  const output = result?.output ?? "";

  const count = result
    ? `${result.outputLines.toLocaleString()} of ${plural(result.inputLines, "line")}`
    : "";
  const removed = result
    ? [
        result.duplicatesRemoved > 0 &&
          `${plural(result.duplicatesRemoved, "duplicate")}`,
        result.emptyRemoved > 0 &&
          `${plural(result.emptyRemoved, "empty line")}`,
      ]
        .filter(Boolean)
        .join(" and ")
    : "";
  const summary = removed ? `${count}. Removed ${removed}` : count;

  const announcement = useAnnouncement(
    result ? `Lines processed: ${summary}.` : "",
    500,
    `${output}|${summary}`,
  );

  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

  const handleUseOutput = useCallback(() => {
    if (result && !outputStale) setInput(result.output);
  }, [result, outputStale]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/text/lines")}
        description="Sort lines, remove duplicates and empty lines, trim and reverse — as you type"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Sort" htmlFor="lines-sort">
              <ToolbarSelect
                id="lines-sort"
                value={options.sort}
                onChange={(value) => set("sort")(value as LineSort)}
                options={sortOptions}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarCheckbox
            checked={options.removeDuplicates}
            onChange={set("removeDuplicates")}
            label="Remove duplicates"
          />
          <ToolbarCheckbox
            checked={options.removeEmpty}
            onChange={set("removeEmpty")}
            label="Remove empty lines"
          />
          <ToolbarCheckbox
            checked={options.trim}
            onChange={set("trim")}
            label="Trim whitespace"
          />
          <ToolbarCheckbox
            checked={options.ignoreCase}
            onChange={set("ignoreCase")}
            label="Ignore case"
          />
          <ToolbarCheckbox
            checked={options.reverse}
            onChange={set("reverse")}
            label="Reverse"
          />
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
                Large input detected. Auto-processing is disabled over 1MB.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader label="Lines to Process" htmlFor="lines-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="lines-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={"banana\napple\nbanana\ncherry"}
              rows={12}
              aria-label="Lines to process"
              className="font-mono min-h-40 md:min-h-72"
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader label="Processed Lines" htmlFor="lines-output">
              {result && (
                <>
                  <ToolMeta className="mr-1">{count}</ToolMeta>
                  <ToolAction
                    icon={faTurnDown}
                    onClick={handleUseOutput}
                    disabled={outputStale}
                  >
                    Use as input
                  </ToolAction>
                  <CopyButton text={result.output} disabled={outputStale} />
                </>
              )}
            </ToolFieldHeader>
            <div className="relative">
              <Textarea
                id="lines-output"
                readOnly
                tabIndex={result ? undefined : -1}
                value={result ? result.output : ""}
                rows={12}
                aria-label="Processed lines"
                className="field-sizing-content font-mono min-h-40 md:min-h-72"
              />
              {!result && (
                <ToolEmptyState icon={faArrowDownAZ} overlay>
                  Processed lines appear here as you type
                </ToolEmptyState>
              )}
            </div>
            {removed && (
              <ToolHint id="lines-removed">Removed {removed}.</ToolHint>
            )}
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Steps run in this order: trim, remove empty lines, remove duplicates
        (the first occurrence stays), sort, reverse. Sorting is stable, so equal
        lines keep their order. Windows (CRLF) line endings become LF. All
        processing happens locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
