"use client";

import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { faCircleCheck } from "@fortawesome/free-solid-svg-icons/faCircleCheck";
import { faCircleExclamation } from "@fortawesome/free-solid-svg-icons/faCircleExclamation";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons/faTriangleExclamation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type AlertVariant = "error" | "warn" | "success";

interface AlertBoxProps {
  variant: AlertVariant;
  children: React.ReactNode;
  className?: string;
  /**
   * Overrides the underlying `role="alert"`. Pass `"presentation"` when the
   * surrounding page already announces the same state through its own live
   * region, so assistive tech does not read the message twice.
   */
  role?: React.AriaRole;
}

const VARIANT_ICONS: Record<AlertVariant, IconDefinition> = {
  error: faCircleExclamation,
  warn: faTriangleExclamation,
  success: faCircleCheck,
};

export function AlertBox({
  variant,
  children,
  className = "",
  role,
}: AlertBoxProps) {
  const icon = VARIANT_ICONS[variant];
  return (
    <Alert
      variant={variant}
      // Spread last inside Alert, so an undefined value would strip the
      // default instead of falling back to it.
      role={role ?? "alert"}
      className={cn("flex items-start gap-2", className)}
    >
      <FontAwesomeIcon
        icon={icon}
        className="mt-0.5 h-3.5 w-3.5 shrink-0"
        aria-hidden={true}
      />
      {/* min-w-0 lets a long unbroken value (a file name, a pasted
          string echoed back) wrap instead of widening the alert. */}
      <AlertDescription className="min-w-0 flex-1">{children}</AlertDescription>
    </Alert>
  );
}

/**
 * A failed engine run: the message, with the engine's own output folded
 * underneath. The page's live region announces the message.
 */
export function EngineErrorAlert({
  message,
  detail,
}: {
  message: string;
  detail?: string;
}) {
  return (
    <AlertBox variant="error" role="presentation">
      <span>{message}</span>
      {detail && (
        <details className="mt-1">
          <summary className="cursor-pointer text-sm">Engine output</summary>
          <pre className="mt-1 overflow-x-auto font-mono text-xs whitespace-pre-wrap">
            {detail}
          </pre>
        </details>
      )}
    </AlertBox>
  );
}

/** Warnings from a run that still succeeded, listed once each. */
export function EngineWarningsAlert({
  title,
  warnings,
}: {
  /** "qpdf reported problems while stamping" */
  title: string;
  warnings: string[];
}) {
  if (warnings.length === 0) return null;
  return (
    <AlertBox variant="warn" role="presentation">
      <span className="font-medium">{title}</span>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-muted-foreground">
        {warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </AlertBox>
  );
}
