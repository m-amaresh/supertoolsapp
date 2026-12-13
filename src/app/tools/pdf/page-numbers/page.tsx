"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faListOl } from "@fortawesome/free-solid-svg-icons/faListOl";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useMemo, useRef, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import {
  ToolbarCheckbox,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import { FileDropZone } from "@/components/tool/FileDropZone";
import {
  ToolAction,
  ToolActions,
  ToolFieldHeader,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolHint,
  ToolLabel,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePdfStamp } from "@/hooks/usePdfStamp";
import {
  encodeWinAnsi,
  formatBytes,
  MAX_PDF_BYTES,
  MAX_STAMP_TEXT,
  type NumberPosition,
  type PageNumberOptions,
  pageNumberContent,
  pageNumberTexts,
  unsupportedCharacterMessage,
} from "@/lib/pdf-stamp";
import { toolName } from "@/lib/tools";
import { parseNonNegativeInt } from "@/lib/utils";

const WORDING = { verb: "number", noun: "Numbering" };

const positionOptions: { value: NumberPosition; label: string }[] = [
  { value: "bottom-center", label: "Bottom centre" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "top-center", label: "Top centre" },
  { value: "top-right", label: "Top right" },
  { value: "top-left", label: "Top left" },
];

const formatOptions = [
  { value: "{n}", label: "1" },
  { value: "Page {n}", label: "Page 1" },
  { value: "Page {n} of {total}", label: "Page 1 of 9" },
  { value: "{n} / {total}", label: "1 / 9" },
  { value: "custom", label: "Custom…" },
];

const sizeOptions = [
  { value: "8", label: "8 pt" },
  { value: "10", label: "10 pt" },
  { value: "12", label: "12 pt" },
  { value: "14", label: "14 pt" },
];

