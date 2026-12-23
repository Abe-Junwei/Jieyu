import { it, expect } from 'vitest';
import { suggestProjectShortCode } from './projectShortCode';
it.each([
  ['卡朗语口述材料', 'KLYKSCL'],
  ['重庆银行', 'CQYH'],
  ['音乐', 'YY'],
  ['Oral History 2026', 'OH'],
  ["O’Connor's Archive", 'OA'],
  ['卡朗语 Field-Notes', 'KLYFN'],
  ['', ''],
  ['2026', ''],
  ['Café', ''],
  ['𠀀', ''],
  ['α Archive', ''],
  ['A🎙️', ''],
  ['一'.repeat(16), 'Y'.repeat(16)],
  ['一'.repeat(17), ''],
])('suggests locally for %s', async (title, code) =>
  expect(await suggestProjectShortCode(title)).toBe(code),
);
it('keeps an override, including deliberate clearing, until reset', async () => {
  expect(await suggestProjectShortCode('North Bay', 'nbX2')).toBe('nbX2');
  expect(await suggestProjectShortCode('North Bay', '')).toBe('');
  expect(await suggestProjectShortCode('North Bay')).toBe('NB');
});
