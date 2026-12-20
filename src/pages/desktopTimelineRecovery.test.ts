import { expect, test } from 'vitest';
import type { TimelineTarget } from './desktopTimelineNavigation';
import { recoveryTarget } from './desktopTimelineRecovery';

function target(id: string, startTime: number, endTime: number, timed = true): TimelineTarget {
  return { layerId: 'main', unitId: id, unit: { id, text: id, startTime, endTime, timed } };
}
const a = target('a', 0, 2),
  b = target('b', 2, 4),
  c = target('c', 40, 42);
test('delete chooses the next survivor, then the previous, undo restores the exact card', () => {
  const history = new Map<string, string>();
  expect(recoveryTarget([a, b, c], [a, c], b, false, history)).toBe(c);
  expect(recoveryTarget([a, c], [a, b, c], c, false, history)).toBe(b);
  expect(recoveryTarget([a, b, c], [a], c, false, history)).toBe(a);
  expect(recoveryTarget([a], [], a, false, history)).toBeUndefined();
});
test('filter uses midpoint for audio and manuscript order for pending units, never history', () => {
  const history = new Map<string, string>();
  expect(recoveryTarget([a, b, c], [a, c], b, true, history)).toBe(a);
  const d = target('d', 0, 0, false);
  expect(recoveryTarget([a, b, c, d], [a, c], d, true, history)).toBe(c);
  expect(recoveryTarget([a, c], [a, b, c], c, true, history)).toBeUndefined();
  expect(history.size).toBe(0);
});
test('split, undo, redo land on the new right, original, right respectively', () => {
  const history = new Map<string, string>();
  const left = target('left', 0, 1),
    right = target('r', 1, 2);
  expect(recoveryTarget([a, b], [left, right, b], a, false, history)).toBe(right);
  expect(recoveryTarget([left, right, b], [a, b], right, false, history)).toBe(a);
  expect(recoveryTarget([a, b], [left, right, b], a, false, history)).toBe(right);
});
test.each([a, b])('merge restores the original side when undone', (from) => {
  const history = new Map<string, string>();
  const merged = target('a', 0, 4);
  expect(recoveryTarget([a, b, c], [merged, c], from, false, history)).toBe(merged);
  expect(recoveryTarget([merged, c], [a, b, c], merged, false, history)).toBe(from);
});
test('the merged ID can replace both sides, then undo and redo restore the corresponding targets', () => {
  const history = new Map<string, string>();
  const merged = target('joined', 0, 4);
  expect(recoveryTarget([a, b, c], [merged, c], b, false, history)).toBe(merged);
  expect(recoveryTarget([merged, c], [a, b, c], merged, false, history)).toBe(b);
  expect(recoveryTarget([a, b, c], [merged, c], b, false, history)).toBe(merged);
});
