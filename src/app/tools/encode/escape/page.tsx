"use client";

import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons/faShieldHalved";
import { useCallback, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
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
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolPane,
  ToolSplitBody,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  ESCAPE_MODE_LABELS,
  EscapeError,
  type EscapeMode,
  escapeString,
  unescapeString,
} from "@/lib/escape";
import { toolName } from "@/lib/tools";

const modeOptions = [
  { value: "html", label: "HTML Entities" },
  { value: "json", label: "JSON" },
  { value: "url", label: "URL (Percent)" },
  { value: "regex", label: "Regex" },
];

type Direction = "escape" | "unescape";

const directionOptions: { value: Direction; label: string }[] = [
  { value: "escape", label: "Escape" },
  { value: "unescape", label: "Unescape" },
];

export default function StringEscape() {
  const [{ input }, { setInput, handleClear }] = useToolState();

  const [mode, setMode] = useState<EscapeMode>("html");
  const [direction, setDirection] = useState<Direction>("escape");

  const oversized = input.length > MAX_INPUT_SIZE;

  // Input the mode cannot handle (a lone surrogate for URL, a malformed
  // escape) is reported in the status stack rather than thrown.
  const { output, error } = useMemo((): {
    output: string;
    error: string | null;
  } => {
    if (!input || oversized) return { output: "", error: null };
    try {
      return {
        output:
          direction === "escape"
            ? escapeString(input, mode)
            : unescapeString(input, mode),
        error: null,
      };
    } catch (e) {
      if (e instanceof EscapeError) return { output: "", error: e.message };
      throw e;
    }
  }, [direction, input, mode, oversized]);

  const announcement = useAnnouncement(
    output
      ? `${direction === "escape" ? "Escaped" : "Unescaped"} as ${mode}. ${output.length} characters.`
      : "",
    500,
    output,
  );

  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

  const handleSwap = useCallback(() => {
    setInput(output);
    setDirection((d) => (d === "escape" ? "unescape" : "escape"));
  }, [output, setInput]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/encode/escape")}
        description="Escape and unescape strings for HTML, JSON, URL, and regex"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Mode" htmlFor="escape-mode">
                <ToolbarSelect
                  id="escape-mode"
                  value={mode}
                  onChange={(v) => setMode(v as EscapeMode)}
                  options={modeOptions}
                />
              </ToolbarGroup>
              <ToolbarGroup label="Direction">
                <SegmentedControl
                  value={direction}
                  onChange={setDirection}
                  ariaLabel="Direction"
                  options={directionOptions}
                />
              </ToolbarGroup>
            </>
          }
        />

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
                Input exceeds 1MB — processing disabled to prevent UI freezing.
              </span>
            </AlertBox>
          )}
          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader
              label={
                direction === "escape" ? "Text to Escape" : "Text to Unescape"
              }
              htmlFor="escape-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input ? handleClear : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="escape-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Enter text to ${direction}...`}
              rows={8}
              aria-label={
                direction === "escape" ? "Text to escape" : "Text to unescape"
              }
              className="font-mono min-h-40 md:min-h-56"
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader
              label={
                <>
                  Output ({ESCAPE_MODE_LABELS[mode]}{" "}
                  {direction === "escape" ? "escaped" : "unescaped"})
                </>
              }
              htmlFor="escape-output"
            >
              {output && (
                <>
                  <ToolAction icon={faRightLeft} onClick={handleSwap}>
                    Swap
                  </ToolAction>
                  <CopyButton text={output} />
                </>
              )}
            </ToolFieldHeader>

            <div className="relative">
              <Textarea
                id="escape-output"
                readOnly
                value={output}
                rows={8}
                tabIndex={output ? undefined : -1}
                className="field-sizing-content font-mono min-h-40 md:min-h-56 max-h-[32rem]"
              />
              {!output && (
                <ToolEmptyState icon={faShieldHalved} overlay>
                  {direction === "escape" ? "Escaped" : "Unescaped"} output
                  appears here as you type
                </ToolEmptyState>
              )}
            </div>
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Converts special characters for safe use in HTML, JSON, URLs, or regex
        patterns. All processing happens locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
