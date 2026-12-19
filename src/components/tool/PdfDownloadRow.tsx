"use client";

import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { Ref } from "react";
import { ToolLabel, ToolMeta } from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import type { PdfResultFile } from "@/hooks/usePdfResult";
import { formatBytes } from "@/lib/qpdf";

/**
 * A PDF tool's finished file: its name and size beside the Download link,
 * which takes focus when a run succeeds.
 */
export function PdfDownloadRow({
  label,
  result,
  resultRef,
}: {
  /** "Rotated PDF": what the file is. */
  label: string;
  result: PdfResultFile;
  resultRef: Ref<HTMLAnchorElement>;
}) {
  return (
    <div>
      <ToolLabel>{label}</ToolLabel>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/25 px-4 py-3">
        <div className="flex flex-col">
          <span className="font-mono text-sm text-foreground">
            {result.name}
          </span>
          <ToolMeta>{formatBytes(result.size)}</ToolMeta>
        </div>
        <Button asChild>
          <a ref={resultRef} href={result.url} download={result.name}>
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
  );
}
