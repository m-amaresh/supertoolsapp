import {
  generateSignatureKeyPair,
  SIGNATURE_ALGORITHMS,
  type SignatureAlgorithmName,
} from "@/lib/pq-signature";

/**
 * Key generation off the main thread: an SLH-DSA "small" set takes a
 * noticeable time, which would freeze the page. One worker per request,
 * terminated once it answers. The key bytes are transferred, not copied,
 * so none stay behind here.
 */

export type KeygenRequest = { algorithm: SignatureAlgorithmName };

export type KeygenResponse =
  | {
      ok: true;
      publicKey: Uint8Array;
      secretKey: Uint8Array;
      durationMs: number;
    }
  | { ok: false; error: string };

function isRequest(value: unknown): value is KeygenRequest {
  if (typeof value !== "object" || value === null) return false;
  const name = (value as Record<string, unknown>).algorithm;
  return SIGNATURE_ALGORITHMS.some((a) => a.name === name);
}

self.onmessage = (event: MessageEvent<unknown>) => {
  // Dedicated workers hear only from their creator; refuse anything else.
  if (event.origin !== "" && event.origin !== self.location.origin) return;
  if (!isRequest(event.data)) {
    self.postMessage({
      ok: false,
      error: "Invalid request payload",
    } satisfies KeygenResponse);
    return;
  }
  const algorithm = SIGNATURE_ALGORITHMS.find(
    (a) => a.name === (event.data as KeygenRequest).algorithm,
  );
  if (!algorithm) return;
  try {
    const { keyPair, durationMs } = generateSignatureKeyPair(algorithm);
    // Copies with their own buffers, so transferring them moves exactly the
    // key bytes; the library's arrays are zeroed here.
    const publicKey = Uint8Array.from(keyPair.publicKey);
    const secretKey = Uint8Array.from(keyPair.secretKey);
    keyPair.secretKey.fill(0);
    self.postMessage(
      { ok: true, publicKey, secretKey, durationMs } satisfies KeygenResponse,
      { transfer: [publicKey.buffer, secretKey.buffer] },
    );
  } catch (e) {
    self.postMessage({
      ok: false,
      error: e instanceof Error ? e.message : "Key generation failed.",
    } satisfies KeygenResponse);
  }
};
