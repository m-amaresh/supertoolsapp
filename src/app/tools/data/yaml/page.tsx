"use client";

import { faNetworkWired } from "@fortawesome/free-solid-svg-icons/faNetworkWired";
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
import { toolName } from "@/lib/tools";
import { errorMessage } from "@/lib/utils";
import {
  convertJsonToYaml,
  convertYamlToJson,
  type YamlConversion,
} from "@/lib/yaml";

type Mode = "json-to-yaml" | "yaml-to-json";

const indentOptions = [
  { value: "2", label: "2 spaces" },
  { value: "4", label: "4 spaces" },
  { value: "tab", label: "Tab" },
];

const conversionFailure = (error: unknown): YamlConversion => ({
  error: { message: errorMessage(error, "Failed to process YAML") },
});

export default function YamlConverter() {
  const [input, setInput] = useState("");

  const [mode, setMode] = useState<Mode>("json-to-yaml");
  const [indent, setIndent] = useState("2");
  const [sortKeys, setSortKeys] = useState(false);
  const oversized = input.length > MAX_INPUT_SIZE;
  const compute = useCallback(
    () =>
      mode === "json-to-yaml"
        ? convertJsonToYaml(input, sortKeys)
        : convertYamlToJson(
            input,
            indent === "tab" ? "\t" : Number(indent),
            sortKeys,
          ),
    [input, mode, indent, sortKeys],
  );
  const live = useLiveResult(input.trim() && !oversized ? compute : null, {
    onError: conversionFailure,
    key: `${mode}|${indent}|${sortKeys}`,
  });
  const { output = "", error } = live.value ?? {};

  // While an edit waits for its result, the output is the previous input's:
  // it must not replace the newer text or be copied as if it were current.
  const outputStale = live.pending;
  const handleSwap = useCallback(() => {
    if (!output || outputStale) return;
    setInput(output);
    setMode((current) =>
      current === "json-to-yaml" ? "yaml-to-json" : "json-to-yaml",
    );
  }, [output, outputStale]);

  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

  const inputLabel =
    mode === "json-to-yaml" ? "JSON to Convert" : "YAML to Convert";

  const announcement = useAnnouncement(
    output
      ? `Converted to ${mode === "json-to-yaml" ? "YAML" : "JSON"}. ${output.split("\n").length} lines.`
      : "",
    500,
    output,
  );
  const outputLabel = mode === "json-to-yaml" ? "YAML Output" : "JSON Output";
  const inputPlaceholder =
    mode === "json-to-yaml" ? '{"name":"SuperTools"}' : "name: SuperTools";
  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/data/yaml")}
        description="Convert JSON and YAML in both directions, and validate YAML syntax"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Direction">
              <SegmentedControl
                value={mode}
                onChange={setMode}
                ariaLabel="YAML conversion mode"
                options={[
                  { value: "json-to-yaml", label: "JSON → YAML" },
                  { value: "yaml-to-json", label: "YAML → JSON" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="JSON Indent" htmlFor="yaml-json-indentation">
            <ToolbarSelect
              id="yaml-json-indentation"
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
              <div>
                <span className="font-medium">Conversion failed</span>
                {error.line && error.column && (
                  <span>
                    {" "}
                    at line {error.line}, column {error.column}
                  </span>
                )}
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {error.message}
                </p>
              </div>
            </AlertBox>
          )}

          {/* A verdict never outlives the input it was given for. */}
          {mode === "yaml-to-json" && output && !live.pending && (
            <AlertBox variant="success" role="presentation">
              Valid YAML
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader label={inputLabel} htmlFor="yaml-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="yaml-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={inputPlaceholder}
              rows={12}
              aria-label={inputLabel}
              className={`font-mono min-h-40 md:min-h-72 ${error ? "border-destructive" : ""}`}
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader label={outputLabel} htmlFor="yaml-output">
              {output && (
                <ToolAction
                  icon={faTurnDown}
                  onClick={handleSwap}
                  disabled={outputStale}
                >
                  Use as input
                </ToolAction>
              )}
              {output && <CopyButton text={output} disabled={outputStale} />}
            </ToolFieldHeader>
            <div className="relative">
              <Textarea
                id="yaml-output"
                readOnly
                tabIndex={output ? undefined : -1}
                value={output}
                rows={12}
                aria-label={outputLabel}
                className="field-sizing-content font-mono min-h-40 md:min-h-72"
              />
              {!output && (
                <ToolEmptyState icon={faNetworkWired} overlay>
                  Converted output appears here as you type
                </ToolEmptyState>
              )}
            </div>
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Validation runs as you type. Conversion accepts up to 256 levels of
        nesting and limits expanded aliases. JSON cannot represent cycles or
        non-finite numbers. Quote decimals that require exact precision.
      </ToolFootnote>
    </ToolPage>
  );
}
