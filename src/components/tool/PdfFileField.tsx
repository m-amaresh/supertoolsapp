"use client";

import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import type { ReactNode, Ref, RefObject } from "react";
import { FileDropZone } from "@/components/tool/FileDropZone";
import { ToolAction, ToolFieldHeader } from "@/components/tool/ToolFields";
import { ToolMeta } from "@/components/tool/ToolScaffold";
import { formatBytes, MAX_PDF_BYTES } from "@/lib/qpdf";

interface PdfFileFieldProps {
  /** "PDF to rotate": what the file is for. */
  label: string;
  file: File | null;
  /**
   * Whether Clear has something to withdraw besides the file, such as a
   * result or an error. Clear shows whenever there is a file.
   */
  canClear: boolean;
  /** A chosen or dropped file, through the page's own selection. */
  onFile: (file: File) => unknown;
  /** What Clear empties. Focus then returns to the chooser. */
  onClear: () => void;
  /** Moves focus to the chooser button, as `useFocusResult` returns it. */
  focusChooser: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  chooserRef: Ref<HTMLButtonElement>;
  /** Under the prompt. Defaults to the size limit. */
  meta?: ReactNode;
  /** Shown after the file's size, such as " · 12 pages". */
  details?: ReactNode;
}

/**
 * The field every single-PDF tool starts with: its header (Replace once a
 * file is chosen, Clear while there is anything to clear), the drop zone,
 * and the chosen file's name and size.
 */
export function PdfFileField({
  label,
  file,
  canClear,
  onFile,
  onClear,
  focusChooser,
  inputRef,
  chooserRef,
  meta = `Up to ${formatBytes(MAX_PDF_BYTES)}`,
  details,
}: PdfFileFieldProps) {
  return (
    <>
      <ToolFieldHeader label={label}>
        {file && (
          <ToolAction icon={faUpload} onClick={() => inputRef.current?.click()}>
            Replace
          </ToolAction>
        )}
        {(file || canClear) && (
          <ToolAction
            icon={faXmark}
            onClick={() => {
              onClear();
              focusChooser();
            }}
          >
            Clear
          </ToolAction>
        )}
      </ToolFieldHeader>
      <FileDropZone
        chooserRef={chooserRef}
        inputRef={inputRef}
        accept="application/pdf,.pdf"
        onFiles={([first]) => {
          if (first) onFile(first);
        }}
        icon={faFilePdf}
        prompt="Drop a PDF here, or"
        linkText="choose a file"
        meta={meta}
      >
        {file && (
          <>
            <span className="max-w-full font-mono text-sm text-foreground">
              {file.name}
            </span>
            <ToolMeta>
              {formatBytes(file.size)}
              {details}
            </ToolMeta>
          </>
        )}
      </FileDropZone>
    </>
  );
}
