"use client";

import { faPaste } from "@fortawesome/free-solid-svg-icons/faPaste";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import type * as React from "react";
import { ToolAction, useFocusField } from "@/components/tool/ToolFields";

/**
 * The standard input-field actions, in a fixed order: anything tool-specific
 * (Upload, Load sample) first, then Clear, then Paste.
 * Render inside a `ToolFieldHeader`. `onClear` must empty only that header's
 * field and whatever result was computed from it; Clear then returns focus to
 * the field.
 */
export function InputActions({
  onPaste,
  onClear,
  children,
}: {
  onPaste?: () => void;
  /** Pass only while there is something to clear. */
  onClear?: () => void;
  children?: React.ReactNode;
}) {
  const focusField = useFocusField();
  return (
    <>
      {children}
      {onClear && (
        <ToolAction
          icon={faXmark}
          onClick={() => {
            onClear();
            focusField();
          }}
        >
          Clear
        </ToolAction>
      )}
      {onPaste && (
        <ToolAction icon={faPaste} onClick={onPaste}>
          Paste
        </ToolAction>
      )}
    </>
  );
}
