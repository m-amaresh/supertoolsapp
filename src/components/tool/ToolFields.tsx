"use client";

import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { faDownload } from "@fortawesome/free-solid-svg-icons/faDownload";
import { faEye } from "@fortawesome/free-solid-svg-icons/faEye";
import { faEyeSlash } from "@fortawesome/free-solid-svg-icons/faEyeSlash";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons/faTriangleExclamation";
import { faUpload } from "@fortawesome/free-solid-svg-icons/faUpload";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type * as React from "react";
import { createContext, useContext, useRef } from "react";
import { CopyButton } from "@/components/CopyButton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ToolLabel, ToolMeta } from "./ToolScaffold";

/*
 * Layout rules every tool follows, so controls are always where users expect:
 *
 *   options bar → input (header: label · Upload/Sample/Clear/Paste)
 *               → ToolActions (the run button, for tools that are not live)
 *               → output (header: label · Swap/Download/Copy)
 *
 * Actions that change the input live in the input's header; actions on the
 * result live in the output's header. Nothing floats in a bar of its own.
 */

/** The `id` of the field a header labels, for the actions inside it. */
const FieldIdContext = createContext<string | undefined>(undefined);

/**
 * Moves focus to the header's field. Call after an action that removes the
 * button being pressed, such as Clear, or focus falls back to the page body
 * and the user has to find the field again before pasting.
 */
export function useFocusField() {
  const id = useContext(FieldIdContext);
  return () => {
    if (!id) return;
    // After React commits: the field may be re-enabled by the same update.
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  };
}

/** A short label and a copyable value. On phones the value gets a full line. */
export function ToolValueRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)_auto]">
      <ToolMeta>{label}</ToolMeta>
      <code className="col-span-2 row-start-2 wrap-anywhere font-mono text-sm leading-relaxed text-foreground sm:col-span-1 sm:row-auto">
        {value}
      </code>
      <CopyButton text={value} />
    </div>
  );
}

interface ToolFieldHeaderProps {
  label: React.ReactNode;
  /** `id` of the field the label names. Omit for file drop areas. */
  htmlFor?: string;
  /** Actions shown at the right edge, usually `ToolAction`s or `CopyButton`. */
  children?: React.ReactNode;
  className?: string;
}

export function ToolFieldHeader({
  label,
  htmlFor,
  children,
  className,
}: ToolFieldHeaderProps) {
  return (
    <FieldIdContext.Provider value={htmlFor}>
      <div
        data-slot="field-header"
        className={cn(
          "mb-2 flex min-h-9 flex-wrap items-center justify-between gap-x-2 gap-y-1",
          className,
        )}
      >
        {htmlFor ? (
          <ToolLabel htmlFor={htmlFor} className="mb-0">
            {label}
          </ToolLabel>
        ) : (
          <span className="text-sm font-semibold text-foreground">{label}</span>
        )}
        {children && (
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {children}
          </div>
        )}
      </div>
    </FieldIdContext.Provider>
  );
}

interface ToolActionProps
  extends Omit<React.ComponentProps<typeof Button>, "size" | "variant"> {
  icon: IconDefinition;
}

/** A secondary action in a field header: Clear, Paste, Swap, Load sample. */
export function ToolAction({ icon, children, ...props }: ToolActionProps) {
  return (
    <Button type="button" size="sm" variant="ghost" {...props}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
      {children}
    </Button>
  );
}

interface RevealToggleProps {
  revealed: boolean;
  onToggle: (revealed: boolean) => void;
  /** What it shows, for its name: "private key", "shared secret". */
  what: string;
  ref?: React.Ref<HTMLButtonElement>;
}

/**
 * The Reveal / Hide action for a secret kept off the page until asked for.
 * It reads "Reveal" or "Hide"; its accessible name says what it shows,
 * "Reveal private key", which matters where a page has several.
 */
export function RevealToggle({
  revealed,
  onToggle,
  what,
  ref,
}: RevealToggleProps) {
  return (
    <ToolAction
      ref={ref}
      icon={revealed ? faEyeSlash : faEye}
      onClick={() => onToggle(!revealed)}
      aria-label={`${revealed ? "Hide" : "Reveal"} ${what}`}
    >
      {revealed ? "Hide" : "Reveal"}
    </ToolAction>
  );
}

