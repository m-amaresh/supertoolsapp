"use client";

import { faDatabase } from "@fortawesome/free-solid-svg-icons/faDatabase";
import { faTurnDown } from "@fortawesome/free-solid-svg-icons/faTurnDown";
import { useCallback, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarGroup, ToolbarSelect } from "@/components/Toolbar";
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
import { useLiveResult } from "@/hooks/useLiveResult";
import {
  formatSql,
  SQL_DIALECT_OPTIONS,
  type SqlDialect,
  type SqlFormatResult,
  type SqlKeywordCase,
} from "@/lib/sql";
import { toolName } from "@/lib/tools";

const keywordCaseOptions: { value: SqlKeywordCase; label: string }[] = [
  { value: "preserve", label: "As written" },
  { value: "upper", label: "UPPERCASE" },
  { value: "lower", label: "lowercase" },
];

const indentOptions = [
  { value: "2", label: "2 spaces" },
  { value: "4", label: "4 spaces" },
  { value: "tab", label: "Tab" },
];

/** The formatter is loaded on first use; a failed load is shown, not thrown. */
const ENGINE_FAILURE =
  "The SQL formatter could not be loaded. Check your connection and try again.";
const engineFailure = (): SqlFormatResult => ({
  ok: false,
  error: ENGINE_FAILURE,
});

/** SQL is parsed, not just reflowed, so cap it lower than plain text tools. */
const MAX_SQL_SIZE = 256 * 1024;

export default function SqlFormatter() {
  const [input, setInput] = useState("");
  const [dialect, setDialect] = useState<SqlDialect>("sql");
  const [keywordCase, setKeywordCase] = useState<SqlKeywordCase>("upper");
  const [indent, setIndent] = useState("2");
  const oversized = input.length > MAX_SQL_SIZE;
  const compute = useCallback(
    () =>
      formatSql(input, {
        dialect,
        keywordCase,
        indent: indent === "tab" ? "tab" : indent === "4" ? 4 : 2,
      }),
    [input, dialect, keywordCase, indent],
  );
  const live = useLiveResult(input.trim() && !oversized ? compute : null, {
    key: `${dialect}|${keywordCase}|${indent}`,
    onError: engineFailure,
  });
  const result = live.value;
  // While an edit waits for its result, the output is the previous input's:
  // it must not replace the newer text or be copied as if it were current.
  const outputStale = live.pending;
  const output = result?.ok ? result.output : "";
  const error = result && !result.ok ? result.error : null;

  const announcement = useAnnouncement(
    output ? `SQL formatted. ${output.split("\n").length} lines.` : "",
    500,
    output,
  );

  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

  const handleUseOutput = useCallback(() => {
    if (output && !outputStale) setInput(output);
  }, [output, outputStale]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/data/sql")}
        description="Format SQL for PostgreSQL, MySQL, SQL Server, SQLite, BigQuery and more"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Dialect" htmlFor="sql-dialect">
              <ToolbarSelect
                id="sql-dialect"
                value={dialect}
                onChange={(value) => setDialect(value as SqlDialect)}
                options={SQL_DIALECT_OPTIONS}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Keywords" htmlFor="sql-keyword-case">
            <ToolbarSelect
              id="sql-keyword-case"
              value={keywordCase}
              onChange={(value) => setKeywordCase(value as SqlKeywordCase)}
              options={keywordCaseOptions}
            />
          </ToolbarGroup>
          <ToolbarGroup label="Indent" htmlFor="sql-indent">
            <ToolbarSelect
              id="sql-indent"
              value={indent}
              onChange={setIndent}
              options={indentOptions}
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
                Large input detected. Formatting is disabled over 256 KB.
              </span>
            </AlertBox>
          )}
          {error === ENGINE_FAILURE ? (
            // Not a problem with the SQL: dialect advice would mislead.
            <AlertBox variant="error">
              <span>{ENGINE_FAILURE}</span>
            </AlertBox>
          ) : (
            error && (
              <AlertBox variant="error">
                <span className="font-medium">Could not format this SQL</span>
                <span className="mt-0.5 text-sm text-muted-foreground">
                  {error.replace(/\.$/, "")}. Check the dialect matches your
                  database.
                </span>
              </AlertBox>
            )
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader label="SQL to Format" htmlFor="sql-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="sql-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="select id, name from users where active = 1"
              rows={12}
              aria-label="SQL to format"
              className={`font-mono min-h-40 md:min-h-72 ${error ? "border-destructive" : ""}`}
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader label="Formatted SQL" htmlFor="sql-output">
              {output && (
                <>
                  <ToolAction
                    icon={faTurnDown}
                    onClick={handleUseOutput}
                    disabled={outputStale}
                  >
                    Use as input
                  </ToolAction>
                  <CopyButton text={output} disabled={outputStale} />
                </>
              )}
            </ToolFieldHeader>
            <div className="relative">
              <Textarea
                id="sql-output"
                readOnly
                tabIndex={output ? undefined : -1}
                value={output}
                rows={12}
                aria-label="Formatted SQL"
                className="field-sizing-content font-mono min-h-40 md:min-h-72"
              />
              {!output && (
                <ToolEmptyState icon={faDatabase} overlay>
                  Formatted SQL appears here as you type
                </ToolEmptyState>
              )}
            </div>
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Formatting changes only whitespace and, if you choose, keyword case:
        identifiers, strings and comments stay as written. It checks syntax only
        as far as it needs to lay the query out, so it is not a validator.
        Formatted with the open-source sql-formatter library, locally in your
        browser.
      </ToolFootnote>
    </ToolPage>
  );
}
