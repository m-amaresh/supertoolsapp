"use client";

import { faAlignLeft } from "@fortawesome/free-solid-svg-icons/faAlignLeft";
import { faArrowsRotate } from "@fortawesome/free-solid-svg-icons/faArrowsRotate";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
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
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import { generateLorem, type LoremUnit } from "@/lib/lorem";
import { toolName } from "@/lib/tools";
import { parseNonNegativeInt } from "@/lib/utils";

const unitOptions = [
  { value: "paragraphs", label: "Paragraphs" },
  { value: "sentences", label: "Sentences" },
  { value: "words", label: "Words" },
];

const countOptions = [
  { value: "1", label: "1" },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "5", label: "5" },
  { value: "10", label: "10" },
  { value: "20", label: "20" },
  { value: "50", label: "50" },
  { value: "custom", label: "Custom…" },
];

const MIN_LOREM_COUNT = 1;
const MAX_LOREM_COUNT = 100;

export default function LoremIpsumGenerator() {
  const [announcement, announce] = useAnnouncer();
  const [output, setOutput] = useState("");
  const [countMode, setCountMode] = useState("3");
  const [customCount, setCustomCount] = useState("3");
  const [unit, setUnit] = useState<LoremUnit>("paragraphs");
  const [startWithLorem, setStartWithLorem] = useState(true);

  const countInput = countMode === "custom" ? customCount : countMode;
  const parsedCustomCount = parseNonNegativeInt(countInput);
  const countError =
    parsedCustomCount === null
      ? "Count must be a whole number."
      : parsedCustomCount < MIN_LOREM_COUNT ||
          parsedCustomCount > MAX_LOREM_COUNT
        ? `Count must be between ${MIN_LOREM_COUNT} and ${MAX_LOREM_COUNT}.`
        : null;

  const [resultRef, focusResultOnNextRender] =
    useFocusResult<HTMLTextAreaElement>();

  const settingsKey = JSON.stringify([countInput, unit, startWithLorem]);
  const [generatedWith, setGeneratedWith] = useState("");
  const outdated = Boolean(output) && generatedWith !== settingsKey;

  const generate = useCallback(() => {
    if (parsedCustomCount === null || countError) return;
    const result = generateLorem(parsedCustomCount, unit, startWithLorem);
    setOutput(result);
    setGeneratedWith(settingsKey);
    focusResultOnNextRender();
    announce(
      `${parsedCustomCount} ${unit} generated, ${result.split(/\s+/).filter(Boolean).length} words.`,
    );
  }, [
    announce,
    countError,
    focusResultOnNextRender,
    parsedCustomCount,
    settingsKey,
    startWithLorem,
    unit,
  ]);

  useRunShortcut(generate, !countError);

  const clear = useCallback(() => {
    setOutput("");
    announce("");
  }, [announce]);

  const wordCount = output ? output.split(/\s+/).filter(Boolean).length : 0;
  const charCount = output.length;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/text/lorem")}
        description="Generate placeholder text for designs and layouts"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Count" htmlFor="lorem-count">
                <ToolbarSelect
                  id="lorem-count"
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
                    aria-label="Custom lorem count"
                    className="h-9 w-20 font-mono"
                    inputMode="numeric"
                    spellCheck={false}
                  />
                </ToolbarGroup>
              )}

              <ToolbarGroup label="Unit" htmlFor="lorem-unit">
                <ToolbarSelect
                  id="lorem-unit"
                  value={unit}
                  onChange={(v) => setUnit(v as LoremUnit)}
                  options={unitOptions}
                />
              </ToolbarGroup>
            </>
          }
        >
          <ToolbarCheckbox
            checked={startWithLorem}
            onChange={setStartWithLorem}
            label='Start with "Lorem ipsum..."'
          />
        </ToolOptionsBar>

        <ToolStatusStack>
          {countError && (
            <AlertBox variant="error">
              <span>{countError}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <ToolActions>
            <Button
              type="button"
              variant="default"
              onClick={generate}
              disabled={Boolean(countError)}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={faArrowsRotate}
                className="h-3 w-3"
                aria-hidden="true"
              />
              Generate
              <RunShortcutHint />
            </Button>
          </ToolActions>
          {output ? (
            <section>
              <ToolFieldHeader label="Generated Text" htmlFor="lorem-output">
                <ToolMeta className="tabular-nums">
                  {wordCount} words, {charCount} chars
                </ToolMeta>
                <ToolAction icon={faXmark} onClick={clear}>
                  Clear
                </ToolAction>
                <CopyButton text={output} />
              </ToolFieldHeader>
              {outdated && (
                <ToolOutdatedNote>
                  Settings changed after this was generated. Generate again to
                  apply them.
                </ToolOutdatedNote>
              )}
              <Textarea
                id="lorem-output"
                readOnly
                ref={resultRef}
                value={output}
                rows={Math.min(16, output.split("\n").length + 2)}
                aria-label="Generated lorem ipsum text"
                className="max-h-[32rem] font-mono min-h-40 md:min-h-56"
              />
            </section>
          ) : (
            <ToolEmptyState icon={faAlignLeft}>
              Click Generate to create placeholder text
            </ToolEmptyState>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Generates classic Lorem Ipsum text. All processing happens locally in
        your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
