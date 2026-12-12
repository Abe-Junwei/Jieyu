import { expect, it } from 'vitest';
import {
  mapTextLanguages,
  markTextLanguage,
  validateLanguageRanges,
  projectTextLanguages,
  type TextLanguageRange,
} from './textLanguageRanges';
import { splitTextLanguages, combineTextLanguages } from './textLanguageTransforms';
let serial = 0;
const id = () => `r${++serial}`;
const confirmed = (start: number, end: number, languageId = 'b'): TextLanguageRange => ({
  id: id(),
  start,
  end,
  state: 'confirmed',
  languageId,
  reason: null,
  evidence: [],
});
function mapped(
  before: string,
  after: string,
  ranges: TextLanguageRange[],
  replacement?: { start: number; end: number; text: string },
) {
  const result = mapTextLanguages(before, after, ranges, 'a', id, replacement);
  validateLanguageRanges(after, result, new Set(['a', 'b']));
  return result;
}
it('inherits a proven interior edit and preserves unrelated ranges', () => {
  const ranges = [confirmed(0, 3), confirmed(5, 7)];
  const next = mapped('abc def', 'aXc def', ranges, { start: 1, end: 2, text: 'X' });
  expect(
    projectTextLanguages('aXc def', next, 'a')
      .filter((p) => p.languageId === 'b')
      .reduce((n, p) => n + p.end - p.start, 0),
  ).toBe(5);
  expect(next.find((r) => r.id === ranges[1]!.id)).toEqual(ranges[1]);
});
it('keeps both sides as evidence for an explicit/implicit boundary even with the same current language', () => {
  const next = mapped('abcd', 'abXcd', [confirmed(0, 2, 'a')], { start: 2, end: 2, text: 'X' });
  const pending = next.find((r) => r.state === 'pending')!;
  expect(pending).toMatchObject({ start: 2, end: 3, reason: 'boundary' });
  expect(new Set(pending.evidence.map((e) => e.wasExplicit))).toEqual(new Set([true, false]));
});
it('does not choose one occurrence of a repeated string', () => {
  const next = mapped('aaaa', 'aaa', [confirmed(0, 2)]);
  expect(next.some((r) => r.state === 'pending')).toBe(true);
  const safe = mapped('aaaa', 'aaa', [confirmed(0, 4)]);
  expect(safe.every((r) => r.state === 'confirmed' && r.languageId === 'b')).toBe(true);
});
it('uses the entire changed grapheme and removes deleted ranges without zero-length pending', () => {
  const next = mapped('ab', 'a\u0301b', [confirmed(0, 1)], { start: 1, end: 1, text: '\u0301' });
  expect(next.find((r) => r.state === 'pending')).toMatchObject({
    start: 0,
    end: 2,
    reason: 'grapheme',
  });
  expect(mapped('ab', '', [confirmed(0, 1)])).toEqual([]);
  expect(() => mapped('😀', 'x', [], { start: 1, end: 2, text: 'x' })).toThrow(
    'invalid text replacement',
  );
});
it('repairs only the chosen part of pending and preserves evidence on the remainder', () => {
  const next = mapped('abcd', 'aXXd', [confirmed(0, 2)], { start: 1, end: 3, text: 'XX' });
  const pending = next.find((r) => r.state === 'pending')!;
  const fixed = markTextLanguage(next, pending.start, pending.start + 1, 'b', id);
  expect(fixed.find((r) => r.state === 'pending')?.evidence).toEqual(
    pending.evidence.map((e) =>
      expect.objectContaining({ languageId: e.languageId, sourceBody: e.sourceBody }),
    ),
  );
  validateLanguageRanges('aXXd', fixed, new Set(['a', 'b']));
});
it('splits at the actual cut and makes a mixed separator pending', () => {
  const ranges = [confirmed(1, 4)];
  const [left, right] = splitTextLanguages(ranges, 2);
  expect(left).toMatchObject([{ start: 1, end: 2 }]);
  expect(right).toMatchObject([{ start: 0, end: 2 }]);
  const joined = combineTextLanguages(
    [
      { body: 'ab', original: 'ab', ranges: [confirmed(0, 2)] },
      { body: 'cd', original: 'cd', ranges: [] },
    ],
    ' ',
    'ab cd',
    'a',
  );
  expect(joined.find((r) => r.reason === 'merge')).toMatchObject({
    start: 2,
    end: 3,
    state: 'pending',
  });
  validateLanguageRanges('ab cd', joined, new Set(['a', 'b']));
});

it('opens stable UTF-16 ranges without asking the current grapheme segmenter', () => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'Segmenter')!;
  Object.defineProperty(Intl, 'Segmenter', {
    configurable: true,
    value: class {
      constructor() {
        throw new Error('different ICU');
      }
    },
  });
  try {
    expect(() =>
      validateLanguageRanges('a\u0301b', [confirmed(0, 1)], new Set(['a', 'b'])),
    ).not.toThrow();
    expect(projectTextLanguages('a\u0301b', [confirmed(0, 1)], 'a')).toHaveLength(2);
  } finally {
    Object.defineProperty(Intl, 'Segmenter', descriptor);
  }
});

it('maps a long segment with many independent ranges without losing endpoints', () => {
  const body = 'abcd '.repeat(4000);
  const ranges = Array.from({ length: 4000 }, (_, i) => confirmed(i * 5, i * 5 + 4));
  const next = mapped(body, body + 'z', ranges, {
    start: body.length,
    end: body.length,
    text: 'z',
  });
  expect(next).toEqual(ranges);
});

it.each(['', ' '])(
  'keeps an implicit join implicit despite a nearby mark (separator=%j)',
  (separator) => {
    const mark = confirmed(0, 1);
    expect(
      combineTextLanguages(
        [
          { body: 'ba', original: 'ba', ranges: [mark] },
          { body: '\u0301', original: '\u0301', ranges: [] },
        ],
        separator,
        'ba' + separator + '\u0301',
        'a',
      ),
    ).toEqual([mark]);
  },
);

it('rechecks regional-indicator boundaries shifted beyond the merge seam', () => {
  const left = '🇦',
    right = '🇧🇨🇩';
  const ranges = combineTextLanguages(
    [
      { body: left, original: left, ranges: [] },
      { body: right, original: right, ranges: [confirmed(0, 4)] },
    ],
    '',
    left + right,
    'a',
    id,
  );
  expect(ranges).toMatchObject([
    { start: 0, end: 4, state: 'pending' },
    { start: 4, end: 8, state: 'pending' },
  ]);
  validateLanguageRanges(left + right, ranges, new Set(['a', 'b']));
});
