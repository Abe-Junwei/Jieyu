import { expect, test } from 'vitest';
import { pageNeighbor } from './desktopTimelinePaging';
import type { TimelineTarget } from './desktopTimelineNavigation';

const row = [0, 2, 3, 5, 12, 60].map((startTime, i): TimelineTarget => ({
  layerId: 'source',
  unitId: String(i),
  unit: { id: String(i), text: '', startTime, endTime: startTime + 1 },
}));
const start = (card: TimelineTarget) => card.unit.startTime;
test('one viewport from the current start, nearest in either direction with forward progress', () => {
  const jump = (index: number, d: -1 | 1, span: number) =>
    pageNeighbor(row, row[index]!, d, span, start);
  expect(jump(0, 1, 5)).toBe(row[3]);
  expect(jump(3, -1, 5)).toBe(row[0]);
  expect(jump(0, 1, 2.5)).toBe(row[2]);
  expect(jump(3, -1, 2.5)).toBe(row[1]);
  expect(jump(0, 1, 0.2)).toBe(row[1]);
  expect(jump(4, 1, 2)).toBe(row[5]);
  expect(jump(3, -1, 500)).toBe(row[0]);
  expect(jump(5, 1, 5)).toBeUndefined();
  expect(jump(0, -1, 5)).toBeUndefined();
});
test('untimed positions do not invent timestamps or hide trailing paragraphs', () => {
  const at = (c: TimelineTarget) => [0, undefined, 120, 350, 610, undefined][Number(c.unitId)];
  expect(pageNeighbor(row, row[0]!, 1, 380, at)).toBe(row[3]);
  expect(pageNeighbor(row, row[4]!, 1, 500, at)).toBe(row[5]);
  expect(pageNeighbor(row, row[1]!, -1, 500, at)).toBe(row[0]);
  expect(pageNeighbor(row, row[3]!, 1, Infinity, at)).toBe(row[4]);
});
