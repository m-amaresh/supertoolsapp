"use client";

import { faCheck } from "@fortawesome/free-solid-svg-icons/faCheck";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useMemo, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Button } from "@/components/ui/button";
import { type DiffLine, getDiffStats } from "@/lib/diff";
import { ToolFieldHeader } from "./ToolFields";
import { ToolMeta } from "./ToolScaffold";

/** Only the first N lines render at first; the rest load on demand. */
const DIFF_RENDER_LIMIT = 500;

interface DiffViewProps {
  diff: DiffLine[];
  /** Focus target after a comparison; the region is not in the tab order. */
  resultRef?: React.Ref<HTMLDivElement>;
  label?: string;
  /** Shown when nothing differs. */
  identicalText?: string;
  /** Shown when both sides are empty. */
  emptyText?: string;
}

/**
 * A line diff with line numbers, +/- markers, counts and a Copy of the whole
 * diff in unified-style text. Shared by the text and PDF comparison tools so
 * a diff reads the same wherever it appears.
 */
export function DiffView({
  diff,
  resultRef,
  label = "Diff Result",
  identicalText = "Texts are identical",
  emptyText = "Both texts are empty",
}: DiffViewProps) {
  const stats = useMemo(() => getDiffStats(diff), [diff]);
  // Expanded for this diff only: a new comparison starts collapsed again.
  const [expandedFor, setExpandedFor] = useState<DiffLine[] | null>(null);
  const showAll = expandedFor === diff;

  return (
    // tabIndex -1 so focus can be moved here programmatically after a
    // comparison without adding the region to the tab order.
    <div
      ref={resultRef}
      tabIndex={-1}
      className="border-t border-border outline-none"
    >
      <div className="bg-muted/40 flex items-center justify-between px-4 py-2">
        <ToolFieldHeader label={label} className="mb-0 w-full">
          <ToolMeta className="mr-2 tabular-nums">
            <span className="text-success-foreground">+{stats.added}</span>
            {" / "}
            <span className="text-error-foreground">-{stats.removed}</span>
            {" / "}
            {stats.unchanged} unchanged
          </ToolMeta>
          <CopyButton
            text={diff
              .map(
                (l) =>
                  `${l.type === "added" ? "+" : l.type === "removed" ? "-" : " "} ${l.text}`,
              )
              .join("\n")}
          />
        </ToolFieldHeader>
      </div>
      <div className="max-h-96 overflow-y-auto font-mono text-sm leading-relaxed">
        {diff.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            {emptyText}
          </div>
        ) : stats.added === 0 && stats.removed === 0 ? (
          <div className="py-8 text-center">
            <div className="bg-success/12 mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg">
              <FontAwesomeIcon
                icon={faCheck}
                className="text-success h-4 w-4"
                aria-hidden="true"
              />
            </div>
            <p className="text-sm text-muted-foreground">{identicalText}</p>
          </div>
        ) : (
          <>
            {(showAll ? diff : diff.slice(0, DIFF_RENDER_LIMIT)).map((line) => (
              <div
                key={`${line.type}-${line.leftNum ?? "x"}-${line.rightNum ?? "x"}`}
                className={`flex ${
                  line.type === "added"
                    ? "bg-success/12"
                    : line.type === "removed"
                      ? "bg-destructive/10"
                      : ""
                }`}
              >
                <span className="border-border w-10 flex-shrink-0 select-none border-r py-0.5 pr-2 text-right text-xs text-muted-foreground">
                  {line.leftNum ?? ""}
                </span>
                <span className="border-border w-10 flex-shrink-0 select-none border-r py-0.5 pr-2 text-right text-xs text-muted-foreground">
                  {line.rightNum ?? ""}
                </span>
                <span
                  className={`w-6 flex-shrink-0 select-none py-0.5 text-center font-semibold ${
                    line.type === "added"
                      ? "text-success"
                      : line.type === "removed"
                        ? "text-destructive"
                        : "text-muted-foreground"
                  }`}
                >
                  {line.type === "added"
                    ? "+"
                    : line.type === "removed"
                      ? "-"
                      : " "}
                </span>
                <span
                  className={`flex-1 py-0.5 pr-4 ${
                    line.type === "added"
                      ? "text-success"
                      : line.type === "removed"
                        ? "text-destructive"
                        : "text-foreground"
                  }`}
                >
                  {line.text || "\u00A0"}
                </span>
              </div>
            ))}
            {!showAll && diff.length > DIFF_RENDER_LIMIT && (
              <div className="border-border border-t px-4 py-3 text-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setExpandedFor(diff)}
                >
                  Show {diff.length - DIFF_RENDER_LIMIT} more lines
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
