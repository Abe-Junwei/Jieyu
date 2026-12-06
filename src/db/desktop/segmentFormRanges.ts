import { isUtf16Boundary } from '../../utils/utf16Boundary';

export interface SegmentFormRange {
  id: string;
  start: number;
  end: number;
  side: 'actual' | 'target';
  selected: string;
  counterpart: string | null;
  needsReview: boolean;
}

const EMPTY_RANGES = '[]';
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Stored endpoints use UTF-16 so opening an older library does not depend on ICU's current rules. */
export function readFormRanges(encoded: string | null | undefined): SegmentFormRange[] {
  return encoded == null || encoded === EMPTY_RANGES
    ? []
    : (JSON.parse(encoded) as SegmentFormRange[]);
}

export function writeFormRanges(ranges: readonly SegmentFormRange[]): string {
  return ranges.length === 0
    ? EMPTY_RANGES
    : JSON.stringify(
        [...ranges].sort((a, b) =>
          a.start === b.start ? a.id.localeCompare(b.id) : a.start - b.start,
        ),
      );
}

function graphemeBoundary(body: string, at: number): boolean {
  return at === body.length || segmenter.segment(body).containing(at)?.index === at;
}

export function assertFormRanges(
  body: string,
  ranges: readonly SegmentFormRange[],
  writtenIds: ReadonlySet<string> = new Set(),
): void {
  const ids = new Set<string>();
  let lastEnd = 0;
  for (const item of [...ranges].sort((a, b) =>
    a.start === b.start ? a.end - b.end : a.start - b.start,
  )) {
    if (
      typeof item.id !== 'string' ||
      item.id.trim() === '' ||
      ids.has(item.id) ||
      (item.side !== 'actual' && item.side !== 'target') ||
      typeof item.selected !== 'string' ||
      item.selected.length === 0 ||
      (item.counterpart !== null &&
        (typeof item.counterpart !== 'string' || item.counterpart.trim() === '')) ||
      typeof item.needsReview !== 'boolean' ||
      !Number.isInteger(item.start) ||
      !Number.isInteger(item.end) ||
      item.start < 0 ||
      item.end > body.length ||
      item.end < item.start ||
      !isUtf16Boundary(body, item.start) ||
      !isUtf16Boundary(body, item.end)
    )
      throw new Error('segment form range is invalid');
    ids.add(item.id);
    if (item.needsReview) continue;
    if (
      item.start < lastEnd ||
      item.end === item.start ||
      body.slice(item.start, item.end) !== item.selected ||
      (writtenIds.has(item.id) &&
        (!graphemeBoundary(body, item.start) || !graphemeBoundary(body, item.end)))
    )
      throw new Error('segment form range overlaps or does not match the selection');
    lastEnd = item.end;
  }
}

function unchangedEdges(before: string, after: string) {
  const limit = Math.min(before.length, after.length);
  let prefix = 0;
  let suffix = 0;
  while (prefix < limit && before[prefix] === after[prefix]) prefix++;
  while (suffix < limit && before[before.length - suffix - 1] === after[after.length - suffix - 1])
    suffix++;
  // If both edges could include the same repeated text, only trust positions shared by all minimal replacements.
  const common = Math.min(limit, prefix + suffix);
  return {
    left: Math.max(common - suffix, 0),
    right: before.length - Math.max(common - prefix, 0),
  };
}

function atUtf16Boundary(body: string, at: number, direction: 1 | -1): number {
  return isUtf16Boundary(body, at) ? at : at + direction;
}

export function mapFormRanges(
  ranges: readonly SegmentFormRange[],
  before: string,
  after: string,
): readonly SegmentFormRange[] {
  if (ranges.length === 0 || before === after) return ranges;
  const { left, right } = unchangedEdges(before, after);
  const delta = after.length - before.length;
  return ranges.map((range) => {
    if (
      range.end <= left &&
      graphemeBoundary(after, range.start) &&
      graphemeBoundary(after, range.end)
    )
      return range;
    if (
      range.start >= right &&
      graphemeBoundary(after, range.start + delta) &&
      graphemeBoundary(after, range.end + delta)
    )
      return { ...range, start: range.start + delta, end: range.end + delta };
    const start = atUtf16Boundary(after, Math.min(range.start, left, after.length), -1);
    const end = atUtf16Boundary(
      after,
      Math.max(start, Math.min(Math.max(range.end, right) + delta, after.length)),
      1,
    );
    return { ...range, start, end, needsReview: true };
  });
}

export function splitFormRanges(
  ranges: readonly SegmentFormRange[],
  cut: number,
): [SegmentFormRange[], SegmentFormRange[]] {
  const left: SegmentFormRange[] = [];
  const right: SegmentFormRange[] = [];
  for (const item of ranges) {
    if (item.end <= cut) left.push(item);
    else if (item.start >= cut)
      right.push({ ...item, start: item.start - cut, end: item.end - cut });
    else {
      left.push({ ...item, end: cut, needsReview: true });
      right.push({ ...item, start: 0, end: item.end - cut, needsReview: true });
    }
  }
  return [left, right];
}

export function combineFormRanges(
  fragments: readonly { body: string; original: string; ranges: readonly SegmentFormRange[] }[],
  separator: string,
  merged: string,
): readonly SegmentFormRange[] {
  let body = '';
  const collected = new Map<string, SegmentFormRange>();
  for (const fragment of fragments) {
    if (body !== '' && fragment.body !== '') body += separator;
    const offset = body.length;
    for (const range of mapFormRanges(fragment.ranges, fragment.original, fragment.body)) {
      const start = range.start + offset;
      const end = range.end + offset;
      const peer = collected.get(range.id);
      collected.set(
        range.id,
        peer
          ? {
              ...peer,
              start: Math.min(start, peer.start),
              end: Math.max(end, peer.end),
              needsReview: true,
            }
          : { ...range, start, end },
      );
    }
    body += fragment.body;
  }
  // Adjacent fragments can join into one grapheme even when neither fragment was edited.
  return mapFormRanges([...collected.values()], body, merged).map((range) =>
    range.needsReview ||
    (graphemeBoundary(merged, range.start) && graphemeBoundary(merged, range.end))
      ? range
      : { ...range, needsReview: true },
  );
}
