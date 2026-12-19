"use client";

import { useCallback, useEffect, useRef } from "react";

export interface WorkerHandlers<Res> {
  /**
   * Each message from the current worker. Return "continue" for a progress
   * message; anything else is the answer, after which the worker is ended.
   */
  onMessage: (data: Res) => "continue" | undefined;
  /**
   * The worker could not be created (a blocked or unsupported worker throws
   * from its constructor), failed to load, or could not be sent its request.
   */
  onFailure: () => void;
  /**
   * An answer from a worker that was replaced or cancelled, which is
   * otherwise dropped: for example, to zero the secret bytes it carries.
   */
  onStale?: (data: Res) => void;
}

/**
 * One Web Worker per request, as the guide asks for heavy or untrusted work:
 * `start` ends any earlier worker, creates a fresh one, sends it the request
 * and routes its answer; `cancel` ends it. A worker that was replaced or
 * cancelled never reaches `onMessage`, and the worker is ended on unmount.
 *
 * Pass the worker as a factory, `() => new Worker(new URL("./x.worker.ts",
 * import.meta.url))`, so the bundler still sees the worker's URL.
 */
export function useWorkerRun() {
  const workerRef = useRef<Worker | null>(null);

  const cancel = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const start = useCallback(
    <Req, Res>(
      create: () => Worker,
      request: Req,
      transfer: Transferable[],
      handlers: WorkerHandlers<Res>,
    ): boolean => {
      cancel();
      let worker: Worker;
      try {
        worker = create();
      } catch {
        handlers.onFailure();
        return false;
      }
      workerRef.current = worker;
      const end = () => {
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      };
      worker.onmessage = (event: MessageEvent<Res>) => {
        if (workerRef.current !== worker) {
          worker.terminate();
          handlers.onStale?.(event.data);
          return;
        }
        if (handlers.onMessage(event.data) !== "continue") end();
      };
      worker.onerror = () => {
        if (workerRef.current !== worker) return;
        end();
        handlers.onFailure();
      };
      try {
        worker.postMessage(request, transfer);
      } catch {
        end();
        handlers.onFailure();
        return false;
      }
      return true;
    },
    [cancel],
  );

  return { start, cancel };
}