interface UploadActionProps {
  onChange: (file: File) => void;
  accept?: string;
  disabled?: boolean;
  children?: React.ReactNode;
}

/**
 * A real button that opens a hidden file input. A `<label>` styled as a button
 * looks the same but cannot be reached with the keyboard.
 */
export function UploadAction({
  onChange,
  accept,
  disabled,
  children = "Upload",
}: UploadActionProps) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        tabIndex={-1}
        accept={accept}
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // Reset before starting asynchronous work so the same file can be
          // selected again, even when a previous read was cancelled.
          event.currentTarget.value = "";
          if (file) onChange(file);
        }}
      />
      <ToolAction
        icon={faUpload}
        disabled={disabled}
        onClick={() => ref.current?.click()}
      >
        {children}
      </ToolAction>
    </>
  );
}

interface ToolActionsProps extends React.PropsWithChildren {
  /** Short guidance shown beside the buttons, e.g. what the run will do. */
  hint?: React.ReactNode;
  hintId?: string;
  className?: string;
}

/** The row holding a tool's run button, placed after its inputs. */
export function ToolActions({
  children,
  hint,
  hintId,
  className,
}: ToolActionsProps) {
  return (
    <div
      className={cn("flex flex-wrap items-center gap-x-4 gap-y-2", className)}
    >
      <div className="flex flex-wrap items-center gap-2">{children}</div>
      {hint && (
        <p
          id={hintId}
          className="min-w-0 flex-1 basis-64 text-sm leading-relaxed text-muted-foreground"
        >
          {hint}
        </p>
      )}
    </div>
  );
}

interface ToolEmptyStateProps extends React.PropsWithChildren {
  icon: IconDefinition;
  /**
   * Cover a read-only output field so the layout keeps its height. Leave the
   * field's own `placeholder` off, or both messages show at once.
   */
  overlay?: boolean;
  className?: string;
}

/** What an output area shows before there is a result. */
export function ToolEmptyState({
  icon,
  overlay = false,
  children,
  className,
}: ToolEmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border px-4 py-10 text-center",
        overlay
          ? "pointer-events-none absolute inset-0 bg-surface"
          : "bg-muted/20",
        className,
      )}
    >
      <span className="grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground">
        <FontAwesomeIcon icon={icon} className="size-5" aria-hidden="true" />
      </span>
      <p className="max-w-sm text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

interface ToolOutdatedNoteProps {
  /** What to do about it, e.g. "Generate again to apply them." */
  children: React.ReactNode;
}

/**
 * Marks a result the current inputs or settings no longer produce. Tools that
 * keep the previous result, so it can still be copied, show this under the
 * result's header instead of silently pairing old output with new settings.
 */
export function ToolOutdatedNote({ children }: ToolOutdatedNoteProps) {
  return (
    <p
      role="status"
      className="mb-2 flex items-start gap-1.5 text-sm text-warn-foreground"
    >
      <FontAwesomeIcon
        icon={faTriangleExclamation}
        className="mt-0.5 size-3.5 shrink-0"
        aria-hidden="true"
      />
      <span>{children}</span>
    </p>
  );
}

interface ToolDownloadProps {
  /** What the file is: "Numbered PDF". */
  label: React.ReactNode;
  href: string;
  /** The file's name, shown and used as the download name. */
  name: string;
  /** Size and other facts about the file. */
  meta?: React.ReactNode;
  /** The Download link; a manual tool focuses it after a successful run. */
  linkRef?: React.Ref<HTMLAnchorElement>;
}

/**
 * A file result: its name and size beside one Download link. Long names
 * wrap inside the card rather than pushing it wider than the page.
 */
export function ToolDownload({
  label,
  href,
  name,
  meta,
  linkRef,
}: ToolDownloadProps) {
  return (
    <div>
      <ToolLabel>{label}</ToolLabel>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/25 px-4 py-3">
        <div className="flex min-w-0 flex-1 basis-48 flex-col">
          <span className="font-mono text-sm wrap-anywhere text-foreground">
            {name}
          </span>
          {meta && <ToolMeta>{meta}</ToolMeta>}
        </div>
        <Button asChild>
          <a ref={linkRef} href={href} download={name}>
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
