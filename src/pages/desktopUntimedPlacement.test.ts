import { groupUntimedUnits } from './desktopUntimedGroups';
vi.mock('../ai/config/featureFlags', () => ({
  featureFlags: { desktopTranscriptionUntimedEnabled: true },
}));
import { describe, expect, it, vi } from 'vitest';
import { textSplitPlan } from './desktopTranscriptionSplitContext';
import { layerPlaybackUnits } from './desktopTranscriptionSpeakerFilter';
import { characterSlices, placeSegments } from './desktopUntimedPlacement';

describe('placeSegments', () => {
  it('keeps stored times and shares the gap by character count', () => {
    const placed = placeSegments(
      [
        { id: 'a', sortOrder: 0, startMs: 0, endMs: 1000, text: 'aa' },
        { id: 'b', sortOrder: 1, startMs: null, endMs: null, text: 'abcd' },
        { id: 'c', sortOrder: 2, startMs: null, endMs: null, text: 'ab' },
        { id: 'd', sortOrder: 3, startMs: 4000, endMs: 5000, text: 'z' },
      ],
      8000,
    );
    expect(placed).toEqual([
      { id: 'a', startTime: 0, endTime: 1, timed: true },
      { id: 'b', startTime: 1, endTime: 3, timed: false },
      { id: 'c', startTime: 3, endTime: 4, timed: false },
      { id: 'd', startTime: 4, endTime: 5, timed: true },
    ]);
  });

  it('lays a manuscript with no recording out by character count', () => {
    const placed = placeSegments(
      [
        { id: 'b', sortOrder: 1, startMs: null, endMs: null, text: 'a' },
        { id: 'a', sortOrder: 0, startMs: null, endMs: null, text: 'ab' },
      ],
      null,
    );
    expect(placed).toEqual([
      { id: 'a', startTime: 0, endTime: 3.5, timed: false },
      { id: 'b', startTime: 3.5, endTime: 7, timed: false },
    ]);
  });

  it('groups a zero gap without moving timed neighbors or inventing display milliseconds', () => {
    const placed = placeSegments(
      [
        { id: 'a', sortOrder: 0, startMs: 0, endMs: 1000, text: 'aa' },
        { id: 'b', sortOrder: 1, startMs: null, endMs: null, text: 'a' },
        { id: 'c', sortOrder: 2, startMs: 1000, endMs: 2000, text: 'bb' },
      ],
      2000,
    );
    expect(placed[0]).toEqual({ id: 'a', startTime: 0, endTime: 1, timed: true });
    expect(placed[1]).toEqual({
      id: 'b',
      startTime: 1,
      endTime: 1,
      timed: false,
      pendingGroup: 'b',
    });
    expect(placed[2]).toEqual({ id: 'c', startTime: 1, endTime: 2, timed: true });
  });
});

describe('characterSlices', () => {
  it('splits leftover milliseconds toward the larger fraction', () => {
    expect(characterSlices([1, 1], 3)).toEqual([2, 1]);
  });
});

it('keeps every narrow-gap segment positive and inside the gap', () => {
  expect(characterSlices([100, 1], 2)).toEqual([1, 1]);
  const rows = [
    { id: 'a', sortOrder: 0, startMs: 0, endMs: 1000, text: 'a' },
    { id: 'b', sortOrder: 1, startMs: null, endMs: null, text: 'b'.repeat(100) },
    { id: 'c', sortOrder: 2, startMs: null, endMs: null, text: 'c' },
    { id: 'd', sortOrder: 3, startMs: 1002, endMs: 2000, text: 'd' },
  ];
  expect(placeSegments(rows, 2000).slice(1, 3)).toEqual([
    { id: 'b', startTime: 1, endTime: 1.001, timed: false },
    { id: 'c', startTime: 1.001, endTime: 1.002, timed: false },
  ]);
  expect(rows[1]?.startMs).toBeNull();
});

it('uses UTF-16 caret offsets without cutting a surrogate pair', () => {
  expect(textSplitPlan({ source: '𠀀甲', caretIndex: 2, textLayerId: 'tx' })).toMatchObject({
    ok: true,
    cutIndex: 2,
  });
  expect(textSplitPlan({ source: '𠀀甲', caretIndex: 1, textLayerId: 'tx' })).toEqual({
    ok: false,
    reason: 'caret',
  });
  expect(textSplitPlan({ source: '𠀀甲', caretIndex: 3, textLayerId: 'tx' })).toEqual({
    ok: false,
    reason: 'caret',
  });
});

it.each([false, true])('aligns associated text to host spans (hasAudio=%s)', (hasAudio) => {
  const host = {
    tierType: 'time-aligned',
    units: [
      { id: 'a', sortOrder: 0, startMs: 0, endMs: 1000, text: 'aa' },
      { id: 'b', sortOrder: 1, startMs: null, endMs: null, text: 'bb' },
      { id: 'c', sortOrder: 2, startMs: 4000, endMs: 5000, text: 'c' },
    ],
  };
  const linked = {
    tierType: 'symbolic-association',
    units: host.units.map((unit) => ({ ...unit, text: 'translation'.repeat(20) })),
  };
  const placement = { hasAudio, playbackSeconds: 8 };
  const original = layerPlaybackUnits(host.units, [linked, host], placement);
  const translated = layerPlaybackUnits(linked.units, [linked, host], placement);
  expect(
    translated.map(({ startTime, endTime, timed }) => ({ startTime, endTime, timed })),
  ).toEqual(original.map(({ startTime, endTime, timed }) => ({ startTime, endTime, timed })));
  expect(translated[1]?.text).toBe('translation'.repeat(20));
});

it('1b7 preserves timed geometry and editability after unlinking media', () => {
  expect(
    placeSegments(
      [
        { id: 'a', sortOrder: 0, startMs: 2000, endMs: 3000, text: 'a' },
        { id: 'b', sortOrder: 1, startMs: null, endMs: null, text: 'bbb' },
        { id: 'c', sortOrder: 2, startMs: 5000, endMs: 6000, text: 'c' },
      ],
      null,
    ),
  ).toEqual([
    { id: 'a', startTime: 2, endTime: 3, timed: true },
    { id: 'b', startTime: 3, endTime: 5, timed: false },
    { id: 'c', startTime: 5, endTime: 6, timed: true },
  ]);
});

it('1b7 packs narrow media-bound rows without aligned anchors, while a pure text axis remains individual cards', () => {
  const rows = [0, 1, 2].map((i) => ({
    id: String(i),
    text: 'text',
    startTime: i / 100,
    endTime: (i + 1) / 100,
    timed: false,
  }));
  expect(groupUntimedUnits(rows, 100, false)).toEqual([]);
  expect(groupUntimedUnits(rows, 100, true)).toEqual([{ id: '0', units: rows, startTime: 0 }]);
});

it('retains speaker identity in text and media display units without timing the paragraph', () => {
  const units = [
    {
      id: 'untimed-speaker',
      sortOrder: 0,
      startMs: null,
      endMs: null,
      text: 'hello',
      speakerId: 'speaker',
    },
  ];
  for (const hasAudio of [false, true]) {
    expect(layerPlaybackUnits(units, [], { hasAudio, playbackSeconds: 10 })[0]).toMatchObject({
      speakerId: 'speaker',
      startMs: null,
      endMs: null,
      timed: false,
    });
  }
});
