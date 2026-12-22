import { describe, expect, it } from 'vitest';
import {
  laneLockRow,
  lanePaintHeight,
  laneSpeakerAt,
  layoutSpeakerLane,
  readLaneModes,
  speakerMenuOrder,
  speakerCardFrame,
  type SpeakerLaneUnit,
} from './desktopSpeakerLanes';

const units: SpeakerLaneUnit[] = [
  { id: 'a1', startTime: 0, endTime: 2, speakerId: 'a' },
  { id: 'b1', startTime: 1, endTime: 3, speakerId: 'b' },
  { id: 'a2', startTime: 4, endTime: 5, speakerId: 'a' },
];

describe('speaker lanes', () => {
  it('keeps a single row and cycles the overlap without using locks', () => {
    const first = layoutSpeakerLane(units, 'single', { b: 1 }, 0);
    expect(first.rowCount).toBe(1);
    expect(first.overlapCount).toBe(1);
    expect(first.cards.get('a1')).toMatchObject({
      row: 0,
      front: true,
      cycle: { index: 1, total: 2 },
    });
    expect(first.cards.get('b1')?.front).toBe(false);
    const next = layoutSpeakerLane(units, 'single', { b: 1 }, 1);
    expect(next.cards.get('b1')?.front).toBe(true);
    expect(next.cards.get('b1')?.cycle).toEqual({ index: 2, total: 2 });
    expect(next.conflictSpeakerIds).toEqual([]);
  });

  it('cycles the same overlap in linked projections without changing another overlap', () => {
    const all = [
      ...units,
      { id: 'c', startTime: 6, endTime: 8, speakerId: 'c' },
      { id: 'd', startTime: 7, endTime: 9, speakerId: 'd' },
    ];
    const initial = layoutSpeakerLane(all, 'single', {});
    const key = initial.cards.get('a1')!.cycleGroupId!;
    expect(initial.cards.get('a1')?.nextUnitId).toBe('b1');
    const cycles = { [key]: 1 };
    const main = layoutSpeakerLane(all, 'single', {}, cycles);
    const linked = layoutSpeakerLane(all, 'single', {}, cycles);
    expect(main.cards.get('b1')?.front).toBe(true);
    expect(linked.cards.get('b1')?.front).toBe(true);
    expect(main.cards.get('c')?.front).toBe(true);
    expect(main.cards.get('c')?.cycle?.index).toBe(1);
  });

  it('cycles a chain so two overlapping cards are never both in front', () => {
    const chain: SpeakerLaneUnit[] = [
      { id: 'a', startTime: 0, endTime: 2, speakerId: 'a' },
      { id: 'b', startTime: 1, endTime: 3, speakerId: 'b' },
      { id: 'c', startTime: 2, endTime: 4, speakerId: 'c' },
    ];
    const fronts = [0, 1, 2].map((step) => {
      const cards = layoutSpeakerLane(chain, 'single', {}, step).cards;
      return [...cards.entries()].filter(([, card]) => card.front).map(([id]) => id);
    });
    expect(fronts).toEqual([['a'], ['b'], ['c']]);
  });

  it('resolves only an unambiguous painted row for drag creation', () => {
    const fixed = layoutSpeakerLane(units, 'one-per-speaker', {});
    expect(laneSpeakerAt(fixed, 4)).toBe('a');
    expect(laneSpeakerAt(fixed, 58)).toBe('b');
    expect(laneSpeakerAt(fixed, 123, 'one-per-speaker', 238)).toBe('b');
    expect(laneSpeakerAt(fixed, 3)).toBeUndefined();
    expect(laneSpeakerAt(fixed, 112)).toBeUndefined();
    expect(laneSpeakerAt(undefined, 58)).toBeUndefined();
    expect(laneSpeakerAt(layoutSpeakerLane(units, 'single', {}), 4, 'single')).toBeUndefined();
    const mixed = layoutSpeakerLane(
      [...units, { id: 'c1', startTime: 6, endTime: 7, speakerId: 'c' }],
      'auto',
      {},
    );
    expect(laneSpeakerAt(mixed, 4)).toBeUndefined();
    expect(laneSpeakerAt(mixed, 58)).toBe('b');
    expect(laneSpeakerAt(layoutSpeakerLane([units[0]!], 'one-per-speaker', {}), 4)).toBe('a');
  });

  it('allocates the saved per-row height to every speaker row', () => {
    expect(lanePaintHeight(119, 3)).toBe(357);
    expect(lanePaintHeight(28, 3)).toBe(84);
    expect(lanePaintHeight(119, 1)).toBeUndefined();
  });

  it('locks only a segment painted on this layer', () => {
    const units = [
      { id: 'here', speakerId: 'a' },
      { id: 'blank', speakerId: null },
    ];
    const cards = new Map([['here', { row: 2 }]]);
    expect(laneLockRow(units, 'here', cards)).toEqual({ speakerId: 'a', row: 2 });
    expect(laneLockRow(units, 'other-layer', cards)).toBeNull();
    expect(laneLockRow(units, 'blank', cards)).toBeNull();
    expect(laneLockRow(units, null, cards)).toBeNull();
    expect(laneLockRow(units, 'here', new Map())).toBeNull();
  });

  it('splits only the overlap in auto and reserves a row per speaker otherwise', () => {
    const auto = layoutSpeakerLane(units, 'auto', {});
    expect(auto.cards.get('a1')?.row).not.toBe(auto.cards.get('b1')?.row);
    expect(auto.cards.get('a2')?.row).toBe(auto.cards.get('a1')?.row);
    const fixed = layoutSpeakerLane(
      [
        { id: 'a1', startTime: 0, endTime: 1, speakerId: 'a' },
        { id: 'b1', startTime: 2, endTime: 3, speakerId: 'b' },
      ],
      'one-per-speaker',
      {},
    );
    expect(fixed.rowCount).toBe(2);
    expect(fixed.cards.get('a1')?.row).not.toBe(fixed.cards.get('b1')?.row);
  });

  it('reports the speaker whose locked row is already taken', () => {
    const laid = layoutSpeakerLane(units, 'auto', { b: 0 });
    expect(laid.conflictSpeakerIds).toContain('b');
  });

  it('lists the three latest speakers, then the rest by name', () => {
    const speakers = [
      { id: 'a', name: '阿达' },
      { id: 'b', name: '白玛' },
      { id: 'c', name: '才让' },
      { id: 'd', name: '达瓦' },
    ];
    const ordered = speakerMenuOrder(speakers, [
      { speakerId: 'c', updatedAt: '2026-01-01T00:00:00.000Z' },
      { speakerId: 'a', updatedAt: '2026-01-03T00:00:00.000Z' },
      { speakerId: 'b', updatedAt: '2026-01-02T00:00:00.000Z' },
      { speakerId: 'a', updatedAt: '2026-01-04T00:00:00.000Z' },
    ]);
    expect(ordered.recent.map((speaker) => speaker.id)).toEqual(['a', 'b', 'c']);
    expect(ordered.rest.map((speaker) => speaker.name)).toEqual(['达瓦']);
  });

  it('ignores a stored mode that is not one of the three', () => {
    expect(readLaneModes('{"tx":"auto","other":"multi-locked"}')).toEqual({ tx: 'auto' });
  });
});

