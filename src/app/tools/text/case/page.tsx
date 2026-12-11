"use client";

import { faFont } from "@fortawesome/free-solid-svg-icons/faFont";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { InputActions } from "@/components/tool/InputActions";
import { ToolEmptyState, ToolFieldHeader } from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolLiveRegion,
  ToolMeta,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import { type CaseType, caseOptions, convertCaseMultiline } from "@/lib/case";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import { toolName } from "@/lib/tools";

export default function CaseConverter() {
  const { readText, pasteError } = useClipboard();
  const [{ input, output }, { setInput, setOutput, handleClear }] =
    useToolState();

  const [activeCase, setActiveCase] = useState<CaseType>("camel");

  const announcement = useAnnouncement(
    output
      ? `Converted to ${activeCase} case. ${output.length} characters.`
      : "",
    500,
    output,
  );

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [debouncedInput, setDebouncedInput] = useState("");

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedInput(input);
    }, 200);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [input]);

  const allConversions = useMemo(() => {
    if (!debouncedInput.trim()) return null;
    if (debouncedInput.length > MAX_INPUT_SIZE) return null;
    const result = {} as Record<CaseType, string>;
    for (const opt of caseOptions) {
      result[opt.value] = convertCaseMultiline(debouncedInput, opt.value);
    }
    return result;
  }, [debouncedInput]);

  useEffect(() => {
    if (!allConversions) {
      setOutput("");
      return;
    }
    setOutput(allConversions[activeCase]);
  }, [activeCase, allConversions, setOutput]);

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) setInput(text);
  }, [readText, setInput]);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/text/case")}
        description="Convert text between camelCase, snake_case, and other formats"
      />

      <ToolCard>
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
                Input exceeds 1MB — conversion disabled to prevent UI freezing.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <ToolFieldHeader label="Input Text" htmlFor="case-input">
            <InputActions
              onPaste={handlePaste}
              onClear={input || output ? handleClear : undefined}
            />
          </ToolFieldHeader>
          <Textarea
            id="case-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Enter text to convert..."
            rows={4}
            aria-label="Input text"
            className="font-mono min-h-40"
            spellCheck={false}
          />
        </ToolBody>

        {input.trim() ? (
          <div className="border-t border-border">
            <div className="flex items-center justify-between px-4 py-3">
              <ToolMeta>All Conversions</ToolMeta>
              {output && <CopyButton text={output} />}
            </div>
            <div className="divide-y divide-border">
              {caseOptions.map((opt) => {
                const converted = allConversions?.[opt.value] ?? "";
                const isActive = activeCase === opt.value;

                return (
                  <div
                    key={opt.value}
                    className={`flex w-full items-center gap-4 px-4 py-3 transition-all duration-150 ${
                      isActive ? "bg-muted/40" : "hover:bg-muted"
                    }`}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={`w-32 flex-shrink-0 justify-start px-2 ${
                        isActive
                          ? "text-foreground hover:text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      onClick={() => setActiveCase(opt.value)}
                      aria-pressed={isActive}
                    >
                      {opt.label}
                    </Button>
                    <code className="flex-1 truncate font-mono text-[13px] text-foreground">
                      {converted}
                    </code>
                    <CopyButton text={converted} />
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <ToolEmptyState icon={faFont} className="mx-4 mb-4">
            Case conversions appear here as you type
          </ToolEmptyState>
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        All processing happens locally in your browser. No data is sent to any
        server.
      </ToolFootnote>
    </ToolPage>
  );
}
