"use client";

import { faCodeCompare } from "@fortawesome/free-solid-svg-icons/faCodeCompare";
import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { ToolbarCheckbox } from "@/components/Toolbar";
import { DiffView } from "@/components/tool/DiffView";
import { InputActions } from "@/components/tool/InputActions";
import { RunShortcutHint } from "@/components/tool/RunShortcutHint";
import {
  ToolAction,
  ToolActions,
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
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncer } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  computeDiff,
  type DiffLine,
  type DiffOptions,
  getDiffStats,
} from "@/lib/diff";
import { toolName } from "@/lib/tools";

const MAX_LINES = 3000;
// LCS uses an O(m×n) DP table — cap the product to prevent out-of-memory
// on low-end devices while still handling most real-world diffs.
const MAX_LINE_PRODUCT = 250_000;

export default function TextDiff() {
  const { readText, pasteError } = useClipboard();

  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const [announcement, announce] = useAnnouncer();
  const [diff, setDiff] = useState<DiffLine[] | null>(null);
  const [lineWarning, setLineWarning] = useState<string | null>(null);
  const [options, setOptions] = useState<DiffOptions>({
    ignoreWhitespace: false,
    ignoreCase: false,
    trimLines: false,
  });

  const [resultRef, focusResultOnNextRender] = useFocusResult<HTMLDivElement>();

  const handleCompare = useCallback(() => {
    if (!left.trim() && !right.trim()) return;
    const leftCount = left.split("\n").length;
    const rightCount = right.split("\n").length;
    if (leftCount > MAX_LINES || rightCount > MAX_LINES) {
      setLineWarning(
        `Input exceeds ${MAX_LINES.toLocaleString()} lines — diff not computed to prevent freezing.`,
      );
      setDiff(null);
      return;
    }
    if (leftCount * rightCount > MAX_LINE_PRODUCT) {
      setLineWarning(
        `Combined input size too large (${leftCount.toLocaleString()} × ${rightCount.toLocaleString()} lines) — diff not computed to prevent freezing.`,
      );
      setDiff(null);
      return;
    }
    setLineWarning(null);
    const result = computeDiff(left, right, options);
    setDiff(result);
    focusResultOnNextRender();
    const { added, removed } = getDiffStats(result);
    announce(
      added === 0 && removed === 0
        ? "Comparison complete. The two inputs are identical."
        : `Comparison complete. ${added} addition${added === 1 ? "" : "s"}, ${removed} removal${removed === 1 ? "" : "s"}.`,
    );
  }, [announce, focusResultOnNextRender, left, options, right]);

  useRunShortcut(handleCompare);

  // Every change to either text goes through here, typed or pasted, so a
  // comparison of the old texts never stays on screen beside new ones.
  const editLeft = useCallback((text: string) => {
    setLeft(text);
    setDiff(null);
    setLineWarning(null);
  }, []);

  const editRight = useCallback((text: string) => {
    setRight(text);
    setDiff(null);
    setLineWarning(null);
  }, []);

  const handleClearBoth = useCallback(() => {
    editLeft("");
    editRight("");
    announce("");
    // The button disappears with the text it cleared; continue where the
    // next comparison starts, not on the page body.
    requestAnimationFrame(() =>
      document.getElementById("diff-original")?.focus(),
    );
  }, [announce, editLeft, editRight]);

  const handleSwap = useCallback(() => {
    setLeft(right);
    setRight(left);
    setDiff(null);
    setLineWarning(null);
  }, [left, right]);

  const handlePasteLeft = useCallback(async () => {
    const text = await readText();
    if (text !== null) editLeft(text);
  }, [editLeft, readText]);

  const handlePasteRight = useCallback(async () => {
    const text = await readText();
    if (text !== null) editRight(text);
  }, [editRight, readText]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/text/diff")}
        description="Compare two texts side by side and highlight differences"
      />

      <ToolCard>
        <ToolOptionsBar>
          <ToolbarCheckbox
            checked={options.ignoreWhitespace}
            onChange={(checked) => {
              setOptions((o) => ({ ...o, ignoreWhitespace: checked }));
              setDiff(null);
            }}
            label="Ignore whitespace"
          />
          <ToolbarCheckbox
            checked={options.ignoreCase}
            onChange={(checked) => {
              setOptions((o) => ({ ...o, ignoreCase: checked }));
              setDiff(null);
            }}
            label="Ignore case"
          />
          <ToolbarCheckbox
            checked={options.trimLines}
            onChange={(checked) => {
              setOptions((o) => ({ ...o, trimLines: checked }));
              setDiff(null);
            }}
            label="Trim lines"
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
          {(left.length > MAX_INPUT_SIZE || right.length > MAX_INPUT_SIZE) && (
            <AlertBox variant="warn">
              <span>Large input detected — processing may be slow.</span>
            </AlertBox>
          )}

          {lineWarning && (
            <AlertBox variant="warn">
              <span>{lineWarning}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader label="Original" htmlFor="diff-original">
              <InputActions
                onPaste={handlePasteLeft}
                onClear={left ? () => editLeft("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="diff-original"
              value={left}
              onChange={(e) => editLeft(e.target.value)}
              placeholder="Paste original text..."
              rows={12}
              aria-label="Original text"
              className="font-mono min-h-40 md:min-h-72"
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader label="Modified" htmlFor="diff-modified">
              <InputActions
                onPaste={handlePasteRight}
                onClear={right ? () => editRight("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="diff-modified"
              value={right}
              onChange={(e) => editRight(e.target.value)}
              placeholder="Paste modified text..."
              rows={12}
              aria-label="Modified text"
              className="font-mono min-h-40 md:min-h-72"
              spellCheck={false}
            />
          </ToolPane>
        </ToolSplitBody>

        <div className="border-t border-border p-4">
          <ToolActions>
            <Button
              type="button"
              variant="default"
              onClick={handleCompare}
              aria-keyshortcuts="Meta+Enter Control+Enter"
            >
              <FontAwesomeIcon
                icon={faCodeCompare}
                className="h-3 w-3"
                aria-hidden="true"
              />
              Compare
              <RunShortcutHint />
            </Button>
            <ToolAction icon={faRightLeft} onClick={handleSwap}>
              Swap sides
            </ToolAction>
            {left && right && (
              <ToolAction icon={faXmark} onClick={handleClearBoth}>
                Clear both
              </ToolAction>
            )}
          </ToolActions>
        </div>

        {diff && <DiffView diff={diff} resultRef={resultRef} />}

        {!diff && !left && !right && (
          <ToolEmptyState icon={faCodeCompare} className="mx-4 mb-4">
            Paste text in both panels and click Compare
          </ToolEmptyState>
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Shortcut: press Ctrl+Enter (Windows/Linux) or Cmd+Enter (macOS) in
        either input to compare. All processing happens locally in your browser.
        No data is sent to any server.
      </ToolFootnote>
    </ToolPage>
  );
}
