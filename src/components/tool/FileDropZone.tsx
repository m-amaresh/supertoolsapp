"use client";

import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { type ReactNode, type Ref, type RefObject, useState } from "react";
import { cn } from "@/lib/utils";
import { ToolMeta } from "./ToolScaffold";

/**
 * A drop target plus the hidden file input it shares with the field header's
 * "Replace" or "Add more" action.
 *
 * The input is driven entirely through `inputRef` and kept out of the tab
 * order: the header action and the "choose a file" link inside the zone are
 * the real, keyboard-reachable controls. Dropping is a convenience on top.
 */
interface FileDropZoneProps {
  inputRef: RefObject<HTMLInputElement | null>;
  /** The `accept` attribute: MIME types and extensions. */
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  icon: IconDefinition;
  /** "Drop a PDF here, or" — followed by the link. */
  prompt: string;
  /** "choose a file" — the link text. */
  linkText: string;
  /** Under the prompt while empty, typically the size limit. */
  meta?: ReactNode;
  /**
   * The "choose a file" button. Clear removes the control that had focus, so
   * a page focuses this once the prompt is back (`useFocusResult`).
   */
  chooserRef?: Ref<HTMLButtonElement>;
  /**
   * Shown instead of the prompt once something is chosen. Leave undefined to
   * keep the prompt, as a list that keeps accepting files does.
   */
  children?: ReactNode;
  className?: string;
}

export function FileDropZone({
  inputRef,
  accept,
  multiple = false,
  onFiles,
  icon,
  prompt,
  linkText,
  meta,
  chooserRef,
  children,
  className,
}: FileDropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  const open = () => inputRef.current?.click();

  return (
    <>
      <input
        ref={inputRef}
        tabIndex={-1}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(event) => {
          const chosen = Array.from(event.target.files ?? []);
          // Reset so choosing the same file again still fires a change.
          event.target.value = "";
          if (chosen.length > 0) onFiles(chosen);
        }}
      />
      {/** biome-ignore lint/a11y/noStaticElementInteractions: drop zone
       * duplicates the always-available "Choose" button and the
       * keyboard-reachable button inside it. */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          const dropped = Array.from(event.dataTransfer.files ?? []);
          if (dropped.length > 0)
            onFiles(multiple ? dropped : dropped.slice(0, 1));
        }}
        className={cn(
          "flex min-w-0 flex-col items-center justify-center gap-2 rounded-md border border-dashed px-4 py-8 text-center wrap-anywhere transition-colors",
          isDragging ? "border-primary bg-accent" : "border-input bg-muted/20",
          className,
        )}
      >
        <FontAwesomeIcon
          icon={icon}
          className="h-6 w-6 text-muted-foreground"
          aria-hidden="true"
        />
        {children ?? (
          <>
            <span className="text-base text-foreground">
              {prompt}{" "}
              <button
                ref={chooserRef}
                type="button"
                onClick={open}
                className="min-h-8 cursor-pointer font-medium text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {linkText}
              </button>
            </span>
            {meta && <ToolMeta>{meta}</ToolMeta>}
          </>
        )}
      </div>
    </>
  );
}
