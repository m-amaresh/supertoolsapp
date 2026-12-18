import {
  SIGNATURE_ALGORITHMS,
  type SignatureAlgorithmName,
  signMessage,
  verifySignature,
} from "@/lib/pq-signature";

/**
 * Signing and verification off the main thread: SLH-DSA's small sets take
 * seconds to sign, which would freeze the page. One worker per request,
 * terminated once it answers. Buffers arrive transferred; the private key
 * is zeroed here as soon as the signature exists.
 */

export type SignRequest =
  | {
      op: "sign";
      algorithm: SignatureAlgorithmName;
      message: ArrayBuffer;
      secretKey: ArrayBuffer;
      context: ArrayBuffer;
      deterministic: boolean;
    }
  | {
      op: "verify";
      algorithm: SignatureAlgorithmName;
      message: ArrayBuffer;
      publicKey: ArrayBuffer;
      signature: ArrayBuffer;
      context: ArrayBuffer;
    };

export type SignResponse =
  | { ok: true; op: "sign"; signature: Uint8Array; durationMs: number }
  | { ok: true; op: "verify"; valid: boolean; durationMs: number }
  | { ok: false; error: string };

function isRequest(value: unknown): value is SignRequest {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  if (!SIGNATURE_ALGORITHMS.some((a) => a.name === r.algorithm)) return false;
  if (!(r.message instanceof ArrayBuffer && r.context instanceof ArrayBuffer))
    return false;
  if (r.op === "sign") {
    return (
      r.secretKey instanceof ArrayBuffer && typeof r.deterministic === "boolean"
    );
  }
  return (
    r.op === "verify" &&
    r.publicKey instanceof ArrayBuffer &&
    r.signature instanceof ArrayBuffer
  );
}

self.onmessage = (event: MessageEvent<unknown>) => {
  // Dedicated workers hear only from their creator; refuse anything else.
  if (event.origin !== "" && event.origin !== self.location.origin) return;
  const request = event.data;
  if (!isRequest(request)) {
    if (
      typeof request === "object" &&
      request !== null &&
      (request as { secretKey?: unknown }).secretKey instanceof ArrayBuffer
    ) {
      new Uint8Array((request as { secretKey: ArrayBuffer }).secretKey).fill(0);
    }
    self.postMessage({
      ok: false,
      error: "Invalid request payload",
    } satisfies SignResponse);
    return;
  }
  const algorithm = SIGNATURE_ALGORITHMS.find(
    (a) => a.name === request.algorithm,
  );
  if (!algorithm) return;
  const message = new Uint8Array(request.message);
  const context = new Uint8Array(request.context);
  try {
    if (request.op === "sign") {
      const secretKey = new Uint8Array(request.secretKey);
      try {
        const { signature, durationMs } = signMessage(
          algorithm,
          message,
          secretKey,
          { context, deterministic: request.deterministic },
        );
        const copy = Uint8Array.from(signature);
        self.postMessage(
          {
            ok: true,
            op: "sign",
            signature: copy,
            durationMs,
          } satisfies SignResponse,
          { transfer: [copy.buffer] },
        );
      } finally {
        secretKey.fill(0);
      }
    } else {
      const { valid, durationMs } = verifySignature(
        algorithm,
        new Uint8Array(request.signature),
        message,
        new Uint8Array(request.publicKey),
        { context },
      );
      self.postMessage({
        ok: true,
        op: "verify",
        valid,
        durationMs,
      } satisfies SignResponse);
    }
  } catch (e) {
    self.postMessage({
      ok: false,
      error: e instanceof Error ? e.message : "The operation failed.",
    } satisfies SignResponse);
  }
};
