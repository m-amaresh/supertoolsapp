"use client";

import { faCheck } from "@fortawesome/free-solid-svg-icons/faCheck";
import { faPalette } from "@fortawesome/free-solid-svg-icons/faPalette";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import { ToolbarGroup, ToolbarSelect } from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
import { ToolEmptyState, ToolFieldHeader } from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolHint,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Input } from "@/components/ui/input";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import { useClipboard } from "@/hooks/useClipboard";
import { useToolState } from "@/hooks/useToolState";
import {
  contrastRatio,
  formatContrastRatio,
  generatePalette,
  parseColor,
  type RGB,
  type WcagResult,
  wcagResult,
} from "@/lib/color";
import { toolName } from "@/lib/tools";

const paletteCountOptions = [
  { value: "4", label: "4" },
  { value: "6", label: "6" },
  { value: "8", label: "8" },
  { value: "12", label: "12" },
];

const WCAG_CHECKS: { key: keyof WcagResult; label: string }[] = [
  { key: "aa", label: "AA" },
  { key: "aaLarge", label: "AA Large" },
  { key: "aaa", label: "AAA" },
  { key: "aaaLarge", label: "AAA Large" },
  { key: "nonText", label: "UI 3:1" },
];

const WHITE: RGB = { r: 255, g: 255, b: 255 };
const BLACK: RGB = { r: 0, g: 0, b: 0 };

interface ContrastRowProps {
  foreground: string;
  background: string;
  label: string;
  ratio: number;
}

