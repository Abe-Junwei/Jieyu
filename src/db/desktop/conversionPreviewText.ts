import type { ruleTable } from '../../utils/orthographyTable';
import {
  graphemeBoundaries,
  projectTextLanguages,
  validateLanguageRanges,
  type TextLanguageRange,
} from './textLanguageRanges';

export type ConversionTables = Map<string, ReturnType<typeof ruleTable>>;
export interface ConversionUnit {
  unitId: string;
  before: string;
  textId: string | null;
  review: number;
  draft: number;
}
export function previewUnit(
  unit: ConversionUnit,
  ranges: TextLanguageRange[],
  members: Set<string>,
  defaultId: string,
  tables: ConversionTables,
) {
  const { unitId, before } = unit;
  const row: {
    unitId: string;
    before: string;
    after: string;
    matched: { start: number; end: number }[];
    unmatched: { start: number; end: number }[];
    ranges: { start: number; end: number; languageId: string }[];
    blocked?: 'source' | 'pending' | 'empty';
  } = { unitId, before, after: '', matched: [], unmatched: [], ranges: [] };
  const block = (blocked: NonNullable<typeof row.blocked>) => ({
    ...row,
    blocked,
    after: before,
    ranges: [],
    matched: [],
    unmatched: [],
  });
  if (unit.draft !== 0 || unit.review !== 0) return block('source');
  validateLanguageRanges(before, ranges, members);
  if (ranges.some((r) => r.state === 'pending')) return block('pending');
  const boundaries = graphemeBoundaries(before);
  const ends: number[] = [];
  for (const part of projectTextLanguages(before, ranges, defaultId)) {
    if (!boundaries.has(part.end)) return block('pending');
    const languageId = part.languageId!;
    const slice = before.slice(part.start, part.end),
      table = tables.get(languageId);
    const result =
      table?.evaluate(slice, (a, b, matched) => {
        (matched ? row.matched : row.unmatched).push({
          start: part.start + a,
          end: part.start + b,
        });
      }).output ?? slice;
    if (result.length === 0) return block('empty');
    const start = row.after.length;
    row.after += result;
    ends.push(row.after.length);
    if (part.state === 'confirmed') row.ranges.push({ start, end: row.after.length, languageId });
  }
  const outputBounds = graphemeBoundaries(row.after);
  if (ends.some((end) => !outputBounds.has(end))) return block('pending');
  return row;
}
