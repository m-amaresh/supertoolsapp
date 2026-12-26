"use client";

import { faArrowsRotate } from "@fortawesome/free-solid-svg-icons/faArrowsRotate";
import { faHashtag } from "@fortawesome/free-solid-svg-icons/faHashtag";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useState } from "react";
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
import {
  DEFAULT_NANOID_SIZE,
  generateBulkNanoids,
  MAX_NANOID_COUNT,
  type NanoidAlphabet,
  type NanoidOptions,
  nanoidEntropyBits,
} from "@/lib/nanoid";
import { toolName } from "@/lib/tools";
import { parseNonNegativeInt } from "@/lib/utils";
import {
  generateBulkUuids,
  MAX_UUID_COUNT,
  type UuidOptions,
} from "@/lib/uuid";

const countOptions = [
  { value: "1", label: "1" },
  { value: "5", label: "5" },
  { value: "10", label: "10" },
  { value: "25", label: "25" },
  { value: "50", label: "50" },
  { value: "100", label: "100" },
  { value: "500", label: "500" },
  { value: "1000", label: "1000" },
  { value: "custom", label: "Custom…" },
];

type IdFormat = "uuid-v4" | "uuid-v7" | "nanoid";

const ID_LABELS: Record<IdFormat, { one: string; many: string }> = {
  "uuid-v4": { one: "UUID", many: "UUIDs" },
  "uuid-v7": { one: "UUID", many: "UUIDs" },
  nanoid: { one: "Nano ID", many: "Nano IDs" },
};

const nanoidSizeOptions = [8, 10, 12, 16, 21, 24, 32, 36, 48, 64].map(
  (size) => ({
    value: String(size),
    label: size === DEFAULT_NANOID_SIZE ? `${size} (default)` : String(size),
  }),
);

const nanoidAlphabetOptions: { value: NanoidAlphabet; label: string }[] = [
  { value: "urlSafe", label: "URL-safe (A–Z a–z 0–9 _ -)" },
  { value: "alphanumeric", label: "Alphanumeric (A–Z a–z 0–9)" },
  { value: "lowercase", label: "Lowercase + digits (a–z 0–9)" },
  { value: "hex", label: "Hex (0–9 a–f)" },
  { value: "numbers", label: "Digits (0–9)" },
];

const MIN_ID_COUNT = 1;

