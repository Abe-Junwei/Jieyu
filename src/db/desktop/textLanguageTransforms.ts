import { randomUUID } from 'node:crypto';
import {
  mapTextLanguages,
  graphemeBoundaries,
  markTextLanguage,
  projectTextLanguages,
  languageEvidenceFor,
  type TextLanguageRange,
} from './textLanguageRanges';

export function splitTextLanguages(
  ranges: TextLanguageRange[],
  cut: number,
  newId: () => string = randomUUID,
): [TextLanguageRange[], TextLanguageRange[]] {
  const left: TextLanguageRange[] = [],
    right: TextLanguageRange[] = [];
  for (const r of ranges) {
    if (r.start < cut) left.push({ ...structuredClone(r), end: Math.min(r.end, cut) });
    if (r.end > cut)
      right.push({
        ...structuredClone(r),
        id: r.start < cut ? newId() : r.id,
        start: Math.max(r.start, cut) - cut,
        end: r.end - cut,
        evidence: r.evidence.map((e) => ({ ...e, id: r.start < cut ? newId() : e.id })),
      });
  }
  return [left, right];
}
export function combineTextLanguages(
  parts: { body: string; original: string; ranges: TextLanguageRange[] }[],
  separator: string,
  joined: string,
  defaultId: string,
  newId: () => string = randomUUID,
): TextLanguageRange[] {
  const seams = new Set<number>();
  const pieces: { offset: number; body: string; ranges: TextLanguageRange[] }[] = [];
  let body = '';
  let ranges: TextLanguageRange[] = [];
  for (const part of parts.filter((p) => p.body !== '')) {
    const mapped = mapTextLanguages(part.original, part.body, part.ranges, defaultId, newId);
    if (body !== '' && separator !== '') {
      const last = projectTextLanguages(body, ranges, defaultId).at(-1)!;
      const first = projectTextLanguages(part.body, mapped, defaultId)[0]!;
      const start = body.length,
        end = start + separator.length;
      if (
        last.state !== first.state ||
        last.languageId !== first.languageId ||
        last.state === 'pending'
      ) {
        const evidence = [
          ...languageEvidenceFor(body, ranges, defaultId, last.start, last.end, newId),
          ...languageEvidenceFor(part.body, mapped, defaultId, first.start, first.end, newId),
        ];
        ranges.push({
          id: newId(),
          start,
          end,
          state: 'pending',
          languageId: null,
          reason: 'merge',
          evidence,
        });
      } else if (last.state === 'confirmed')
        ranges.push({
          id: newId(),
          start,
          end,
          state: 'confirmed',
          languageId: last.languageId,
          reason: null,
          evidence: [],
        });
      // Only a separator with its own range adds endpoints beyond those of the pieces.
      if (last.state !== 'implicit' || first.state !== 'implicit') {
        seams.add(start);
        seams.add(end);
      }
    }
    const offset = body.length + (body !== '' ? separator.length : 0);
    pieces.push({ offset, body: part.body, ranges: mapped });
    ranges.push(...mapped.map((r) => ({ ...r, start: r.start + offset, end: r.end + offset })));
    body += (body !== '' ? separator : '') + part.body;
  }
  if (pieces.length > 1 && ranges.length > 0) {
    const bounds = graphemeBoundaries(body);
    // Joining regional indicators can move a boundary beyond the seam itself.
    // Preserve historical endpoints that were already inside a grapheme before joining.
    for (const piece of pieces) {
      let localBounds: Set<number> | undefined;
      for (const range of piece.ranges) {
        for (const at of [range.start, range.end]) {
          const joinedAt = piece.offset + at;
          if (bounds.has(joinedAt)) continue;
          localBounds ??= graphemeBoundaries(piece.body);
          if (localBounds.has(at)) seams.add(joinedAt);
        }
      }
    }
    let repairedEnd = 0;
    for (const seam of [...seams].sort((a, b) => a - b)) {
      if (seam < repairedEnd || bounds.has(seam)) continue;
      let start = seam,
        end = seam;
      while (!bounds.has(start)) start--;
      while (!bounds.has(end)) end++;
      const evidence = languageEvidenceFor(body, ranges, defaultId, start, end, newId);
      ranges = markTextLanguage(ranges, start, end, null, newId);
      ranges.push({
        id: newId(),
        start,
        end,
        state: 'pending',
        languageId: null,
        reason: 'grapheme',
        evidence,
      });
      repairedEnd = end;
    }
    ranges.sort((a, b) => a.start - b.start);
  }
  return mapTextLanguages(body, joined, ranges, defaultId, newId);
}
