import { matchRegex, type RegexResult } from "@/lib/regex";

interface WorkerPayload {
  pattern: string;
  flags: string;
  testString: string;
}

function isWorkerPayload(value: unknown): value is WorkerPayload {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.pattern === "string" &&
    typeof record.flags === "string" &&
    typeof record.testString === "string"
  );
}

self.onmessage = (event: MessageEvent<WorkerPayload>) => {
  // Dedicated workers receive messages only from their creator, so `event.origin`
  // is the empty string for same-origin messages. Reject anything else as
  // defense-in-depth against cross-origin postMessage scenarios.
  if (event.origin !== "" && event.origin !== self.location.origin) {
    return;
  }

  if (!isWorkerPayload(event.data)) {
    self.postMessage({
      matches: [],
      error: "Invalid request payload",
      truncated: false,
    } satisfies RegexResult);
    return;
  }

  const { pattern, flags, testString } = event.data;

  self.postMessage(matchRegex(pattern, flags, testString));
};

// Loaded and listening: the page starts the pattern's time budget now, so
// fetching and starting this script never counts against it.
self.postMessage({ ready: true });
