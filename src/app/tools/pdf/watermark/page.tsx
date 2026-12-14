"use client";

import { faDroplet } from "@fortawesome/free-solid-svg-icons/faDroplet";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useMemo, useRef, useState } from "react";
import {
  AlertBox,
  EngineErrorAlert,
  EngineWarningsAlert,
} from "@/components/AlertBox";
import {
  SegmentedControl,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import { FileDropZone } from "@/components/tool/FileDropZone";
import {
  ToolAction,
  ToolActions,
  ToolDownload,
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
import { useFocusResult } from "@/hooks/useRunShortcut";
import {
  formatBytes,
  MAX_PDF_BYTES,
  MAX_STAMP_TEXT,
  stampTextProblem,
  type WatermarkColor,
  type WatermarkOptions,
  type WatermarkSize,
  watermarkContent,
} from "@/lib/pdf-stamp";
import { toolName } from "@/lib/tools";

const WORDING = { verb: "watermark", noun: "Watermarking" };

const sizeOptions: { value: WatermarkSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

const colorOptions: { value: WatermarkColor; label: string }[] = [
  { value: "gray", label: "Grey" },
  { value: "red", label: "Red" },
  { value: "blue", label: "Blue" },
  { value: "black", label: "Black" },
];

const opacityOptions = [
  { value: "0.15", label: "15%" },
  { value: "0.3", label: "30%" },
  { value: "0.5", label: "50%" },
  { value: "0.75", label: "75%" },
  { value: "1", label: "100%" },
];

export default function PdfWatermarkTool() {
  const stamp = usePdfStamp(WORDING);
  const { resetOutput } = stamp;
  const [text, setText] = useState("CONFIDENTIAL");
  const [orientation, setOrientation] = useState<"diagonal" | "level">(
    "diagonal",
  );
  const [size, setSize] = useState<WatermarkSize>("medium");
  const [color, setColor] = useState<WatermarkColor>("gray");
  const [opacity, setOpacity] = useState("0.3");
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Clear removes the focused control; focus the chooser that replaces it.
  const [chooserRef, focusChooser] = useFocusResult<HTMLButtonElement>();

  /** Every setting change drops a result made with the old settings. */
  const change =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      resetOutput();
    };

  const textError = useMemo(
    () => (text.trim() === "" ? null : stampTextProblem(text.trim())),
    [text],
  );

  const options: WatermarkOptions | null =
    text.trim() === "" || textError
      ? null
      : {
          text: text.trim(),
          color,
          size,
          opacity: Number(opacity),
          diagonal: orientation === "diagonal",
        };

  const handleRun = () => {
    if (!options) return;
    void stamp.run({
      suffix: "watermarked",
      opacity: options.opacity,
      contents: (sizes) => ({
        ok: true,
        contents: sizes.map((page) => watermarkContent(page, options)),
      }),
      summary: (count) =>
        `Watermarked ${count === 1 ? "the page" : `all ${count} pages`} with “${options.text}”.`,
    });
  };

  let liveMessage = "";
  if (stamp.checking) liveMessage = "Checking the PDF, please wait.";
  else if (stamp.isWorking) liveMessage = "Adding the watermark, please wait.";
  else if (stamp.error)
    liveMessage = `Could not watermark the PDF. ${stamp.error}`;
  else if (stamp.result)
    liveMessage = `${stamp.result.summary} ${stamp.result.name} is ready to download.${stamp.result.warnings.length > 0 ? " qpdf reported problems with the file; see the warnings." : ""}`;
  else if (stamp.ready)
    liveMessage = `PDF loaded. ${stamp.pageCount} ${stamp.pageCount === 1 ? "page" : "pages"}.`;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/pdf/watermark")}
        description="Stamp a text watermark such as CONFIDENTIAL or DRAFT across every page of a PDF. The file is stamped in your browser and never uploaded."
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Angle">
              <SegmentedControl
                value={orientation}
                onChange={change(setOrientation)}
                ariaLabel="Watermark angle"
                options={[
                  { value: "diagonal", label: "Diagonal" },
                  { value: "level", label: "Level" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarGroup label="Size" htmlFor="watermark-size">
            <ToolbarSelect
              id="watermark-size"
              value={size}
              onChange={change((value: string) =>
                setSize(value as WatermarkSize),
              )}
              options={sizeOptions}
            />
          </ToolbarGroup>
          <ToolbarGroup label="Colour" htmlFor="watermark-color">
            <ToolbarSelect
              id="watermark-color"
              value={color}
              onChange={change((value: string) =>
                setColor(value as WatermarkColor),
              )}
              options={colorOptions}
            />
          </ToolbarGroup>
          <ToolbarGroup label="Opacity" htmlFor="watermark-opacity">
            <ToolbarSelect
              id="watermark-opacity"
              value={opacity}
              onChange={change(setOpacity)}
              options={opacityOptions}
            />
          </ToolbarGroup>
        </ToolOptionsBar>

        <ToolLiveRegion message={liveMessage} />

        <ToolStatusStack>
          {/* Not one of the live region's states, so it announces itself. */}
          {textError && (
            <AlertBox variant="error">
              <span>{textError}</span>
            </AlertBox>
          )}
          {stamp.error && (
            <EngineErrorAlert
              message={stamp.error}
              detail={stamp.errorDetail}
            />
          )}
          {stamp.result && (
            <AlertBox variant="success" role="presentation">
              <span>{stamp.result.summary}</span>
            </AlertBox>
          )}
          {stamp.result && (
            <EngineWarningsAlert
              title="qpdf reported problems while stamping"
              warnings={stamp.result.warnings}
            />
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
              <ToolFieldHeader label="PDF to watermark">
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
                    onClick={() => {
                      stamp.selectFile(null);
                      focusChooser();
                    }}
                  >
                    Clear
                  </ToolAction>
                )}
              </ToolFieldHeader>
              <FileDropZone
                chooserRef={chooserRef}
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

            <div>
              <ToolLabel htmlFor="watermark-text">Watermark Text</ToolLabel>
              <Input
                id="watermark-text"
                value={text}
                onChange={(e) => change(setText)(e.target.value)}
                placeholder="CONFIDENTIAL"
                aria-describedby="watermark-text-hint"
                className="h-10"
                spellCheck={false}
              />
              <ToolHint id="watermark-text-hint">
                Up to {MAX_STAMP_TEXT} characters. Long text is drawn smaller so
                it stays on the page.
              </ToolHint>
            </div>

            <ToolActions>
              <Button
                type="submit"
                variant={stamp.result ? "outline" : "default"}
                disabled={!stamp.ready || !options || stamp.isWorking}
              >
                <FontAwesomeIcon
                  icon={faDroplet}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {stamp.isWorking ? "Watermarking..." : "Add watermark"}
              </Button>
            </ToolActions>
          </form>

          {stamp.result && (
            <ToolDownload
              label="Watermarked PDF"
              href={stamp.result.url}
              name={stamp.result.name}
              meta={formatBytes(stamp.result.size)}
              linkRef={stamp.resultRef}
            />
          )}
        </ToolBody>
      </ToolCard>

      <ToolFootnote>
        The watermark is drawn over each page, centred on the visible page as
        you see it, in bold Helvetica, which every PDF reader has: up to{" "}
        {MAX_STAMP_TEXT} Western European (Latin) characters, sized to stay on
        the page. At high opacity or a large size it can hide what is under it,
        so check the result. It is a visible mark, not protection: it can be
        removed with PDF editing software, and the original text underneath
        stays selectable. Password-protected PDFs must be unlocked first. It
        runs locally through a WebAssembly build of qpdf, and no bytes are sent
        anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