export default function PdfPageNumbersTool() {
  const stamp = usePdfStamp(WORDING);
  const { resetOutput } = stamp;
  const [position, setPosition] = useState<NumberPosition>("bottom-center");
  const [format, setFormat] = useState("Page {n} of {total}");
  const [custom, setCustom] = useState("Page {n} of {total}");
  const [startAt, setStartAt] = useState("1");
  const [skipFirst, setSkipFirst] = useState(false);
  const [fontSize, setFontSize] = useState("10");
  const fileInputRef = useRef<HTMLInputElement>(null);

  /** Every setting change drops a result made with the old settings. */
  const change =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      resetOutput();
    };

  const template = format === "custom" ? custom : format;
  const start = parseNonNegativeInt(startAt);

  const settingsError = useMemo(() => {
    if (start === null || start < 1 || start > 99999) {
      return "Start at must be a whole number from 1 to 99999.";
    }
    if (template.trim() === "") return "Enter the text to stamp.";
    if (template.length > MAX_STAMP_TEXT) {
      return `Keep the text under ${MAX_STAMP_TEXT} characters.`;
    }
    const encoded = encodeWinAnsi(template);
    return encoded.ok ? null : unsupportedCharacterMessage(encoded.character);
  }, [start, template]);

  const options: PageNumberOptions | null =
    settingsError || start === null
      ? null
      : {
          template,
          position,
          startAt: start,
          skipFirst,
          fontSize: Number(fontSize),
        };

  const example =
    options && stamp.pageCount > 0
      ? pageNumberTexts(stamp.pageCount, options).find((text) => text !== null)
      : null;

  const handleRun = () => {
    if (!options) return;
    void stamp.run({
      suffix: "numbered",
      contents: (sizes) =>
        pageNumberTexts(sizes.length, options).map((text, index) =>
          text === null
            ? ""
            : pageNumberContent(
                text,
                sizes[index],
                options.position,
                options.fontSize,
              ),
        ),
      summary: (count) => {
        const numbered = options.skipFirst ? count - 1 : count;
        return `Numbered ${numbered} ${numbered === 1 ? "page" : "pages"}${options.skipFirst ? ", leaving the first page blank" : ""}.`;
      },
    });
  };

  let liveMessage = "";
  if (stamp.checking) liveMessage = "Checking the PDF, please wait.";
  else if (stamp.isWorking) liveMessage = "Adding page numbers, please wait.";
  else if (stamp.error)
    liveMessage = `Could not number the PDF. ${stamp.error}`;
  else if (stamp.result)
    liveMessage = `${stamp.result.summary} ${stamp.result.name} is ready to download.`;
  else if (stamp.ready)
    liveMessage = `PDF loaded. ${stamp.pageCount} ${stamp.pageCount === 1 ? "page" : "pages"}.`;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/page-numbers")}
        description="Number the pages of a PDF, or add a running header or footer, in the position and format you choose. The file is stamped in your browser and never uploaded."
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <>
              <ToolbarGroup label="Position" htmlFor="page-numbers-position">
                <ToolbarSelect
                  id="page-numbers-position"
                  value={position}
                  onChange={change((value: string) =>
                    setPosition(value as NumberPosition),
                  )}
                  options={positionOptions}
                />
              </ToolbarGroup>
              <ToolbarGroup label="Format" htmlFor="page-numbers-format">
                <ToolbarSelect
                  id="page-numbers-format"
                  value={format}
                  onChange={change(setFormat)}
                  options={formatOptions}
                />
              </ToolbarGroup>
            </>
          }
        >
          <ToolbarGroup label="Start at" htmlFor="page-numbers-start">
            <Input
              id="page-numbers-start"
              type="text"
              inputMode="numeric"
              value={startAt}
              onChange={(e) => change(setStartAt)(e.target.value)}
              className="h-9 w-20 font-mono"
              spellCheck={false}
            />
          </ToolbarGroup>
          <ToolbarGroup label="Size" htmlFor="page-numbers-size">
            <ToolbarSelect
              id="page-numbers-size"
              value={fontSize}
              onChange={change(setFontSize)}
              options={sizeOptions}
            />
          </ToolbarGroup>
          <ToolbarCheckbox
            checked={skipFirst}
            onChange={change(setSkipFirst)}
            label="Skip first page"
          />
        </ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {settingsError && (
            <AlertBox variant="error" role="presentation">
              <span>{settingsError}</span>
            </AlertBox>
          )}
          {stamp.error && (
            <AlertBox variant="error" role="presentation">
              <span>{stamp.error}</span>
              {stamp.errorDetail && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-sm">
                    Engine output
                  </summary>
                  <pre className="mt-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap">
                    {stamp.errorDetail}
                  </pre>
                </details>
              )}
            </AlertBox>
          )}
          {stamp.result && (
            <AlertBox variant="success" role="presentation">
              <span>{stamp.result.summary}</span>
            </AlertBox>
          )}
          {stamp.result && stamp.result.warnings.length > 0 && (
            <AlertBox variant="warn" role="presentation">
              <span className="font-medium">
                qpdf reported problems while stamping
              </span>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-muted-foreground">
                {stamp.result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              handleRun();
            }}
            className="space-y-4"
          >
            <div>
              <ToolFieldHeader label="PDF to number">
                {stamp.file && (
                  <ToolAction
                    icon={faUpload}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Replace
                  </ToolAction>
                )}
                {(stamp.file || stamp.error) && (
                  <ToolAction
                    icon={faXmark}
                    onClick={() => stamp.selectFile(null)}
                  >
                    Clear
                  </ToolAction>
                )}
              </ToolFieldHeader>
              <FileDropZone
                inputRef={fileInputRef}
                accept="application/pdf,.pdf"
                onFiles={([first]) => stamp.selectFile(first ?? null)}
                icon={faFilePdf}
                prompt="Drop a PDF here, or"
                linkText="choose a file"
                meta={`Up to ${formatBytes(MAX_PDF_BYTES)}`}
              >
                {stamp.file && (
                  <>
                    <span className="font-mono text-sm text-foreground">
                      {stamp.file.name}
                    </span>
                    <ToolMeta>
                      {formatBytes(stamp.file.size)}
                      {stamp.ready &&
                        ` · ${stamp.pageCount} ${stamp.pageCount === 1 ? "page" : "pages"}`}
                    </ToolMeta>
                  </>
                )}
              </FileDropZone>
            </div>

            {format === "custom" && (
              <div>
                <ToolLabel htmlFor="page-numbers-template">
                  Text to Stamp
                </ToolLabel>
                <Input
                  id="page-numbers-template"
                  value={custom}
                  onChange={(e) => change(setCustom)(e.target.value)}
                  maxLength={MAX_STAMP_TEXT}
                  placeholder="Confidential · Page {n} of {total}"
                  aria-describedby="page-numbers-template-hint"
                  className="h-10"
                  spellCheck={false}
                />
                <ToolHint id="page-numbers-template-hint">
                  {"{n}"} is the page number and {"{total}"} the last number.
                  Leave them out for a plain header or footer.
                </ToolHint>
              </div>
            )}

            <ToolActions
              hint={example ? `First page reads “${example}”` : undefined}
            >
              <Button
                type="submit"
                variant={stamp.result ? "outline" : "default"}
                disabled={!stamp.ready || !options || stamp.isWorking}
              >
                <FontAwesomeIcon
                  icon={faListOl}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {stamp.isWorking ? "Numbering..." : "Add page numbers"}
              </Button>
            </ToolActions>
          </form>

          {stamp.result && (
            <div>
              <ToolLabel>Numbered PDF</ToolLabel>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/25 px-4 py-3">
                <div className="flex flex-col">
                  <span className="font-mono text-sm text-foreground">
                    {stamp.result.name}
                  </span>
                  <ToolMeta>{formatBytes(stamp.result.size)}</ToolMeta>
                </div>
                <Button asChild>
                  <a href={stamp.result.url} download={stamp.result.name}>
                    <FontAwesomeIcon
                      icon={faDownload}
                      className="h-3 w-3"
                      aria-hidden="true"
                    />
                    Download
                  </a>
                </Button>
              </div>
            </div>
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        Numbers are placed about 10 mm from the edge of each page as you see it,
        rotated pages included, in Helvetica, which every PDF reader has.
        Western European (Latin) characters only. The stamp is drawn over the
        page, so check it does not cover existing text near the edge. The
        original content is not changed. Password-protected PDFs must be
        unlocked first. It runs locally through a WebAssembly build of qpdf, and
        no bytes are sent anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
