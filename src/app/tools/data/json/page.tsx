"use client";

import { faFileCode } from "@fortawesome/free-solid-svg-icons/faFileCode";
import { faTurnDown } from "@fortawesome/free-solid-svg-icons/faTurnDown";
import { useCallback, useState } from "react";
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
import { MAX_INPUT_SIZE } from "@/lib/constants";
import { formatJson, shouldShowValidJsonStatus } from "@/lib/json";
import { toolName } from "@/lib/tools";

type OutputMode = "format" | "minify";

const indentOptions = [
  { value: "2", label: "2 spaces" },
  { value: "4", label: "4 spaces" },
  { value: "tab", label: "Tab" },
];

export default function JsonFormatter() {
  const [input, setInput] = useState("");

  const [outputMode, setOutputMode] = useState<OutputMode>("format");
  const [indent, setIndent] = useState("2");
  const [sortKeys, setSortKeys] = useState(false);
  const oversized = input.length > MAX_INPUT_SIZE;
  const compute = useCallback(() => {
    if (oversized) return {};
    const spacing = indent === "tab" ? "\t" : Number(indent);
    return formatJson(input, outputMode === "minify" ? 0 : spacing, sortKeys);
  }, [input, indent, outputMode, sortKeys, oversized]);
  const { output = "", error } = useLiveResult(compute) ?? {};

  const handleUseOutput = useCallback(() => {
    if (output) setInput(output);
  }, [output]);

  const announcement = useAnnouncement(
    output
      ? `JSON ${outputMode === "minify" ? "minified" : "formatted"}. ${output.split("\n").length} lines.`
      : "",
    500,
    output,
  );

  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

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
                Large input detected. Auto-processing is disabled over 1,000,000
                characters.
              </span>
            </AlertBox>
          )}

          {error && (
            <AlertBox variant="error">
              <span className="font-medium">
                Could not format JSON
                {error.line && error.column
                  ? ` at line ${error.line}, column ${error.column}`
                  : ""}
              </span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                {error.message}
              </span>
            </AlertBox>
          )}

          {output &&
            shouldShowValidJsonStatus({
              input,
              hasError: Boolean(error),
              oversized,
            }) && (
              <AlertBox variant="success" role="presentation">
                <span>Valid JSON</span>
              </AlertBox>
            )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader label="Input JSON" htmlFor="json-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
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
          </ToolPane>

          <ToolPane>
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
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Numbers keep their original spelling. Duplicate keys keep the last
        value. The formatter accepts up to 256 levels of nesting and limits
        expanded output.
      </ToolFootnote>
    </ToolPage>
  );
}
