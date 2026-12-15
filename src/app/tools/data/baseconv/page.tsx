"use client";

import { faRightLeft } from "@fortawesome/free-solid-svg-icons/faRightLeft";
import { useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarGroup, ToolbarSelect } from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import {
  ToolEmptyState,
  ToolFieldHeader,
  ToolValueRow,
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
import { Input } from "@/components/ui/input";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useGuardedPaste } from "@/hooks/useClipboard";
import { BASE_LABELS, convertBase, type NumberBase } from "@/lib/baseconv";
import { toolName } from "@/lib/tools";

const baseOptions = [
  { value: "dec", label: "Decimal (10)" },
  { value: "hex", label: "Hexadecimal (16)" },
  { value: "bin", label: "Binary (2)" },
  { value: "oct", label: "Octal (8)" },
];

const allBases: NumberBase[] = ["bin", "oct", "dec", "hex"];

export default function NumberBaseConverter() {
  const [input, setInput] = useState("");
  const [fromBase, setFromBase] = useState<NumberBase>("dec");

  const result = useMemo(() => convertBase(input, fromBase), [input, fromBase]);

  const announcement = useAnnouncement(
    result.dec && !result.error
      ? `Converted from ${fromBase}. Decimal ${result.dec}.`
      : "",
    500,
    result?.dec,
  );

  const hasResult =
    !result.error &&
    (result.bin.length > 0 ||
      result.oct.length > 0 ||
      result.dec.length > 0 ||
      result.hex.length > 0);

  const { paste: handlePaste, pasteError } = useGuardedPaste(input, setInput);

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/data/baseconv")}
        description="Convert numbers between binary, octal, decimal, and hexadecimal"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup
              label="Input Base"
              htmlFor="baseconv-input-number-base"
            >
              <ToolbarSelect
                id="baseconv-input-number-base"
                value={fromBase}
                onChange={(v) => setFromBase(v as NumberBase)}
                options={baseOptions}
              />
            </ToolbarGroup>
          }
        />

        <ToolStatusStack>
          {pasteError && (
            <AlertBox variant="error">
              <span>
                Clipboard access denied — use Ctrl+V / Cmd+V to paste directly.
              </span>
            </AlertBox>
          )}
          {result.error && (
            <AlertBox variant="error">
              <span>{result.error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader label="Input Number" htmlFor="baseconv-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? () => setInput("") : undefined}
              />
            </ToolFieldHeader>
            <Input
              id="baseconv-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Enter a ${BASE_LABELS[fromBase].toLowerCase()} number...`}
              aria-label="Number input"
              className="h-10 font-mono"
              spellCheck={false}
            />
          </section>
        </ToolBody>

        {hasResult ? (
          <div className="border-t border-border">
            <ToolFieldHeader label="All Bases" className="mb-0 px-4 py-3">
              <CopyButton
                text={allBases
                  .map((b) => `${BASE_LABELS[b]}: ${result[b]}`)
                  .join("\n")}
              />
            </ToolFieldHeader>
            <div className="divide-y divide-border">
              {allBases.map((base) => (
                <ToolValueRow
                  key={base}
                  label={BASE_LABELS[base]}
                  value={result[base]}
                />
              ))}
            </div>
          </div>
        ) : (
          !result.error && (
            <ToolEmptyState icon={faRightLeft} className="mx-4 mb-4">
              Converted bases appear here as you type
            </ToolEmptyState>
          )
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Convert signed integers up to 1,000,000 input characters with{" "}
        <code>BigInt</code>. The 0x, 0b and 0o prefixes must match the selected
        base.
      </ToolFootnote>
    </ToolPage>
  );
}
