"use client";

import { faCode } from "@fortawesome/free-solid-svg-icons/faCode";
import { faPaste } from "@fortawesome/free-solid-svg-icons/faPaste";
import { faTurnDown } from "@fortawesome/free-solid-svg-icons/faTurnDown";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLabel,
  ToolLiveRegion,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
  ToolToolbar,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import { toolName } from "@/lib/tools";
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

export default function XmlFormatter() {
  const { readText, pasteError } = useClipboard();
  const [{ input, output }, { setInput, setOutput, handleClear }] =
    useToolState();

  const [outputMode, setOutputMode] = useState<OutputMode>("format");
  const [indent, setIndent] = useState<XmlIndent>("2");
  const [error, setError] = useState<XmlError | null>(null);
  const [stats, setStats] = useState<XmlStats | null>(null);
  // The document parsed, but no output could be produced from it.
  const [outputError, setOutputError] = useState<string | null>(null);

  const oversized = input.length > MAX_INPUT_SIZE;

  useEffect(() => {
    if (oversized || !input.trim()) {
      setOutput("");
      setError(null);
      setStats(null);
      setOutputError(null);
      return;
    }
    const timer = setTimeout(() => {
      // Start from nothing, so a failure below can never leave the previous
      // input's result on screen.
      setOutput("");
      setStats(null);
      setError(null);
      setOutputError(null);
      try {
        const result = parseXml(input);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setStats(result.stats);
        setOutput(
          outputMode === "minify"
            ? minifyXml(result)
            : formatXml(result, indent),
        );
      } catch (e) {
        // Never report success without a result to show for it.
        setOutput("");
        setOutputError(
          e instanceof Error ? e.message : "The output could not be produced",
        );
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [indent, input, outputMode, oversized, setOutput]);

  const announcement = useAnnouncement(
    output && stats
      ? `XML ${outputMode === "minify" ? "minified" : "formatted"}. ${plural(stats.elements, "element")}.`
      : "",
    500,
    output,
  );

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) setInput(text);
  }, [readText, setInput]);

  const handleUseOutput = useCallback(() => {
    if (output) setInput(output);
  }, [output, setInput]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/data/xml")}
        description="Check XML is well-formed, then format or minify it"
      />

      <ToolCard>
        <ToolToolbar>
          <div className="flex items-center gap-2">
            {(input || output) && (
              <Button type="button" variant="ghost" onClick={handleClear}>
                <FontAwesomeIcon
                  icon={faXmark}
                  className="h-3 w-3"
                  aria-hidden="true"
                />
                Clear
              </Button>
            )}
          </div>
        </ToolToolbar>

        <ToolOptionsBar>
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
                Large input detected. Auto-processing is disabled over 1MB.
              </span>
            </AlertBox>
          )}
          {error && (
            <AlertBox variant="error">
              <span className="font-medium">
                Invalid XML at line {error.line}, column {error.column}
              </span>
              <span className="mt-0.5 text-[12px] text-muted-foreground">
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
              <span className="mt-0.5 text-[12px] text-muted-foreground">
                {outputError}
              </span>
            </AlertBox>
          )}
          {stats && !error && !outputError && (
            <AlertBox variant="success" role="presentation">
              <span>
                Well-formed XML — {plural(stats.elements, "element")},{" "}
                {plural(stats.attributes, "attribute")}, depth {stats.maxDepth}
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody className="grid divide-y divide-border p-0 md:grid-cols-2 md:divide-x md:divide-y-0">
          <section className="p-4">
            <div className="mb-2 flex min-h-8 items-center justify-between">
              <ToolLabel htmlFor="xml-input" className="mb-0">
                XML to {outputMode === "minify" ? "Minify" : "Format"}
              </ToolLabel>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handlePaste}
              >
                <FontAwesomeIcon
                  icon={faPaste}
                  className="h-2.5 w-2.5"
                  aria-hidden="true"
                />
                Paste
              </Button>
            </div>
            <Textarea
              id="xml-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='<note id="1"><to>Ada</to></note>'
              rows={12}
              className={`font-mono min-h-72 ${error ? "border-destructive" : ""}`}
              spellCheck={false}
            />
          </section>

          <section className="p-4">
            <div className="mb-2 flex min-h-8 items-center justify-between">
              <ToolLabel htmlFor="xml-output" className="mb-0">
                {outputMode === "minify" ? "Minified XML" : "Formatted XML"}
              </ToolLabel>
              {output && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleUseOutput}
                >
                  <FontAwesomeIcon
                    icon={faTurnDown}
                    className="h-3 w-3"
                    aria-hidden="true"
                  />
                  Use as input
                </Button>
              )}
              {output && <CopyButton text={output} />}
            </div>

            <div className="relative">
              <Textarea
                id="xml-output"
                readOnly
                value={output}
                rows={12}
                className="field-sizing-content font-mono min-h-72"
              />
              {!output && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-md border border-border bg-background/88">
                  <div className="text-center">
                    <div className="mx-auto mb-3 inline-flex size-10 items-center justify-center rounded-lg bg-foreground/[0.07]">
                      <FontAwesomeIcon
                        icon={faCode}
                        className="h-5 w-5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-[13px] text-muted-foreground">
                      {outputMode === "minify" ? "Minified" : "Formatted"} XML
                      appears here as you type
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </ToolBody>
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
