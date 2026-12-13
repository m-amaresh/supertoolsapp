"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[AppError]", error);
  }, [error]);
  return (
    <div>
      <div className="bg-surface max-w-3xl rounded-xl border p-5 sm:p-6">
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
