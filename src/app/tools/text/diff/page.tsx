"use client";

import { faCodeCompare } from "@fortawesome/free-solid-svg-icons/faCodeCompare";
import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useMemo, useState } from "react";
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
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useFocusResult, useRunShortcut } from "@/hooks/useRunShortcut";
import {
  computeDiff,
  type DiffLine,
  type DiffOptions,
  getDiffStats,
  textDiffProblem,
} from "@/lib/diff";
import { toolName } from "@/lib/tools";

export default function TextDiff() {
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const [announcement, announce] = useAnnouncer();
  const [diff, setDiff] = useState<DiffLine[] | null>(null);
  const lineWarning = useMemo(
    () => textDiffProblem(left, right),
    [left, right],
  );
  const canCompare = Boolean(left || right) && !lineWarning;
  const [options, setOptions] = useState<DiffOptions>({
    ignoreWhitespace: false,
    ignoreCase: false,
    trimLines: false,
  });

  const [resultRef, focusResultOnNextRender] = useFocusResult<HTMLDivElement>();

  const handleCompare = useCallback(() => {
    if (!canCompare) return;
    const result = computeDiff(left, right, options);
    setDiff(result);
    focusResultOnNextRender();
    const { added, removed } = getDiffStats(result);
    announce(
      added === 0 && removed === 0
        ? "Comparison complete. The two inputs are identical."
        : `Comparison complete. ${added} addition${added === 1 ? "" : "s"}, ${removed} removal${removed === 1 ? "" : "s"}.`,
    );
  }, [announce, canCompare, focusResultOnNextRender, left, options, right]);

  useRunShortcut(handleCompare, canCompare);

  // Every change to either text goes through here, typed or pasted, so a
  // comparison of the old texts never stays on screen beside new ones.
  const invalidate = useCallback(() => {
    setDiff(null);
    announce("");
  }, [announce]);

  const editLeft = useCallback(
    (text: string) => {
      setLeft(text);
      invalidate();
    },
    [invalidate],
  );

  const editRight = useCallback(
    (text: string) => {
      setRight(text);
      invalidate();
    },
    [invalidate],
  );

  const handleClearBoth = useCallback(() => {
    editLeft("");
    editRight("");
    // The button disappears with the text it cleared; continue where the
    // next comparison starts, not on the page body.
    requestAnimationFrame(() =>
      document.getElementById("diff-original")?.focus(),
    );
  }, [editLeft, editRight]);

  const handleSwap = useCallback(() => {
    setLeft(right);
    setRight(left);
    invalidate();
  }, [invalidate, left, right]);

  const { paste: handlePasteLeft, pasteError: pasteErrorLeft } =
    useGuardedPaste(left, editLeft);

  const { paste: handlePasteRight, pasteError: pasteErrorRight } =
    useGuardedPaste(right, editRight);
  const pasteError = pasteErrorLeft || pasteErrorRight;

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
              invalidate();
            }}
            label="Ignore whitespace"
          />
          <ToolbarCheckbox
            checked={options.ignoreCase}
            onChange={(checked) => {
              setOptions((o) => ({ ...o, ignoreCase: checked }));
              invalidate();
            }}
            label="Ignore case"
          />
          <ToolbarCheckbox
            checked={options.trimLines}
            onChange={(checked) => {
              setOptions((o) => ({ ...o, trimLines: checked }));
              invalidate();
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
              disabled={!canCompare}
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
            Paste text in one or both panels and click Compare
          </ToolEmptyState>
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Each side accepts up to 1,000,000 characters and 3,000 lines. The two
        line counts multiplied together must stay within 250,000. Press
        Ctrl+Enter (Windows/Linux) or Cmd+Enter (macOS) in either input to
        compare. All processing happens locally in your browser. No data is sent
        to any server.
      </ToolFootnote>
    </ToolPage>
  );
}
