import { expect, test } from 'vitest';
import { neighbor, midpoint, timelineRows, type TimelineTarget } from './desktopTimelineNavigation';
import { buildLayerTree, emptyFold } from './desktopTranscriptionLayerTree';

function target(
  layerId: string,
  id: string,
  startTime: number,
  endTime: number,
  parent?: string,
): TimelineTarget {
  return {
    layerId,
    unitId: id,
    unit: { id, startTime, endTime, text: id },
    parent: parent ?? null,
  };
}
const a = target('source', 'a', 0, 1);
const b = target('source', 'b', 1, 3);
const wide = target('translation', 'long', 0, 8);
test('home, end and arrows stay within the current layer without wrapping', () => {
  const rows = [[a, b], [wide]];
  expect(neighbor(rows, a, 'ArrowRight', 0)).toBe(b);
  expect(neighbor(rows, a, 'ArrowLeft', 0)).toBeUndefined();
  expect(neighbor(rows, b, 'ArrowRight', 0)).toBeUndefined();
  expect(neighbor(rows, b, 'Home', 0)).toBe(a);
  expect(neighbor(rows, a, 'End', 0)).toBe(b);
  expect(neighbor(rows, a, 'ArrowUp', 0)).toBeUndefined();
});
test('a round trip through a longer segment preserves the original anchor', () => {
  const rows = [[a, b], [wide]];
  expect(neighbor(rows, a, 'ArrowDown', midpoint(a))).toBe(wide);
  expect(neighbor(rows, wide, 'ArrowUp', midpoint(a))).toBe(a);
  expect(neighbor(rows, wide, 'ArrowUp', 1)).toBe(b);
  expect(neighbor(rows, wide, 'ArrowUp', 7)).toBe(b);
});
test('shared identities precede parent links, then nearest interval', () => {
  const shared = target('translation', 'a', 0, 1);
  const child = target('translation', 'c', 0, 1, 'a');
  expect(neighbor([[a], [wide, child, shared]], a, 'ArrowDown', 4)).toBe(shared);
  expect(neighbor([[a], [wide, child]], a, 'ArrowDown', 4)).toBe(child);
  expect(neighbor([[a, b], [child]], child, 'ArrowUp', 2)).toBe(a);
});
test('the visible tree skips folded, unavailable point and audio rows but retains pending units', () => {
  const layers = ['main', 'folded', 'point', 'audio', 'pending'].map((id) => ({
    id,
    name: { und: id },
    contentType: id === 'point' ? 'point' : 'transcription',
    modality: id === 'audio' ? 'audio' : 'text',
    tierType: 'time-aligned',
    units: [
      {
        id,
        speakerId: null,
        startMs: id === 'pending' ? null : 0,
        endMs: id === 'pending' ? null : 1000,
        text: id,
      },
    ],
  }));
  const tree = buildLayerTree(layers, [], { ...emptyFold(), rows: ['folded'] });
  const rows = timelineRows(tree, {
    layers,
    layerId: 'main',
    duration: 9,
    units: [a.unit, { ...b.unit, id: 'u', timed: false }, b.unit],
  });
  expect(rows.map((row) => row.map((x) => x.unitId))).toEqual([['a', 'u', 'b'], ['pending']]);
});

test('points use the closest timestamp and retain the original vertical anchor', () => {
  const early = { ...target('points', 'early', 0.2, 0.2), point: true };
  const late = { ...target('points', 'late', 2.6, 2.6), point: true };
  const rows = [
    [a, b],
    [early, late],
  ];
  expect(neighbor(rows, b, 'ArrowDown', midpoint(b))).toBe(late);
  expect(neighbor(rows, late, 'ArrowUp', midpoint(b))).toBe(b);
});
test('untimed paragraphs use document position without fabricated timestamp matches', () => {
  const paragraph = { ...a, position: 2, unit: { ...a.unit, timed: false } };
  const first = { ...wide, position: 1 };
  const second = { ...target('translation', 't', 30, 40), position: 2 };
  expect(neighbor([[paragraph], [first, second]], paragraph, 'ArrowDown', 0)).toBe(second);
});
