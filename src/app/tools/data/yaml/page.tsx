"use client";

import { faCircleCheck } from "@fortawesome/free-solid-svg-icons/faCircleCheck";
import { faNetworkWired } from "@fortawesome/free-solid-svg-icons/faNetworkWired";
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
import { toolName } from "@/lib/tools";
import {
  convertJsonToYaml,
  convertYamlToJson,
  validateYaml,
  type YamlError,
} from "@/lib/yaml";

type Mode = "json-to-yaml" | "yaml-to-json";

const indentOptions = [
  { value: "2", label: "2 spaces" },
  { value: "4", label: "4 spaces" },
  { value: "tab", label: "Tab" },
];

export default function YamlConverter() {
  const { readText, pasteError } = useClipboard();
  const [{ input, output }, { setInput, setOutput }] = useToolState();

  const [mode, setMode] = useState<Mode>("json-to-yaml");
  const [indent, setIndent] = useState("2");
  const [sortKeys, setSortKeys] = useState(false);
  const [error, setError] = useState<YamlError | null>(null);
  const [yamlValidation, setYamlValidation] = useState<{
    valid: boolean;
    error?: YamlError;
  } | null>(null);
  const processSeqRef = useRef(0);
  const validateSeqRef = useRef(0);

  const processInput = useCallback(
    async (
      text: string,
      currentMode: Mode,
      indentValue: string,
      sort: boolean,
    ) => {
      const seq = ++processSeqRef.current;
      setError(null);
      setOutput("");
      setYamlValidation(null);

      if (!text.trim()) return;

      if (currentMode === "json-to-yaml") {
        const result = await convertJsonToYaml(text, sort);
        if (seq !== processSeqRef.current) return;
        if (result.error) {
          setError(result.error);
          return;
        }
        setOutput(result.output ?? "");
        return;
      }

      const indentValueResolved =
        indentValue === "tab" ? "\t" : Number.parseInt(indentValue, 10);
      const result = await convertYamlToJson(text, indentValueResolved, sort);
      if (seq !== processSeqRef.current) return;
      if (result.error) {
        setError(result.error);
        return;
      }
      setOutput(result.output ?? "");
    },
    [setOutput],
  );

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (input.length > MAX_INPUT_SIZE) {
      setOutput("");
      setError(null);
      setYamlValidation(null);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void processInput(input, mode, indent, sortKeys);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [indent, input, mode, processInput, sortKeys, setOutput]);

  const handleValidateYaml = useCallback(() => {
    if (input.length > MAX_INPUT_SIZE) return;
    const validate = async () => {
      const seq = ++validateSeqRef.current;
      setError(null);
      setOutput("");
      const result = await validateYaml(input);
      if (seq !== validateSeqRef.current) return;
      setYamlValidation({ valid: result.valid, error: result.error });
    };
    void validate();
  }, [input, setOutput]);

  const handleSwap = useCallback(() => {
    if (!output) return;
    processSeqRef.current++;
    validateSeqRef.current++;
    setInput(output);
    setOutput("");
    setError(null);
    setYamlValidation(null);
    setMode((current) =>
      current === "json-to-yaml" ? "yaml-to-json" : "json-to-yaml",
    );
  }, [output, setInput, setOutput]);

  const handleModeChange = useCallback(
    (newMode: Mode) => {
      if (newMode === mode) return;
      if (output) {
        handleSwap();
      } else {
        processSeqRef.current++;
        validateSeqRef.current++;
        setError(null);
        setYamlValidation(null);
        setMode(newMode);
      }
    },
    [mode, output, handleSwap],
  );

  const handleClear = useCallback(() => {
    processSeqRef.current++;
    validateSeqRef.current++;
    setInput("");
    setOutput("");
    setError(null);
    setYamlValidation(null);
  }, [setInput, setOutput]);

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) setInput(text);
  }, [readText, setInput]);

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
  const oversized = input.length > MAX_INPUT_SIZE;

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
                onChange={handleModeChange}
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
                Large input detected. Auto-processing is disabled over 1MB.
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

          {yamlValidation && (
            <AlertBox variant={yamlValidation.valid ? "success" : "error"}>
              <div>
                {yamlValidation.valid ? (
                  <span className="font-medium">Valid YAML</span>
                ) : (
                  <>
                    <span className="font-medium">Invalid YAML</span>
                    {yamlValidation.error?.line &&
                      yamlValidation.error.column && (
                        <span>
                          {" "}
                          at line {yamlValidation.error.line}, column{" "}
                          {yamlValidation.error.column}
                        </span>
                      )}
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {yamlValidation.error?.message}
                    </p>
                  </>
                )}
              </div>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody className="grid divide-y divide-border p-0 md:grid-cols-2 md:divide-x md:divide-y-0">
          <section className="p-4">
            <ToolFieldHeader label={inputLabel} htmlFor="yaml-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input || output ? handleClear : undefined}
              >
                {mode === "yaml-to-json" && (
                  <ToolAction icon={faCircleCheck} onClick={handleValidateYaml}>
                    Validate
                  </ToolAction>
                )}
              </InputActions>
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
          </section>

          <section className="p-4">
            <ToolFieldHeader label={outputLabel} htmlFor="yaml-output">
              {output && (
                <ToolAction icon={faTurnDown} onClick={handleSwap}>
                  Use as input
                </ToolAction>
              )}
              {output && <CopyButton text={output} />}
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
