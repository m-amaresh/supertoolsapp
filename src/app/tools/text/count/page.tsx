"use client";

import { faParagraph } from "@fortawesome/free-solid-svg-icons/faParagraph";
import { useCallback, useDeferredValue, useMemo } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { InputActions } from "@/components/tool/InputActions";
import { ToolEmptyState, ToolFieldHeader } from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolMeta,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  formatDuration,
  READING_WPM,
  SPEAKING_WPM,
  textStats,
} from "@/lib/text-stats";
import { toolName } from "@/lib/tools";

export default function WordCounter() {
  const { readText, pasteError } = useClipboard();
  const [{ input }, { setInput, handleClear }] = useToolState();
  // Counting a long text on every keystroke would lag typing; the deferred
  // value lets React count after the input has painted.
  const deferred = useDeferredValue(input);
  const oversized = deferred.length > MAX_INPUT_SIZE;

  const stats = useMemo(
    () => (deferred && !oversized ? textStats(deferred) : null),
    [deferred, oversized],
  );

  const rows = stats
    ? [
        { label: "Words", value: stats.words.toLocaleString() },
        { label: "Characters", value: stats.characters.toLocaleString() },
        {
          label: "Characters (no spaces)",
          value: stats.charactersNoSpaces.toLocaleString(),
        },
        { label: "Sentences", value: stats.sentences.toLocaleString() },
        { label: "Paragraphs", value: stats.paragraphs.toLocaleString() },
        { label: "Lines", value: stats.lines.toLocaleString() },
        { label: "Reading time", value: formatDuration(stats.readingSeconds) },
        {
          label: "Speaking time",
          value: formatDuration(stats.speakingSeconds),
        },
        { label: "UTF-8 bytes", value: stats.bytes.toLocaleString() },
        { label: "UTF-16 units", value: stats.utf16Units.toLocaleString() },
      ]
    : [];

  const announcement = useAnnouncement(
    stats
      ? `${stats.words.toLocaleString()} words, ${stats.characters.toLocaleString()} characters.`
      : "",
    800,
    stats ? `${stats.words}|${stats.characters}` : "",
  );

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) setInput(text);
  }, [readText, setInput]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/text/count")}
        description="Count words, characters, sentences and paragraphs, with reading and speaking time"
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
          {oversized && (
            <AlertBox variant="warn">
              <span>Large input detected. Counting is disabled over 1MB.</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader label="Text to Count" htmlFor="count-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? handleClear : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="count-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste or type text to count…"
              rows={8}
              aria-label="Text to count"
              className="min-h-40"
            />
          </section>
        </ToolBody>

        {stats ? (
          <div className="border-t border-border">
            <ToolFieldHeader label="Counts" className="mb-0 px-4 py-3">
              <CopyButton
                text={rows
                  .map((row) => `${row.label}: ${row.value}`)
                  .join("\n")}
              />
            </ToolFieldHeader>
            <dl className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-y-0">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 border-border px-4 py-3 sm:border-b"
                >
                  <dt>
                    <ToolMeta>{row.label}</ToolMeta>
                  </dt>
                  <dd className="font-mono text-sm text-foreground">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          !oversized && (
            <ToolEmptyState icon={faParagraph} className="mx-4 mb-4">
              Counts appear here as you type
            </ToolEmptyState>
          )
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Characters are counted as you see them, so an emoji or an accented
        letter is one character; UTF-16 units are what JavaScript&apos;s{" "}
        <code className="font-mono">.length</code> and many form limits count.
        Words and sentences follow Unicode segmentation rules, which also work
        for languages written without spaces. Reading time assumes {READING_WPM}{" "}
        words a minute and speaking time {SPEAKING_WPM}. All processing happens
        locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
