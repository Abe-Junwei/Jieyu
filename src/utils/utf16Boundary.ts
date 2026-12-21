/** DOM carets use UTF-16 offsets; a boundary cannot bisect a surrogate pair. */
export function isUtf16Boundary(text: string, index: number): boolean {
  return (
    Number.isInteger(index) &&
    index >= 0 &&
    index <= text.length &&
    !(
      /^[\uDC00-\uDFFF]$/.test(text[index] ?? '') && /^[\uD800-\uDBFF]$/.test(text[index - 1] ?? '')
    )
  );
}

export function graphemeBoundaries(body: string): Set<number> {
  return new Set([
    0,
    body.length,
    ...Array.from(
      new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(body),
      (x) => x.index,
    ),
  ]);
}
