"use client";

import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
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
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolPane,
  ToolSplitBody,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import {
  type TextResult,
  textFailure,
  useLiveResult,
} from "@/hooks/useLiveResult";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import {
  convertDelimitedToJson,
  convertJsonToDelimited,
  type DelimitedFormat,
} from "@/lib/csv";
import { toolName } from "@/lib/tools";

type Mode = "delimited-to-json" | "json-to-delimited";

const formatOptions = [
  { value: "csv", label: "CSV (,)" },
  { value: "tsv", label: "TSV (tab)" },
];

const jsonIndentOptions = [
  { value: "2", label: "2 spaces" },
  { value: "4", label: "4 spaces" },
  { value: "tab", label: "Tab" },
];

const conversionFailure = textFailure("Failed to convert");

export default function CsvJsonConverter() {
  const [input, setInput] = useState("");

  const [mode, setMode] = useState<Mode>("delimited-to-json");
  const [format, setFormat] = useState<DelimitedFormat>("csv");
  const [hasHeader, setHasHeader] = useState(true);
  const [jsonIndent, setJsonIndent] = useState("2");

  const compute = useCallback(
    (): TextResult => ({
      output:
        mode === "delimited-to-json"
          ? convertDelimitedToJson(input, {
              format,
              hasHeader,
              indent: jsonIndent === "tab" ? "\t" : Number(jsonIndent),
            })
          : convertJsonToDelimited(input, { format, includeHeader: hasHeader }),
    }),
    [input, mode, format, hasHeader, jsonIndent],
  );
  const live = useLiveResult(
    input && input.length <= MAX_INPUT_SIZE ? compute : null,
    {
      onError: conversionFailure,
      key: `${mode}|${format}|${hasHeader}|${jsonIndent}`,
    },
  );
  const { output = "", error } = live.value ?? {};
  // While an edit waits for its result, the output is the previous input's:
  // it must not replace the newer text or be copied as if it were current.
  const outputStale = live.pending;
  const handleSwap = useCallback(() => {
    if (!output || outputStale) return;
    setMode((current) =>
      current === "delimited-to-json"
        ? "json-to-delimited"
        : "delimited-to-json",
    );
    setInput(output);
  }, [output, outputStale]);
  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

  const announcement = useAnnouncement(
    output
      ? `Converted to ${mode === "delimited-to-json" ? "JSON" : format.toUpperCase()}. ${output.split("\n").length} lines.`
      : "",
    500,
    output,
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/data/csv")}
        description="Convert delimited data and JSON arrays locally in your browser"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <SegmentedControl
              value={mode}
              onChange={(value) => setMode(value as Mode)}
              ariaLabel="Conversion mode"
              options={[
                { value: "delimited-to-json", label: "To JSON" },
                { value: "json-to-delimited", label: "From JSON" },
              ]}
            />
          }
        >
          <ToolbarGroup label="Format" htmlFor="csv-delimited-format">
            <ToolbarSelect
              id="csv-delimited-format"
              value={format}
              onChange={(value) => setFormat(value as DelimitedFormat)}
              options={formatOptions}
            />
          </ToolbarGroup>

          <ToolbarCheckbox
            checked={hasHeader}
            onChange={setHasHeader}
            label={
              mode === "delimited-to-json"
                ? "First row is header"
                : "Include header"
            }
          />

          <ToolbarGroup label="JSON Indent" htmlFor="csv-json-indent">
            <ToolbarSelect
              id="csv-json-indent"
              value={jsonIndent}
              onChange={setJsonIndent}
              options={jsonIndentOptions}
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
          {input.length > MAX_INPUT_SIZE && (
            <AlertBox variant="warn">
              <span>
                Large input detected. Auto-processing is disabled over 1,000,000
                characters.
              </span>
            </AlertBox>
          )}
          {error && (
            <AlertBox variant="error">
              <span>{error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader
              label={
                mode === "delimited-to-json"
                  ? format === "csv"
                    ? "CSV to Convert"
                    : "TSV to Convert"
                  : "JSON to Convert"
              }
              htmlFor="csv-json-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="csv-json-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={12}
              className="font-mono min-h-40 md:min-h-72"
              spellCheck={false}
              placeholder={
                mode === "delimited-to-json"
                  ? format === "csv"
                    ? "name,email\nAlice,alice@example.com"
                    : "name\temail\nAlice\talice@example.com"
                  : '[{"name":"Alice","email":"alice@example.com"}]'
              }
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader
              label={
                mode === "delimited-to-json"
                  ? "JSON Output"
                  : format === "csv"
                    ? "CSV Output"
                    : "TSV Output"
              }
              htmlFor="csv-json-output"
            >
              {output && (
                <>
                  <ToolMeta>{output.length.toLocaleString()} chars</ToolMeta>
                  <ToolAction
                    icon={faRightLeft}
                    onClick={handleSwap}
                    disabled={outputStale}
                  >
                    Swap
                  </ToolAction>
                  <CopyButton text={output} disabled={outputStale} />
                </>
              )}
            </ToolFieldHeader>
            <div className="relative">
              <Textarea
                tabIndex={output ? undefined : -1}
                id="csv-json-output"
                readOnly
                value={output}
                rows={12}
                className="field-sizing-content font-mono min-h-40 md:min-h-72 max-h-[32rem]"
              />
              {!output && (
                <ToolEmptyState icon={faRightLeft} overlay>
                  Converted output appears here as you type
                </ToolEmptyState>
              )}
            </div>
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Supports quoted CSV fields, escaped quotes, and TSV using tab
        delimiters. Tables expanded by headers are limited to 1,000,000 data
        cells and 8,000,000 characters of repeated JSON headers.
      </ToolFootnote>
    </ToolPage>
  );
}
