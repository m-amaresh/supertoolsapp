"use client";

import { faCheck } from "@fortawesome/free-solid-svg-icons/faCheck";
import { faCopy } from "@fortawesome/free-solid-svg-icons/faCopy";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons/faTriangleExclamation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useClipboard } from "@/hooks/useClipboard";

interface CopyButtonProps {
  text: string;
  className?: string;
  disabled?: boolean;
}

export function CopyButton({
  text,
  className = "",
  disabled = false,
}: CopyButtonProps) {
  const { copied, failed, copy, reset } = useClipboard();

  // A new value has not been copied: drop "Copied", "Copy failed" and any
  // write still in progress for the previous one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: text is the trigger
  useEffect(() => {
    reset();
  }, [text, reset]);

  return (
    <>
      <Button
        type="button"
        disabled={disabled}
        onClick={() => copy(text)}
        variant={copied ? "success" : failed ? "destructive" : "secondary"}
        className={className}
        aria-label={
          copied ? "Copied" : failed ? "Copy failed" : "Copy to clipboard"
        }
      >
        <FontAwesomeIcon
          icon={copied ? faCheck : failed ? faTriangleExclamation : faCopy}
          className="h-3 w-3"
          aria-hidden="true"
        />
        {copied ? "Copied" : failed ? "Copy failed" : "Copy"}
      </Button>
      <span role="status" className="sr-only">
        {failed
          ? "Copy failed: the browser blocked the clipboard. Select the text and press Ctrl+C or Cmd+C."
          : ""}
      </span>
    </>
  );
}
