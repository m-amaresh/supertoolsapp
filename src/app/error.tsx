"use client";

import { Button } from "@/components/ui/button";

export default function AppError({
  reset,
}: {
  error: unknown;
  reset: () => void;
}) {
  return (
    // The screen's height less the header and the shell's own padding.
    <div className="flex min-h-[calc(100svh-8rem)] items-center justify-center">
      <div className="bg-surface w-full max-w-xl rounded-xl border p-6 text-center sm:p-10">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Something went wrong
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page hit an unexpected error. You can retry safely.
        </p>
        <Button size="sm" onClick={reset} className="mt-4">
          Try again
        </Button>
      </div>
    </div>
  );
}
