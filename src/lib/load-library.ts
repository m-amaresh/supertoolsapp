/**
 * Waits for a library that is loaded on first use. A browser reports a failed
 * download as "Failed to load chunk …", which tells a reader nothing, so it
 * is replaced here. The next call tries the download again.
 */
export async function loadLibrary<T>(library: Promise<T>): Promise<T> {
  try {
    return await library;
  } catch {
    throw new Error(
      "Part of this tool could not be loaded. Check your connection and try again.",
    );
  }
}
