"use client";

import { faCode } from "@fortawesome/free-solid-svg-icons/faCode";
import { faTurnDown } from "@fortawesome/free-solid-svg-icons/faTurnDown";
import { useCallback, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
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
  formatXml,
  minifyXml,
  parseXml,
  type XmlError,
  type XmlIndent,
  type XmlStats,
} from "@/lib/xml";

type OutputMode = "format" | "minify";

const indentOptions = [
  { value: "2", label: "2 spaces" },
  { value: "4", label: "4 spaces" },
  { value: "tab", label: "Tab" },
];

function plural(n: number, word: string): string {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

interface XmlView {
  output?: string;
  stats?: XmlStats;
  error?: XmlError;
  /** The document parsed, but no output could be produced from it. */
  outputError?: string;
}

const OUTPUT_FAILED = "The output could not be produced";
const outputFailure = (error: unknown): XmlView => ({
  outputError: errorMessage(error, OUTPUT_FAILED),
});

export default function XmlFormatter() {
  const [input, setInput] = useState("");

  const [outputMode, setOutputMode] = useState<OutputMode>("format");
  const [indent, setIndent] = useState<XmlIndent>("2");
  const oversized = input.length > MAX_INPUT_SIZE;
  const compute = useCallback((): XmlView => {
    let stats: XmlStats | undefined;
    try {
      const result = parseXml(input);
      if (!result.ok) return { error: result.error };
      stats = result.stats;
      return {
        stats,
        output:
          outputMode === "minify"
            ? minifyXml(result)
            : formatXml(result, indent),
      };
    } catch (error) {
      return {
        stats,
        outputError: errorMessage(error, OUTPUT_FAILED),
      };
    }
  }, [input, outputMode, indent]);
  const live = useLiveResult(input.trim() && !oversized ? compute : null, {
    onError: outputFailure,
    key: `${outputMode}|${indent}`,
  });
  const { output = "", stats, error, outputError } = live.value ?? {};

  const announcement = useAnnouncement(
    output && stats
      ? `XML ${outputMode === "minify" ? "minified" : "formatted"}. ${plural(stats.elements, "element")}.`
      : "",
    500,
    output,
  );

  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

  // While an edit waits for its result, the output is the previous input's:
  // it must not replace the newer text or be copied as if it were current.
  const outputStale = live.pending;
  const handleUseOutput = useCallback(() => {
    if (output && !outputStale) setInput(output);
  }, [output, outputStale]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/data/xml")}
        description="Check XML is well-formed, then format or minify it"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Output">
              <SegmentedControl
                value={outputMode}
                onChange={setOutputMode}
                ariaLabel="XML output mode"
                options={[
                  { value: "format", label: "Format" },
                  { value: "minify", label: "Minify" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          {outputMode === "format" && (
            <ToolbarGroup label="Indent" htmlFor="xml-indentation">
              <ToolbarSelect
                id="xml-indentation"
                value={indent}
                onChange={(value) => setIndent(value as XmlIndent)}
                options={indentOptions}
              />
            </ToolbarGroup>
          )}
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
                Invalid XML at line {error.line}, column {error.column}
              </span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                {error.message}
              </span>
            </AlertBox>
          )}
          {outputError && (
            <AlertBox variant="error">
              <span className="font-medium">
                {stats
                  ? "Well-formed XML, but no output was produced"
                  : "The document could not be checked"}
              </span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                {outputError}
              </span>
            </AlertBox>
          )}
          {/* A verdict never outlives the input it was given for. */}
          {stats && !error && !outputError && !live.pending && (
            <AlertBox variant="success" role="presentation">
              <span>
                Well-formed XML — {plural(stats.elements, "element")},{" "}
                {plural(stats.attributes, "attribute")}, depth {stats.maxDepth}
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader
              label={
                <>XML to {outputMode === "minify" ? "Minify" : "Format"}</>
              }
              htmlFor="xml-input"
            >
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="xml-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='<note id="1"><to>Ada</to></note>'
              rows={12}
              className={`font-mono min-h-40 md:min-h-72 ${error ? "border-destructive" : ""}`}
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader
              label={outputMode === "minify" ? "Minified XML" : "Formatted XML"}
              htmlFor="xml-output"
            >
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
                id="xml-output"
                readOnly
                tabIndex={output ? undefined : -1}
                value={output}
                rows={12}
                className="field-sizing-content font-mono min-h-40 md:min-h-72"
              />
              {!output && (
                <ToolEmptyState icon={faCode} overlay>
                  {outputMode === "minify" ? "Minified" : "Formatted"} XML
                  appears here as you type
                </ToolEmptyState>
              )}
            </div>
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Checks well-formedness (XML 1.0 and namespaces), not DTD or schema
        validity. Only indentation between tags is changed: text, entities,
        CDATA, comments and inline whitespace are kept exactly, and mixed
        content and xml:space=&quot;preserve&quot; blocks are not reflowed.
        Everything runs locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
