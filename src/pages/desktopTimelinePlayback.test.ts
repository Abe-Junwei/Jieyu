import { test, expect } from 'vitest';
import { focusAudition, playingSentence } from './desktopTimelinePlayback';
import type { TimelineTarget } from './desktopTimelineNavigation';

function segment(
  layerId: string,
  unitId: string,
  startTime: number,
  endTime: number,
): TimelineTarget {
  return { layerId, unitId, unit: { id: unitId, text: unitId, startTime, endTime } };
}
const a = segment('main', 'a', 0, 1);
const b = segment('main', 'b', 1, 2);
const child = segment('other', 'child', 0.5, 1.5);
const pending = { ...a, unit: { ...a.unit, timed: false } };
const point = { ...b, point: true };
test('return picks the focused layer before other layers, excludes end and empty spans', () => {
  const rows = [[a, b], [child]];
  expect(playingSentence(rows, 'other', 1)).toBe(child);
  expect(playingSentence(rows, 'main', 1)).toBe(b);
  expect(playingSentence(rows, 'other', 1.5)).toBe(b);
  expect(playingSentence(rows, 'main', 2)).toBeUndefined();
  expect(playingSentence([[point], [pending]], 'main', 0.5)).toBeUndefined();
  expect(playingSentence([[point]], 'main', 1)).toBeUndefined();
});
test('audition uses the actual focused layer and contiguous selection in either direction', () => {
  expect(focusAudition([[a, b], [child]], child, ['child'])).toEqual({ start: 0.5, end: 1.5 });
  expect(focusAudition([[a, b]], a, ['b', 'a'])).toEqual({ start: 0, end: 2 });
  expect(focusAudition([[a, b], [child]], child, ['b'])).toBeNull();
  const gap = segment('main', 'after', 3, 4);
  expect(focusAudition([[a, gap]], gap, ['a', 'after'])).toBeNull();
  expect(focusAudition([[a, b], [child]], a, ['a', 'child'])).toBeNull();
});
test('timeless, skipped, and point targets never play a stale primary interval', () => {
  const skipped = { ...a, unit: { ...a.unit, skipProcessing: true } };
  for (const target of [skipped, pending, point])
    expect(focusAudition([[target]], target, [target.unitId])).toBeNull();
});
