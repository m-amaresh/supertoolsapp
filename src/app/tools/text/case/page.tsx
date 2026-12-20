"use client";

import { faFont } from "@fortawesome/free-solid-svg-icons/faFont";
import { useCallback, useState } from "react";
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
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { useLiveResult } from "@/hooks/useLiveResult";
import { type CaseType, caseOptions, convertCaseMultiline } from "@/lib/case";
import { MAX_INPUT_SIZE } from "@/lib/constants";
import { toolName } from "@/lib/tools";

export default function CaseConverter() {
  const [input, setInput] = useState("");

  const [activeCase, setActiveCase] = useState<CaseType>("camel");

  const compute = useCallback(
    () =>
      caseOptions.map((option) => ({
        ...option,
        converted: convertCaseMultiline(input, option.value),
      })),
    [input],
  );
  const live = useLiveResult(
    input.trim() && input.length <= MAX_INPUT_SIZE ? compute : null,
    { delayMs: 200 },
  );
  const allConversions = live.value;
  // While an edit waits for its result, the conversions are the previous
  // input's: they must not be copied as if they were current.
  const outputStale = live.pending;
  const output =
    allConversions?.find((option) => option.value === activeCase)?.converted ??
    "";
  const announcement = useAnnouncement(
    output
      ? `Converted to ${activeCase} case. ${output.length} characters.`
      : "",
    500,
    output,
  );

  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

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
                Input exceeds 1,000,000 characters — conversion disabled to
                prevent UI freezing.
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <ToolFieldHeader label="Input Text" htmlFor="case-input">
            <InputActions
              onPaste={handlePaste}
              onClear={input ? () => setInput("") : undefined}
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

        {allConversions ? (
          <div className="border-t border-border">
            <ToolFieldHeader
              label={`Selected · ${allConversions.find((opt) => opt.value === activeCase)?.label}`}
              className="mb-0 px-4 py-3"
            >
              {output && <CopyButton text={output} disabled={outputStale} />}
            </ToolFieldHeader>
            <div className="divide-y divide-border">
              {allConversions.map((opt) => {
                const converted = opt.converted;
                const isActive = activeCase === opt.value;

                return (
                  <div
                    key={opt.value}
                    className={`flex w-full flex-wrap items-center gap-2 px-4 sm:gap-4 py-3 transition-all duration-150 ${
                      isActive ? "bg-muted/40" : "hover:bg-muted"
                    }`}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={`w-36 flex-shrink-0 justify-start px-2 ${
                        isActive
                          ? "text-foreground hover:text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      onClick={() => setActiveCase(opt.value)}
                      aria-pressed={isActive}
                    >
                      {opt.label}
                    </Button>
                    <code className="min-w-12 flex-1 break-all whitespace-pre-wrap font-mono text-sm text-foreground">
                      {converted}
                    </code>
                    <CopyButton text={converted} disabled={outputStale} />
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
