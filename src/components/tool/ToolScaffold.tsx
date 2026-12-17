"use client";

import { faChevronDown } from "@fortawesome/free-solid-svg-icons/faChevronDown";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type * as React from "react";
import { useId, useState } from "react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface ClassNameProps {
  className?: string;
}

interface ToolPageProps extends React.PropsWithChildren, ClassNameProps {}

export function ToolPage({ children, className }: ToolPageProps) {
  return <div className={className}>{children}</div>;
}

interface ToolHeaderProps extends ClassNameProps {
  title: string;
  description: string;
}

export function ToolHeader({ title, description, className }: ToolHeaderProps) {
  return (
    <header className={cn("mb-6", className)}>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl text-foreground">
        {title}
      </h1>
      <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
        {description}
      </p>
    </header>
  );
}

interface ToolCardProps extends React.PropsWithChildren, ClassNameProps {}

export function ToolCard({ children, className }: ToolCardProps) {
  return (
    <div
      data-slot="card"
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}

interface ToolOptionsBarProps extends React.PropsWithChildren, ClassNameProps {
  /**
   * The setting that defines what the tool does, such as Encode/Decode. It
   * stays visible on small screens; `children` fold away behind "Options".
   */
  primary?: React.ReactNode;
}

/**
 * Collapses secondary settings below `sm` to leave room for inputs. On wider
 * screens everything stays visible, regardless of the mobile toggle state.
 */
export function ToolOptionsBar({
  primary,
  children,
  className,
}: ToolOptionsBarProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div
      data-slot="tool-options-bar"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-muted/30 px-4 py-3 sm:gap-x-6",
        className,
      )}
    >
      {primary}
      {children && (
        <>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={panelId}
            className={cn(
              "-mx-2 inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-foreground hover:bg-muted sm:hidden",
              primary && "ml-auto",
            )}
          >
            Options
            <FontAwesomeIcon
              icon={faChevronDown}
              aria-hidden="true"
              className={cn(
                "size-3 transition-transform duration-150",
                open && "rotate-180",
              )}
            />
          </button>
          <div
            id={panelId}
            className={cn(
              "w-full flex-wrap items-center gap-x-6 gap-y-2 sm:flex sm:w-auto",
              open ? "flex" : "hidden",
            )}
          >
            {children}
          </div>
        </>
      )}
    </div>
  );
}

interface ToolStatusStackProps
  extends React.PropsWithChildren,
    ClassNameProps {}

export function ToolStatusStack({ children, className }: ToolStatusStackProps) {
  return (
    <div
      data-slot="tool-status-stack"
      className={cn("mx-4 mt-4 space-y-2 empty:hidden", className)}
    >
      {children}
    </div>
  );
}

interface ToolBodyProps extends React.PropsWithChildren, ClassNameProps {}

export function ToolBody({ children, className }: ToolBodyProps) {
  return (
    <div
      className={cn(
        // The status stack hides itself when empty, so the body keeps its
        // own top padding: an alert never touches the first field or button.
        "space-y-4 p-4 [&.grid]:space-y-0",
        className,
      )}
    >
      {children}
    </div>
  );
}

interface ToolHintProps extends React.PropsWithChildren, ClassNameProps {
  /**
   * Must match the field's `aria-describedby`, so the hint is read out when the
   * field takes focus rather than being a stray sentence beside it.
   */
  id: string;
}

/**
 * Helper text for a field. Belongs *below* the input it describes: rendered
 * above, it reads as a comment on the page rather than guidance for the field,
 * and it is passed before the user reaches the control it explains.
 */
export function ToolHint({ id, children, className }: ToolHintProps) {
  return (
    <p
      id={id}
      className={cn(
        "mt-2 text-sm leading-relaxed text-muted-foreground",
        className,
      )}
    >
      {children}
    </p>
  );
}

interface ToolLiveRegionProps {
  /**
   * One sentence describing the outcome, e.g. "5 UUIDs generated." Pass the
   * empty string when there is nothing to announce.
   */
  message: string;
}

/**
 * Announces a tool's result to assistive technology.
 *
 * Errors already speak for themselves — `AlertBox` defaults to `role="alert"` —
 * but success was silent, so a screen-reader user was told when they failed and
 * heard nothing when they succeeded (WCAG 4.1.3).
 *
 * Always mounted, never conditionally rendered: a live region inserted at the
 * same moment its content changes is unreliably announced across screen
 * readers. Live tools should debounce the message they pass in, or typing
 * produces a stream of interruptions.
 */
export function ToolLiveRegion({ message }: ToolLiveRegionProps) {
  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </div>
  );
}

interface ToolFootnoteProps extends React.PropsWithChildren, ClassNameProps {}

export function ToolFootnote({ children, className }: ToolFootnoteProps) {
  return (
    <p
      className={cn(
        "mt-4 text-sm leading-relaxed text-muted-foreground",
        className,
      )}
    >
      {children}
    </p>
  );
}

interface ToolLabelProps extends React.PropsWithChildren, ClassNameProps {
  htmlFor?: string;
}

export function ToolLabel({ children, className, htmlFor }: ToolLabelProps) {
  return (
    <Label
      htmlFor={htmlFor}
      className={cn("mb-2 text-sm font-semibold text-foreground", className)}
    >
      {children}
    </Label>
  );
}

interface ToolMetaProps extends React.PropsWithChildren, ClassNameProps {}

export function ToolMeta({ children, className }: ToolMetaProps) {
  return (
    <span
      className={cn("text-sm font-medium text-muted-foreground", className)}
    >
      {children}
    </span>
  );
}

interface ToolCodeBlockProps extends React.PropsWithChildren, ClassNameProps {}

export function ToolCodeBlock({ children, className }: ToolCodeBlockProps) {
  return (
    <pre
      className={cn(
        "overflow-x-auto rounded-md border border-border bg-muted/25 p-3 font-mono text-sm leading-relaxed text-foreground",
        className,
      )}
    >
      {children}
    </pre>
  );
}

interface ToolSplitBodyProps extends React.PropsWithChildren, ClassNameProps {}

/**
 * Input and output side by side from `md`, stacked below. The two panes share
 * their rows (CSS subgrid), so a field header that wraps on one side moves
 * both editors down together and they stay level.
 */
export function ToolSplitBody({ children, className }: ToolSplitBodyProps) {
  return (
    <ToolBody
      className={cn(
        "grid divide-y divide-border p-0 md:grid-cols-2 md:grid-rows-[auto_1fr] md:divide-x md:divide-y-0",
        className,
      )}
    >
      {children}
    </ToolBody>
  );
}

interface ToolPaneProps extends React.PropsWithChildren, ClassNameProps {}

/** One side of a `ToolSplitBody`: exactly a `ToolFieldHeader` and its field. */
export function ToolPane({ children, className }: ToolPaneProps) {
  return (
    <section
      className={cn(
        // Headers sit on the editor, not centred in a row the other side made tall.
        "p-4 md:row-span-2 md:grid md:grid-rows-subgrid md:[&>[data-slot=field-header]]:self-end",
        className,
      )}
    >
      {children}
    </section>
  );
}