export default function UuidGenerator() {
  const [announcement, announce] = useAnnouncer();
  const [format, setFormat] = useState<IdFormat>("uuid-v4");
  const [batchFormat, setBatchFormat] = useState<IdFormat>("uuid-v4");
  const [uuids, setUuids] = useState<string[]>([]);
  const [countMode, setCountMode] = useState("1");
  const [customCount, setCustomCount] = useState("1");
  const [options, setOptions] = useState<UuidOptions>({
    uppercase: false,
    hyphens: true,
    braces: false,
  });
  const [nanoidOptions, setNanoidOptions] = useState<NanoidOptions>({
    size: DEFAULT_NANOID_SIZE,
    alphabet: "urlSafe",
  });
  const isNanoid = format === "nanoid";

  const countInput = countMode === "custom" ? customCount : countMode;
  // The libraries' own limits, so the message and the generator agree.
  const maxCount = isNanoid ? MAX_NANOID_COUNT : MAX_UUID_COUNT;
  const parsedCustomCount = parseNonNegativeInt(countInput);
  const countError =
    parsedCustomCount === null
      ? "Count must be a whole number."
      : parsedCustomCount < MIN_ID_COUNT || parsedCustomCount > maxCount
        ? `Count must be between ${MIN_ID_COUNT} and ${maxCount}.`
        : null;

  const [resultRef, focusResultOnNextRender] =
    useFocusResult<HTMLTextAreaElement>();

  const settingsKey = JSON.stringify(
    isNanoid
      ? [format, nanoidOptions, countInput]
      : [format, options, countInput],
  );
  const [generatedWith, setGeneratedWith] = useState("");
  const outdated = uuids.length > 0 && generatedWith !== settingsKey;

  const generate = useCallback(() => {
    if (parsedCustomCount === null || countError) return;
    const newUuids = isNanoid
      ? generateBulkNanoids(parsedCustomCount, nanoidOptions)
      : generateBulkUuids(
          parsedCustomCount,
          options,
          format === "uuid-v7" ? 7 : 4,
        );
    setUuids(newUuids);
    setBatchFormat(format);
    setGeneratedWith(settingsKey);
    focusResultOnNextRender();
    const label = ID_LABELS[format];
    announce(
      `${newUuids.length} ${newUuids.length === 1 ? label.one : label.many} generated.`,
    );
  }, [
    announce,
    countError,
    focusResultOnNextRender,
    format,
    isNanoid,
    nanoidOptions,
    options,
    parsedCustomCount,
    settingsKey,
  ]);

  useRunShortcut(generate, !countError);

  const clear = useCallback(() => {
    setUuids([]);
    announce("");
  }, [announce]);

  const output = uuids.join("\n");

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/ids/uuid")}
        description="Generate UUIDs (v4 or v7) or Nano IDs with formatting options"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Format">
                <SegmentedControl
                  value={format}
                  onChange={setFormat}
                  ariaLabel="ID format"
                  options={[
                    { value: "uuid-v4", label: "UUID v4" },
                    { value: "uuid-v7", label: "UUID v7" },
                    { value: "nanoid", label: "Nano ID" },
                  ]}
                />
              </ToolbarGroup>
              <ToolbarGroup label="Count" htmlFor="uuid-count">
                <ToolbarSelect
                  id="uuid-count"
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
                    aria-label={`Custom ${ID_LABELS[format].one} count`}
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

          {isNanoid ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <ToolbarGroup label="Size" htmlFor="nanoid-size">
                <ToolbarSelect
                  id="nanoid-size"
                  value={String(nanoidOptions.size)}
                  onChange={(value) =>
                    setNanoidOptions((current) => ({
                      ...current,
                      size: Number.parseInt(value, 10),
                    }))
                  }
                  options={nanoidSizeOptions}
                />
              </ToolbarGroup>
              <ToolbarGroup label="Alphabet" htmlFor="nanoid-alphabet">
                <ToolbarSelect
                  id="nanoid-alphabet"
                  value={nanoidOptions.alphabet}
                  onChange={(value) =>
                    setNanoidOptions((current) => ({
                      ...current,
                      alphabet: value as NanoidAlphabet,
                    }))
                  }
                  options={nanoidAlphabetOptions}
                />
              </ToolbarGroup>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <ToolbarCheckbox
                checked={options.uppercase}
                onChange={(checked) =>
                  setOptions((current) => ({ ...current, uppercase: checked }))
                }
                label="Uppercase"
              />
              <ToolbarCheckbox
                checked={options.hyphens}
                onChange={(checked) =>
                  setOptions((current) => ({ ...current, hyphens: checked }))
                }
                label="Hyphens"
              />
              <ToolbarCheckbox
                checked={options.braces}
                onChange={(checked) =>
                  setOptions((current) => ({ ...current, braces: checked }))
                }
                label="Braces"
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
        </ToolStatusStack>

        <ToolBody>
          <ToolActions
            hint={
              isNanoid
                ? `${nanoidEntropyBits(nanoidOptions).toFixed(0)} random bits per ID with these settings`
                : format === "uuid-v7"
                  ? "74 random bits per UUID, after the time it was made"
                  : "122 random bits per UUID"
            }
          >
            <Button
              type="button"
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
          {uuids.length > 0 ? (
            <section>
              <ToolFieldHeader
                label={`Generated ${ID_LABELS[batchFormat].many}`}
                htmlFor="uuid-output"
              >
                <ToolMeta>
                  {uuids.length} result{uuids.length > 1 ? "s" : ""}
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
                id="uuid-output"
                readOnly
                ref={resultRef}
                value={output}
                rows={Math.min(uuids.length, 20)}
                className="max-h-[32rem] font-mono"
              />
            </section>
          ) : (
            <ToolEmptyState icon={faHashtag}>
              Click Generate to create {ID_LABELS[format].many}
            </ToolEmptyState>
          )}
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        UUID v4 uses <code className="font-mono">crypto.randomUUID()</code>.
        UUID v7 starts with the time it was made, to the millisecond, so IDs
        sort by age and anyone can read that time. Its other bits, and every
        Nano ID character, come from{" "}
        <code className="font-mono">crypto.getRandomValues()</code>. Short sizes
        and small alphabets collide sooner: check the bits shown before using an
        ID as a key.
      </ToolFootnote>
    </ToolPage>
  );
}
