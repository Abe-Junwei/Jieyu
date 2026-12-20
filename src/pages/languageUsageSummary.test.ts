import { expect, it } from 'vitest';
import type { Observation } from '../app/desktopProjectReadPageAccess';
import { languageUsageSummary } from './languageUsageSummary';

function population(year: number | null, count: number, preferred: 0 | 1 = 0): Observation {
  return {
    id: String(count),
    kind: 'population',
    year,
    source: null,
    is_preferred: preferred,
    values: { speaker_count_l1: count },
  };
}

it('keeps four items, preserves zero and identifies a different assessment year', () => {
  const records: Observation[] = [
    population(2018, 400, 1),
    population(null, 700, 1),
    population(2024, 12500),
    population(2024, 0, 1),
    { ...population(2014, 1), kind: 'literacy', values: { literacy_rate: 92.5 } },
    { ...population(2016, 2), kind: 'vitality', values: { aes_status: 'threatened' } },
  ];
  expect(languageUsageSummary('zh-CN', records)).toEqual([
    ['最近调查年份', '2024'],
    ['第一语言人口', '0'],
    ['第二语言人口', '—'],
    ['AES 状态 · 2016', '受威胁'],
  ]);
});

it('does not guess between sources without a preferred survey', () => {
  expect(languageUsageSummary('zh-CN', [population(null, 100), population(null, 200)])[1]).toEqual([
    '第一语言人口',
    '—',
  ]);
});
