export interface TextStats {
  /** User-perceived characters (grapheme clusters): 👍🏽 counts as one. */
  characters: number;
  charactersNoSpaces: number;
  /** UTF-16 code units: what JavaScript's `.length` and many limits count. */
  utf16Units: number;
  /** UTF-8 encoded size. */
  bytes: number;
  words: number;
  sentences: number;
  /** Blocks of text separated by one or more blank lines. */
  paragraphs: number;
  lines: number;
  /** Whole seconds at READING_WPM. */
  readingSeconds: number;
  /** Whole seconds at SPEAKING_WPM. */
  speakingSeconds: number;
}

/** Average silent reading speed for adults (Brysbaert, 2019). */
export const READING_WPM = 238;
/** A typical presentation pace. */
export const SPEAKING_WPM = 140;

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const words = new Intl.Segmenter(undefined, { granularity: "word" });
const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });

function count<T>(iterable: Iterable<T>, keep: (item: T) => boolean): number {
  let n = 0;
  for (const item of iterable) if (keep(item)) n++;
  return n;
}

/**
 * Counts that follow Unicode's own segmentation rules (UAX #29), so emoji,
 * accented letters and scripts written without spaces are counted the way a
 * reader would count them rather than by UTF-16 units or spaces.
 */
export function textStats(text: string): TextStats {
  const characters = count(graphemes.segment(text), () => true);
  const charactersNoSpaces = count(
    graphemes.segment(text),
    ({ segment }) => !/^\s+$/u.test(segment),
  );
  const wordCount = count(words.segment(text), (s) => s.isWordLike === true);
  const sentenceCount = count(sentences.segment(text), ({ segment }) =>
    /[\p{L}\p{N}]/u.test(segment),
  );
  const paragraphs = text
    .split(/\r?\n\s*\r?\n|\r\s*\r/)
    .filter((block) => block.trim() !== "").length;
  const lines = text === "" ? 0 : text.split(/\r\n|\r|\n/).length;

  return {
    characters,
    charactersNoSpaces,
    utf16Units: text.length,
    bytes: new TextEncoder().encode(text).length,
    words: wordCount,
    sentences: sentenceCount,
    paragraphs,
    lines,
    readingSeconds: Math.round((wordCount / READING_WPM) * 60),
    speakingSeconds: Math.round((wordCount / SPEAKING_WPM) * 60),
  };
}

/** "45 sec", "3 min 20 sec", "1 hr 5 min". Zero is "0 sec". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) return `${seconds} sec`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours > 0)
    return minutes > 0 ? `${hours} hr ${minutes} min` : `${hours} hr`;
  return rest > 0 ? `${minutes} min ${rest} sec` : `${minutes} min`;
}
