"use client";

import { faPaste } from "@fortawesome/free-solid-svg-icons/faPaste";
import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons/faShieldHalved";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarGroup, ToolbarSelect } from "@/components/Toolbar";
import {
  ToolAction,
  ToolEmptyState,
  ToolFieldHeader,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
  ToolToolbar,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  ESCAPE_MODE_LABELS,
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

const directionOptions = [
  { value: "escape", label: "Escape" },
  { value: "unescape", label: "Unescape" },
];

export default function StringEscape() {
  const { readText, pasteError } = useClipboard();
  const [{ input }, { setInput, handleClear }] = useToolState();

  const [mode, setMode] = useState<EscapeMode>("html");
  const [direction, setDirection] = useState<"escape" | "unescape">("escape");

  const oversized = input.length > MAX_INPUT_SIZE;

  const output = useMemo(() => {
    if (!input || oversized) return "";
    return direction === "escape"
      ? escapeString(input, mode)
      : unescapeString(input, mode);
  }, [direction, input, mode, oversized]);

  const announcement = useAnnouncement(
    output
      ? `${direction === "escape" ? "Escaped" : "Unescaped"} as ${mode}. ${output.length} characters.`
      : "",
    500,
    output,
  );

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) setInput(text);
  }, [readText, setInput]);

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
        <ToolToolbar>
          <div className="flex items-center gap-2">
            {output && (
              <Button type="button" variant="ghost" onClick={handleSwap}>
                <FontAwesomeIcon
                  icon={faRightLeft}
                  className="h-3 w-3"
                  aria-hidden="true"
                />
                Swap
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {input && (
              <Button type="button" variant="ghost" onClick={handleClear}>
                <FontAwesomeIcon
                  icon={faXmark}
                  className="h-3 w-3"
                  aria-hidden="true"
                />
                Clear
              </Button>
            )}
          </div>
        </ToolToolbar>

        <ToolOptionsBar>
          <ToolbarGroup label="Mode" htmlFor="escape-mode">
            <ToolbarSelect
              id="escape-mode"
              value={mode}
              onChange={(v) => setMode(v as EscapeMode)}
              options={modeOptions}
            />
          </ToolbarGroup>

          <ToolbarGroup label="Direction" htmlFor="escape-direction">
            <ToolbarSelect
              id="escape-direction"
              value={direction}
              onChange={(v) => setDirection(v as "escape" | "unescape")}
              options={directionOptions}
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
          {oversized && (
            <AlertBox variant="warn">
              <span>
                Input exceeds 1MB — processing disabled to prevent UI freezing.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody className="grid divide-y divide-border p-0 md:grid-cols-2 md:divide-x md:divide-y-0">
          <section className="p-4">
            <ToolFieldHeader
              label={
                direction === "escape" ? "Text to Escape" : "Text to Unescape"
              }
              htmlFor="escape-input"
            >
              <ToolAction icon={faPaste} onClick={handlePaste}>
                Paste
              </ToolAction>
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
              className="font-mono min-h-56"
              spellCheck={false}
            />
          </section>

          <section className="p-4">
            <ToolFieldHeader
              label={
                <>
                  Output ({ESCAPE_MODE_LABELS[mode]}{" "}
                  {direction === "escape" ? "escaped" : "unescaped"})
                </>
              }
              htmlFor="escape-output"
            >
              {output && <CopyButton text={output} />}
            </ToolFieldHeader>

            {output ? (
              <Textarea
                id="escape-output"
                readOnly
                value={output}
                rows={8}
                aria-label="Output text"
                className="font-mono min-h-56 max-h-[32rem]"
              />
            ) : (
              <ToolEmptyState icon={faShieldHalved}>
                {direction === "escape" ? "Escaped" : "Unescaped"} output
                appears here as you type
              </ToolEmptyState>
            )}
          </section>
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Converts special characters for safe use in HTML, JSON, URLs, or regex
        patterns. All processing happens locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
