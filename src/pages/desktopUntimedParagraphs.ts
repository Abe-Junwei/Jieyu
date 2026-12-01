/** Explicit import only. Ordinary paste remains the native textarea edit. */
export function splitUntimedParagraphs(raw: string): string[] {
  return raw
    .replace(/\r\n?/gu, '\n')
    .split(/\n(?:[^\S\n]*\n)+/u)
    .filter((text) => text.trim().length > 0);
}