it('expands only the chosen group and restores the same front when collapsed', () => {
  const all = [
    ...units,
    { id: 'c', startTime: 6, endTime: 8, speakerId: 'c' },
    { id: 'd', startTime: 7, endTime: 9, speakerId: 'd' },
  ];
  const key = layoutSpeakerLane(all, 'single', {}).cards.get('a1')!.cycleGroupId!;
  const cycles = { [key]: 1 };
  const expanded = layoutSpeakerLane(all, 'single', {}, cycles, [key]);
  expect(expanded.rowCount).toBe(2);
  expect(expanded.cards.get('b1')).toMatchObject({ row: 0, front: true, windowExpanded: true });
  expect(expanded.cards.get('a1')).toMatchObject({ row: 1, front: true });
  expect(speakerCardFrame(expanded, 'a1')?.visibility).toBe('visible');
  expect(expanded.cards.get('a2')?.row).toBe(0);
  expect(expanded.cards.get('c')).toMatchObject({ row: 0, front: true });
  expect(expanded.cards.get('d')?.front).toBe(false);
  const collapsed = layoutSpeakerLane(all, 'single', {}, cycles, []);
  expect(collapsed.rowCount).toBe(1);
  expect(collapsed.cards.get('b1')?.front).toBe(true);
  expect(collapsed.cards.get('b1')?.cycle?.index).toBe(2);
  expect(speakerCardFrame(collapsed, 'a1')?.visibility).toBe('hidden');
  expect(speakerCardFrame(collapsed, 'b1')?.visibility).toBe('visible');
  expect(layoutSpeakerLane(all, 'auto', {}, cycles, [key])).toEqual(
    layoutSpeakerLane(all, 'auto', {}, cycles),
  );
});

it('keeps disjoint single-row cards consistent with the general path, including touching edges', () => {
  const row = Array.from({ length: 50 }, (_, i) => ({
    id: String(i),
    startTime: i,
    endTime: i + 1,
    speakerId: i % 2 ? 'b' : null,
  }));
  const fast = layoutSpeakerLane(row, 'single', {});
  expect(fast).toEqual(layoutSpeakerLane([...row].reverse(), 'single', {}));
  expect(fast.cards.size).toBe(50);
  const crossing = layoutSpeakerLane(
    [...row, { id: 'long', startTime: 0, endTime: 50, speakerId: 'a' }],
    'single',
    {},
  );
  expect(crossing.overlapCount).toBeGreaterThan(0);
  expect(crossing.cards.get('long')?.cycle).not.toBeNull();
});
