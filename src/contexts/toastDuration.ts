const ORDINARY_MIN_MS = 2500;
const ERROR_OR_ACTION_MIN_MS = 4000;
const MAX_MS = 6000;
const PER_EXTRA_GRAPHEME_MS = 60;

/** Count user-perceived characters. Falls back to code points when Segmenter is missing. */
export function countToastGraphemes(text: string): number {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length;
  }
  return Array.from(text).length;
}

/** Ordinary 2.5–6s; error or action 4–6s. Empty text uses the one-grapheme base. */
export function toastDismissDelayMs(message: string, errorOrAction: boolean): number {
  const graphemes = Math.max(1, countToastGraphemes(message));
  const raw = ORDINARY_MIN_MS + PER_EXTRA_GRAPHEME_MS * (graphemes - 1);
  const min = errorOrAction ? ERROR_OR_ACTION_MIN_MS : ORDINARY_MIN_MS;
  return Math.min(MAX_MS, Math.max(min, raw));
}