function ContrastRow({
  foreground,
  background,
  label,
  ratio,
}: ContrastRowProps) {
  const result = wcagResult(ratio);
  return (
    <div
      data-slot="contrast-row"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
    >
      {/* A sample of the pair itself: low contrast here is the point. */}
      <div
        aria-hidden="true"
        className="flex h-10 w-14 shrink-0 items-center justify-center rounded-md border border-border text-base font-semibold"
        style={{ backgroundColor: background, color: foreground }}
      >
        Aa
      </div>
      <div className="min-w-0 flex-1">
        <code className="block font-mono text-sm text-foreground">
          {formatContrastRatio(ratio)}
        </code>
        <ToolMeta>on {label}</ToolMeta>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {WCAG_CHECKS.map(({ key, label: checkLabel }) => {
          const pass = result[key];
          return (
            <li
              key={key}
              className={
                pass
                  ? "inline-flex items-center gap-1 rounded-md bg-success-muted px-1.5 py-0.5 text-xs font-medium text-success-foreground"
                  : "inline-flex items-center gap-1 rounded-md bg-error-muted px-1.5 py-0.5 text-xs font-medium text-error-foreground"
              }
            >
              <FontAwesomeIcon
                icon={pass ? faCheck : faXmark}
                className="h-3 w-3"
                aria-hidden="true"
              />
              {checkLabel}
              <span className="sr-only">{pass ? " passes" : " fails"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function ColorConverter() {
  const { readText, pasteError } = useClipboard();
  const [{ input }, { setInput, handleClear }] = useToolState();

  const [paletteCount, setPaletteCount] = useState("6");
  const [background, setBackground] = useState("");

  const result = useMemo(() => parseColor(input), [input]);
  const backgroundResult = useMemo(() => parseColor(background), [background]);
  const hasResult = !result.error && result.hex.length > 0;
  const hasBackground =
    !backgroundResult.error && backgroundResult.hex.length > 0;
  const backgroundRatio =
    hasResult && hasBackground
      ? contrastRatio(result.rgb, backgroundResult.rgb)
      : null;

  const announcement = useAnnouncement(
    hasResult
      ? `Colour parsed. Hex ${result.hex}.${
          backgroundRatio === null
            ? ""
            : ` Contrast ${formatContrastRatio(backgroundRatio)} on ${backgroundResult.hex}.`
        }`
      : "",
    500,
    `${result.hex}|${hasBackground ? backgroundResult.hex : ""}`,
  );

  const palette = useMemo(() => {
    if (!hasResult) return [];
    return generatePalette(result.hex, Number.parseInt(paletteCount, 10));
  }, [hasResult, paletteCount, result.hex]);

  const handlePickerChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setInput(e.target.value);
    },
    [setInput],
  );

  const handlePaste = useCallback(async () => {
    const text = await readText();
    if (text !== null) setInput(text);
  }, [readText, setInput]);

  const handlePasteBackground = useCallback(async () => {
    const text = await readText();
    if (text !== null) setBackground(text);
  }, [readText]);

  const clearBackground = useCallback(() => {
    setBackground("");
  }, []);

  const rgbString = `rgb(${result.rgb.r}, ${result.rgb.g}, ${result.rgb.b})`;
  const hslString = `hsl(${result.hsl.h}, ${result.hsl.s}%, ${result.hsl.l}%)`;
  const oklchString = `oklch(${(result.oklch.l * 100).toFixed(2)}% ${result.oklch.c.toFixed(3)} ${result.oklch.h.toFixed(2)})`;

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/data/color")}
        description="Convert between HEX, RGB, HSL, and OKLCH, check WCAG contrast, and generate palettes"
      />

      <ToolCard>
        <ToolOptionsBar>
          <ToolbarGroup label="Palette Size" htmlFor="color-palette-size">
            <ToolbarSelect
              id="color-palette-size"
              value={paletteCount}
              onChange={setPaletteCount}
              options={paletteCountOptions}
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
          {result.error && input && (
            <AlertBox variant="error">
              <span>{result.error}</span>
            </AlertBox>
          )}
          {backgroundResult.error && background && (
            <AlertBox variant="error">
              <span>Background: {backgroundResult.error}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader label="Color Input" htmlFor="color-input">
              <InputActions
                onPaste={handlePaste}
                onClear={input ? handleClear : undefined}
              />
            </ToolFieldHeader>
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/25 p-3">
              <label className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Picker
                </span>
                <input
                  type="color"
                  value={hasResult ? result.hex : "#000000"}
                  onChange={handlePickerChange}
                  aria-label="Color picker"
                  className="h-12 w-20 cursor-pointer rounded-md border border-border bg-transparent p-0.5 shadow-sm"
                />
              </label>
              <Input
                id="color-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="#ff6600"
                aria-label="Color value"
                className="h-10 flex-1 font-mono"
                spellCheck={false}
                aria-describedby="color-format-hint"
              />
            </div>
            {/* Below the row, not inside it: as a flex sibling the hint
                competed with the picker and text field for one non-wrapping
                line, squeezing the input to 26px at 375px. */}
            <ToolHint id="color-format-hint">
              Accepts hex, rgb(), hsl() and oklch() — for example #ff6600,
              rgb(255,102,0), hsl(24,100%,50%), or oklch(65% 0.2 30).
            </ToolHint>
          </section>
          <section>
            <ToolFieldHeader
              label="Background to Check Contrast"
              htmlFor="color-background"
            >
              <InputActions
                onPaste={handlePasteBackground}
                onClear={background ? clearBackground : undefined}
              />
            </ToolFieldHeader>
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/25 p-3">
              <label className="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Picker
                </span>
                <input
                  type="color"
                  value={hasBackground ? backgroundResult.hex : "#ffffff"}
                  onChange={(e) => setBackground(e.target.value)}
                  aria-label="Background colour picker"
                  className="h-12 w-20 cursor-pointer rounded-md border border-border bg-transparent p-0.5 shadow-sm"
                />
              </label>
              <Input
                id="color-background"
                type="text"
                value={background}
                onChange={(e) => setBackground(e.target.value)}
                placeholder="Optional, e.g. #1a1a2e"
                aria-label="Background colour value"
                className="h-10 flex-1 font-mono"
                spellCheck={false}
                aria-describedby="color-background-hint"
              />
            </div>
            <ToolHint id="color-background-hint">
              Optional. The colour above is checked as text on this background,
              as well as on white and black.
            </ToolHint>
          </section>
        </ToolBody>

        {hasResult ? (
          <div className="border-t border-border">
            <div className="px-4 pt-4">
              <div
                className="h-20 rounded-lg border border-border"
                style={{ backgroundColor: result.hex }}
              />
            </div>

            <ToolFieldHeader label="All Formats" className="mb-0 px-4 py-3">
              <CopyButton
                text={`HEX: ${result.hex}\nRGB: ${rgbString}\nHSL: ${hslString}\nOKLCH: ${oklchString}`}
              />
            </ToolFieldHeader>
            <div className="divide-y divide-border">
              <div className="flex items-center gap-4 px-4 py-3">
                <ToolMeta className="w-24 shrink-0">HEX</ToolMeta>
                <code className="flex-1 font-mono text-sm text-foreground">
                  {result.hex}
                </code>
                <CopyButton text={result.hex} />
              </div>

              <div className="flex items-center gap-4 px-4 py-3">
                <ToolMeta className="w-24 shrink-0">RGB</ToolMeta>
                <code className="flex-1 font-mono text-sm text-foreground">
                  {rgbString}
                </code>
                <CopyButton text={rgbString} />
              </div>

              <div className="flex items-center gap-4 px-4 py-3">
                <ToolMeta className="w-24 shrink-0">HSL</ToolMeta>
                <code className="flex-1 font-mono text-sm text-foreground">
                  {hslString}
                </code>
                <CopyButton text={hslString} />
              </div>

              <div className="flex items-center gap-4 px-4 py-3">
                <ToolMeta className="w-24 shrink-0">OKLCH</ToolMeta>
                <code className="flex-1 font-mono text-sm text-foreground">
                  {oklchString}
                </code>
                <CopyButton text={oklchString} />
              </div>
            </div>

            <div className="border-t border-border">
              <ToolFieldHeader
                label="Contrast (WCAG 2.2)"
                className="mb-0 px-4 pt-3"
              />
              <div className="divide-y divide-border">
                {backgroundRatio !== null && (
                  <ContrastRow
                    foreground={result.hex}
                    background={backgroundResult.hex}
                    label={`your background (${backgroundResult.hex})`}
                    ratio={backgroundRatio}
                  />
                )}
                <ContrastRow
                  foreground={result.hex}
                  background="#ffffff"
                  label="white (#ffffff)"
                  ratio={contrastRatio(result.rgb, WHITE)}
                />
                <ContrastRow
                  foreground={result.hex}
                  background="#000000"
                  label="black (#000000)"
                  ratio={contrastRatio(result.rgb, BLACK)}
                />
              </div>
              <ToolHint id="color-contrast-hint" className="px-4 pb-3">
                AA needs 4.5:1 for body text and 3:1 for large text (24px, or
                18.66px bold); AAA needs 7:1 and 4.5:1. UI 3:1 covers icons,
                borders and focus indicators.
              </ToolHint>
            </div>

            {palette.length > 0 && (
              <div className="border-t px-4 pb-4 pt-4 border-border">
                <ToolFieldHeader label="Palette (evenly spaced hues)">
                  <CopyButton text={palette.join(", ")} />
                </ToolFieldHeader>
                {/* Wraps and gives each swatch a floor: six fixed swatches
                    overflowed the card at 375px. */}
                <div className="flex flex-wrap gap-1.5">
                  {palette.map((color) => (
                    <div key={color} className="group relative min-w-14 flex-1">
                      <div
                        className="h-10 cursor-pointer rounded-md border border-border"
                        style={{ backgroundColor: color }}
                        title={color}
                      />
                      <span className="mt-1 block truncate text-center font-mono text-xs text-muted-foreground">
                        {color}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          !result.error && (
            <ToolEmptyState icon={faPalette} className="mx-4 mb-4">
              Colour formats appear here as you type
            </ToolEmptyState>
          )
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Accepts HEX (#rgb, #rrggbb), RGB (rgb(r, g, b)), HSL (hsl(h, s%, l%)),
        OKLCH (oklch(L% C H)), or bare values (r, g, b). Transparency in rgba()
        and hsla() is ignored, so contrast is for the opaque colour. Ratios are
        truncated, not rounded: 4.499:1 shows as 4.49:1 and fails AA. All
        processing happens locally in your browser.
      </ToolFootnote>
    </ToolPage>
  );
}
