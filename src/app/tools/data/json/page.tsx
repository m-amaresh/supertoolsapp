"use client";

import { faFileCode } from "@fortawesome/free-solid-svg-icons/faFileCode";
import { faTurnDown } from "@fortawesome/free-solid-svg-icons/faTurnDown";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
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
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  shouldShowValidJsonStatus,
  sortJsonKeys,
  validateJson,
} from "@/lib/json";
import { toolName } from "@/lib/tools";

type OutputMode = "format" | "minify";

const indentOptions = [
  { value: "2", label: "2 spaces" },
  { value: "4", label: "4 spaces" },
  { value: "tab", label: "Tab" },
];

export default function JsonFormatter() {
  const { readText, pasteError } = useClipboard();
  const [{ input, output }, { setInput, setOutput, handleClear }] =
    useToolState();

  const [outputMode, setOutputMode] = useState<OutputMode>("format");
  const [indent, setIndent] = useState("2");
  const [sortKeys, setSortKeys] = useState(false);
  const [error, setError] = useState<{
    message: string;
    line?: number;
    column?: number;
  } | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const oversized = input.length > MAX_INPUT_SIZE;

  const processJson = useCallback(
    (
      text: string,
      indentVal: string,
      shouldSort: boolean,
      mode: OutputMode,
    ) => {
      setError(null);
      setOutput("");

      if (!text.trim()) return;

      const validation = validateJson(text);
      if (!validation.valid && validation.error) {
        setError(validation.error);
        return;
      }

      const parsed = shouldSort
        ? sortJsonKeys(validation.parsed)
        : validation.parsed;

      if (mode === "minify") {
        setOutput(JSON.stringify(parsed));
        return;
      }

      const indentNum =
        indentVal === "tab" ? "\t" : Number.parseInt(indentVal, 10);
      setOutput(JSON.stringify(parsed, null, indentNum));
    },
    [setOutput],
  );

  useEffect(() => {
    if (oversized) {
      setOutput("");
      setError(null);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      processJson(input, indent, sortKeys, outputMode);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [indent, input, outputMode, oversized, processJson, sortKeys, setOutput]);

  const handleUseOutput = useCallback(() => {
    if (output) setInput(output);
  }, [output, setInput]);

  const announcement = useAnnouncement(
    output
      ? `JSON ${outputMode === "minify" ? "minified" : "formatted"}. ${output.split("\n").length} lines.`
      : "",
    500,
    output,
  );

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) setInput(text);
  }, [readText, setInput]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/data/json")}
        description="Validate, format, and minify JSON with error highlighting"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Output">
              <SegmentedControl
                value={outputMode}
                onChange={setOutputMode}
                ariaLabel="JSON output mode"
                options={[
                  { value: "format", label: "Format" },
                  { value: "minify", label: "Minify" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Indent" htmlFor="json-indentation">
            <ToolbarSelect
              id="json-indentation"
              value={indent}
              onChange={setIndent}
              options={indentOptions}
            />
          </ToolbarGroup>

          <ToolbarCheckbox
            checked={sortKeys}
            onChange={setSortKeys}
            label="Sort keys"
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

          {error && (
            <AlertBox variant="error">
              <span className="font-medium">
                Invalid JSON
                {error.line && error.column
                  ? ` at line ${error.line}, column ${error.column}`
                  : ""}
              </span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                {error.message}
              </span>
            </AlertBox>
          )}

          {shouldShowValidJsonStatus({
            input,
            hasError: Boolean(error),
            oversized,
          }) && (
            <AlertBox variant="success" role="presentation">
              <span>Valid JSON</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody className="grid divide-y divide-border p-0 md:grid-cols-2 md:divide-x md:divide-y-0">
          <section className="p-4">
            <ToolFieldHeader label="Input JSON" htmlFor="json-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input || output ? handleClear : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="json-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='{"key": "value"}'
              rows={12}
              aria-label="Input JSON"
              className={`font-mono min-h-40 md:min-h-72 ${error ? "border-destructive" : ""}`}
              spellCheck={false}
            />
          </section>

          <section className="p-4">
            <ToolFieldHeader label="Output" htmlFor="json-output">
              {output && (
                <>
                  <ToolAction icon={faTurnDown} onClick={handleUseOutput}>
                    Use as input
                  </ToolAction>
                  <CopyButton text={output} />
                </>
              )}
            </ToolFieldHeader>

            <div className="relative">
              <Textarea
                id="json-output"
                readOnly
                tabIndex={output ? undefined : -1}
                value={output}
                rows={12}
                aria-label="Formatted output"
                className="field-sizing-content font-mono min-h-40 md:min-h-72"
              />
              {!output && (
                <ToolEmptyState icon={faFileCode} overlay>
                  {outputMode === "minify" ? "Minified" : "Formatted"} JSON
                  appears here as you type
                </ToolEmptyState>
              )}
            </div>
          </section>
        </ToolBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        All processing happens locally in your browser. No data is sent to any
        server.
      </ToolFootnote>
    </ToolPage>
  );
}
