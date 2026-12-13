"use client";

import { faCode } from "@fortawesome/free-solid-svg-icons/faCode";
import { useCallback, useEffect, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarCheckbox,
  ToolbarGroup,
} from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import { ToolEmptyState, ToolFieldHeader } from "@/components/tool/ToolFields";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import { validateJson } from "@/lib/json";
import { jsonToTypeScript } from "@/lib/json-to-ts";
import { toolName } from "@/lib/tools";

type Declaration = "interface" | "type";

export default function JsonToTypeScript() {
  const { readText, pasteError } = useClipboard();
  const [{ input, output }, { setInput, setOutput, handleClear }] =
    useToolState();
  const [declaration, setDeclaration] = useState<Declaration>("interface");
  const [rootName, setRootName] = useState("Root");
  const [exported, setExported] = useState(true);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<{
    message: string;
    line?: number;
    column?: number;
  } | null>(null);
  const oversized = input.length > MAX_INPUT_SIZE;

  useEffect(() => {
    if (oversized || !input.trim()) {
      setOutput("");
      setError(null);
      return;
    }
    const timer = setTimeout(() => {
      const validation = validateJson(input);
      if (!validation.valid) {
        setOutput("");
        setError(validation.error ?? { message: "Invalid JSON" });
        return;
      }
      const result = jsonToTypeScript(validation.parsed, {
        rootName,
        declaration,
        exported,
      });
      if (!result.ok) {
        setOutput("");
        setError({ message: result.error });
        return;
      }
      setError(null);
      setOutput(result.output);
      setCount(result.declarations);
    }, 300);
    return () => clearTimeout(timer);
  }, [declaration, exported, input, oversized, rootName, setOutput]);

  const announcement = useAnnouncement(
    output
      ? `TypeScript generated: ${count} ${count === 1 ? "type" : "types"}.`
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
        title={toolName("/tools/data/json-to-ts")}
        description="Generate TypeScript interfaces or types from a JSON sample, with optional fields and unions inferred"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Declare as">
              <SegmentedControl
                value={declaration}
                onChange={setDeclaration}
                ariaLabel="Declaration style"
                options={[
                  { value: "interface", label: "Interface" },
                  { value: "type", label: "Type" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Root name" htmlFor="json-ts-root">
            <Input
              id="json-ts-root"
              value={rootName}
              onChange={(e) => setRootName(e.target.value)}
              className="h-9 w-32 font-mono"
              spellCheck={false}
              autoComplete="off"
            />
          </ToolbarGroup>
          <ToolbarCheckbox
            checked={exported}
            onChange={setExported}
            label="Export"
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
                Could not read the JSON
                {error.line && error.column
                  ? ` at line ${error.line}, column ${error.column}`
                  : ""}
              </span>
              <span className="mt-0.5 text-sm text-muted-foreground">
                {error.message}
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolSplitBody>
          <ToolPane>
            <ToolFieldHeader label="JSON to Convert" htmlFor="json-ts-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input || output ? handleClear : undefined}
              />
            </ToolFieldHeader>
            <Textarea
              id="json-ts-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='{"id": 1, "name": "Ada", "tags": ["admin"]}'
              rows={12}
              aria-label="JSON to convert"
              className={`font-mono min-h-40 md:min-h-72 ${error ? "border-destructive" : ""}`}
              spellCheck={false}
            />
          </ToolPane>

          <ToolPane>
            <ToolFieldHeader label="TypeScript Types" htmlFor="json-ts-output">
              {output && (
                <>
                  <ToolMeta className="mr-1">
                    {count} {count === 1 ? "type" : "types"}
                  </ToolMeta>
                  <CopyButton text={output} />
                </>
              )}
            </ToolFieldHeader>
            <div className="relative">
              <Textarea
                id="json-ts-output"
                readOnly
                tabIndex={output ? undefined : -1}
                value={output}
                rows={12}
                aria-label="TypeScript types"
                className="field-sizing-content font-mono min-h-40 md:min-h-72"
              />
              {!output && (
                <ToolEmptyState icon={faCode} overlay>
                  TypeScript types appear here as you type
                </ToolEmptyState>
              )}
            </div>
          </ToolPane>
        </ToolSplitBody>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Types describe the sample you paste: a key missing from some array items
        becomes optional, a key with different value types becomes a union, and
        an empty array is <code className="font-mono">unknown[]</code> because
        there is nothing to infer from. Paste a representative sample, and check
        strings that are really dates or enums. All processing happens locally
        in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
