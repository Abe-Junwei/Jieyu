import { isUtf16Boundary as utf16Boundary } from '../../utils/utf16Boundary';
/** UTF-16 coordinates match native textarea selections; no text normalization. */
export type LanguageReason = 'boundary' | 'replacement' | 'grapheme' | 'unknown-edit' | 'merge';
export interface LanguageEvidence {
  id: string;
  languageId: string;
  sourceRangeId: string | null;
  wasExplicit: boolean;
  sourceBody: string;
  sourceStartUtf16: number;
  sourceEndUtf16: number;
}
export interface TextLanguageRange {
  id: string;
  start: number;
  end: number;
  state: 'confirmed' | 'pending';
  languageId: string | null;
  reason: LanguageReason | null;
  evidence: LanguageEvidence[];
}
export interface TextReplacement {
  start: number;
  end: number;
  text: string;
}
export interface LanguageProjection {
  start: number;
  end: number;
  state: 'implicit' | 'confirmed' | 'pending';
  languageId: string | null;
}
export { isUtf16Boundary as utf16Boundary } from '../../utils/utf16Boundary';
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
export function validateLanguageRanges(
  body: string,
  ranges: TextLanguageRange[],
  members: Set<string>,
): void {
  let end = 0;
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    if (
      range.id === '' ||
      range.start < end ||
      range.end <= range.start ||
      !utf16Boundary(body, range.start) ||
      !utf16Boundary(body, range.end)
    )
      throw new Error('invalid text language range');
    end = range.end;
    if (range.state === 'confirmed') {
      if (
        range.languageId === null ||
        range.languageId === '' ||
        !members.has(range.languageId) ||
        range.reason !== null ||
        range.evidence.length > 0
      )
        throw new Error('invalid confirmed language');
    } else if (range.state === 'pending') {
      if (range.languageId !== null || range.reason === null || range.evidence.length === 0)
        throw new Error('invalid pending language');
    } else throw new Error('invalid text language state');
    for (const e of range.evidence) {
      if (
        e.id === '' ||
        !members.has(e.languageId) ||
        e.sourceEndUtf16 <= e.sourceStartUtf16 ||
        !utf16Boundary(e.sourceBody, e.sourceStartUtf16) ||
        !utf16Boundary(e.sourceBody, e.sourceEndUtf16)
      )
        throw new Error('invalid language evidence');
    }
  }
}
export function projectTextLanguages(
  body: string,
  ranges: TextLanguageRange[],
  defaultId: string,
): LanguageProjection[] {
  const out: LanguageProjection[] = [];
  let at = 0;
  for (const r of [...ranges].sort((a, b) => a.start - b.start)) {
    if (r.start > at)
      out.push({ start: at, end: r.start, state: 'implicit', languageId: defaultId });
    out.push({ start: r.start, end: r.end, state: r.state, languageId: r.languageId });
    at = r.end;
  }
  if (at < body.length)
    out.push({ start: at, end: body.length, state: 'implicit', languageId: defaultId });
  return out;
}
export function languageEvidenceFor(
  body: string,
  ranges: TextLanguageRange[],
  defaultId: string,
  start: number,
  end: number,
  newId: () => string,
): LanguageEvidence[] {
  const out: LanguageEvidence[] = [];
  const byStart = new Map(ranges.map((r) => [r.start, r]));
  for (const part of projectTextLanguages(body, ranges, defaultId)) {
    const a = Math.max(start, part.start),
      b = Math.min(end, part.end);
    if (a >= b) continue;
    const r = byStart.get(part.start);
    if (r?.state === 'pending') out.push(...r.evidence.map((e) => ({ ...e, id: newId() })));
    else
      out.push({
        id: newId(),
        languageId: part.languageId!,
        sourceRangeId: r?.id ?? null,
        wasExplicit: part.state === 'confirmed',
        sourceBody: body.slice(a, b),
        sourceStartUtf16: 0,
        sourceEndUtf16: b - a,
      });
  }
  const seen = new Set<string>();
  return out.filter((e) => {
    const key = JSON.stringify({ ...e, id: '' });
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
/** The ranges returned by the reader are sorted and non-overlapping. */
export function isPendingLanguageSelection(
  ranges: readonly TextLanguageRange[],
  start: number,
  end: number,
): boolean {
  let cursor = start;
  for (const range of ranges) {
    if (range.end <= cursor) continue;
    if (range.start > cursor || range.state !== 'pending') return false;
    cursor = range.end;
    if (cursor >= end) return start < end;
  }
  return false;
}
/** Replace only the selected part; unresolved neighbours keep their original evidence. */
export function markTextLanguage(
  ranges: TextLanguageRange[],
  start: number,
  end: number,
  languageId: string | null,
  newId: () => string,
): TextLanguageRange[] {
  const out: TextLanguageRange[] = [];
  for (const r of ranges) {
    if (r.end <= start || r.start >= end) out.push(r);
    else {
      if (r.start < start) out.push({ ...r, end: start });
      if (r.end > end)
        out.push({
          ...r,
          id: newId(),
          start: end,
          evidence: r.evidence.map((e) => ({ ...e, id: newId() })),
        });
    }
  }
  if (languageId !== null)
    out.push({
      id: newId(),
      start,
      end,
      state: 'confirmed',
      languageId,
      reason: null,
      evidence: [],
    });
  return out.sort((a, b) => a.start - b.start);
}
/** Map one proven replacement. Ambiguous positions use the whole minimal single-edit envelope. */
export function mapTextLanguages(
  before: string,
  after: string,
  ranges: TextLanguageRange[],
  defaultId: string,
  newId: () => string,
  replacement?: TextReplacement,
): TextLanguageRange[] {
  if (
    replacement &&
    (!utf16Boundary(before, replacement.start) ||
      !utf16Boundary(before, replacement.end) ||
      replacement.start > replacement.end ||
      before.slice(0, replacement.start) + replacement.text + before.slice(replacement.end) !==
        after)
  )
    throw new Error('invalid text replacement');
  if (before === after) return structuredClone(ranges);
  let start: number,
    end: number,
    insert: string,
    ambiguous = false;
  if (replacement) {
    ({ start, end, text: insert } = replacement);
    if (
      !utf16Boundary(before, start) ||
      !utf16Boundary(before, end) ||
      start > end ||
      before.slice(0, start) + insert + before.slice(end) !== after
    )
      throw new Error('invalid text replacement');
  } else {
    let p = 0,
      s = 0;
    while (p < Math.min(before.length, after.length) && before[p] === after[p]) p++;
    while (
      s < Math.min(before.length, after.length) &&
      before[before.length - 1 - s] === after[after.length - 1 - s]
    )
      s++;
    const kept = Math.min(p + s, Math.min(before.length, after.length));
    const first = Math.max(0, kept - s),
      last = Math.min(p, kept);
    start = first;
    end = before.length - (kept - last);
    insert = after.slice(first, after.length - (kept - last));
    ambiguous = first !== last;
    while (!utf16Boundary(before, start) || !utf16Boundary(after, start)) start--;
    let tail = before.length - end;
    while (
      !utf16Boundary(before, before.length - tail) ||
      !utf16Boundary(after, after.length - tail)
    )
      tail--;
    end = before.length - tail;
    insert = after.slice(start, after.length - tail);
  }
  const delta = after.length - before.length;
  const semantic = (at: number) => {
    const r = ranges.find((r) => r.start <= at && at < r.end);
    return r?.state === 'pending'
      ? `pending:${r.id}`
      : r
        ? `explicit:${r.languageId}`
        : `implicit:${defaultId}`;
  };
  const parts = projectTextLanguages(before, ranges, defaultId).filter(
    (p) => p.start < end && p.end > start,
  );
  const semantics = new Set(
    parts.map((p) =>
      p.state === 'pending'
        ? 'pending:'
        : `${p.state === 'confirmed' ? 'explicit' : 'implicit'}:${p.languageId}`,
    ),
  );
  if (start === end) {
    if (start > 0) semantics.add(semantic(start - 1));
    if (start < before.length) semantics.add(semantic(start));
  }
  let uncertain = semantics.size > 1 || [...semantics].some((x) => x.startsWith('pending:'));
  // Several equivalent locations are harmless only when all carry the same explicit/implicit fact.
  let reason: LanguageReason = ambiguous
    ? 'unknown-edit'
    : start === end
      ? 'boundary'
      : 'replacement';
  const out: TextLanguageRange[] = [];
  for (const r of ranges) {
    if (r.end <= start) out.push(structuredClone(r));
    else if (r.start >= end)
      out.push({ ...structuredClone(r), start: r.start + delta, end: r.end + delta });
    else {
      if (r.start < start) out.push({ ...structuredClone(r), end: start });
      if (r.end > end)
        out.push({
          ...structuredClone(r),
          id: newId(),
          start: start + insert.length,
          end: r.end + delta,
          evidence: r.evidence.map((e) => ({ ...e, id: newId() })),
        });
    }
  }
  let a = start,
    b = start + insert.length;
  const bounds = graphemeBoundaries(after);
  if (!bounds.has(a) || !bounds.has(b)) {
    uncertain = true;
    reason = 'grapheme';
    while (a > 0 && !bounds.has(a)) a--;
    while (b < after.length && !bounds.has(b)) b++;
  }
  if (uncertain && a < b) {
    const oldBounds = graphemeBoundaries(before);
    let evidenceStart = Math.max(0, start === end ? Math.min(a, start - 1) : a);
    let evidenceEnd = Math.min(before.length, Math.max(end, b - delta, start + 1));
    while (!oldBounds.has(evidenceStart)) evidenceStart--;
    while (!oldBounds.has(evidenceEnd)) evidenceEnd++;
    const evidence = languageEvidenceFor(
      before,
      ranges,
      defaultId,
      evidenceStart,
      evidenceEnd,
      newId,
    );
    if (evidence.length > 0) {
      const cut = markTextLanguage(out, a, b, null, newId);
      cut.push({
        id: newId(),
        start: a,
        end: b,
        state: 'pending',
        languageId: null,
        reason,
        evidence,
      });
      return cut.sort((x, y) => x.start - y.start);
    }
  }
  if (insert.length > 0 && !uncertain) {
    const sem = [...semantics][0];
    if (sem?.startsWith('explicit:') === true)
      out.push({
        id: newId(),
        start,
        end: start + insert.length,
        state: 'confirmed',
        languageId: sem.slice(9),
        reason: null,
        evidence: [],
      });
  }
  return out.sort((a, b) => a.start - b.start);
}
