import { expect, it } from 'vitest';
import {
  loadingWindow,
  regionIndex,
  timeWindow,
  keepTimed,
  waveRegionWindow,
} from './desktopTimeWindow';

it('includes long, unsorted and overlapping spans, without retaining every earlier segment', () => {
  const data = [
    { id: 'far', start: 45, end: 46 },
    { id: 'cross', start: 1, end: 50 },
    { id: 'left', start: 0, end: 3 },
    { id: 'in', start: 22, end: 23 },
    { id: 'tie', start: 22, end: 23 },
  ];
  const query = regionIndex(data);
  expect(query({ start: 20, end: 30 }).map((x) => x.id)).toEqual(['cross', 'in', 'tie']);
  expect(query({ start: 42, end: 44 }).map((x) => x.id)).toEqual(['cross']);
  expect(query({ start: 60, end: 61 })).toEqual([]);
});
it('keeps a remote keyboard endpoint and drag pair while clipping unrelated timed segments', () => {
  const range = timeWindow(500, 2000, 100)!;
  const span = { id: 'a', startTime: 5, endTime: 6 };
  expect(keepTimed(range, span)).toBe(false);
  expect(keepTimed(range, span, 'a')).toBe(true);
  expect(keepTimed(range, span, null, { unitId: 'b', otherId: 'a' })).toBe(true);
  expect(keepTimed(range, { ...span, endTime: 30 })).toBe(true);
  expect(keepTimed(undefined, span)).toBe(true);
});
it('delays region creation until dimensions exist and reuses the same overscan bucket', () => {
  const data = Array.from({ length: 5000 }, (_, i) => ({ id: String(i), start: i, end: i + 1 }));
  const query = waveRegionWindow(data, 800, 10000);
  expect(query(0, 0)).toHaveLength(0);
  const before = query(5000, 0);
  expect(before.length).toBeLessThan(100);
  expect(query(5000, 1)).toBe(before);
  expect(query(5000, 79200).at(-1)?.id).toBe('4999');
  expect(waveRegionWindow(data, 800, 100)(5000, 0)).toHaveLength(0);
});
it('only defers a large timed lane while media scale is unavailable', () => {
  const waiting = { isReady: false, loadError: null };
  expect(loadingWindow(waiting, 5000)).toEqual({ start: 0, end: 0 });
  expect(loadingWindow(waiting, 10)).toBeUndefined();
  expect(loadingWindow({ ...waiting, isReady: true }, 5000)).toBeUndefined();
  expect(loadingWindow({ ...waiting, loadError: 'decode' }, 5000)).toBeUndefined();
});
