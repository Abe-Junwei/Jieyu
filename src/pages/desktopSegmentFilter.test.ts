import { featureFlags } from '../ai/config/featureFlags';
import { expect, it } from 'vitest';
import {
  filterSegments,
  projectSegmentTracks,
  recipientSegmentCounts,
  speakerSegmentCounts,
  textMatchExcerpt,
  textMatchRanges,
  visibleSegmentLayerIds,
  type SegmentFilterInput,
  type SegmentFilterUnit,
} from './desktopSegmentFilter';

const layers = [
  { id: 'main', name: '转写', sortOrder: 0, hostLayerId: null },
  { id: 'zh', name: '汉语', sortOrder: 1, hostLayerId: 'main' },
  { id: 'ipa', name: '国际音标', sortOrder: 2, hostLayerId: null },
];

function unit(
  patch: Partial<SegmentFilterUnit> & Pick<SegmentFilterUnit, 'id' | 'text'>,
): SegmentFilterUnit {
  return {
    ownerLayerId: 'main',
    textLayerId: 'main',
    speakerId: null,
    textId: null,
    selfCertainty: null,
    sortOrder: 0,
    startMs: 0,
    endMs: 1000,
    ...patch,
  };
}

function run(patch: Partial<SegmentFilterInput> = {}) {
  const input: SegmentFilterInput = {
    mainLayerId: 'main',
    layers,
    units: [],
    notes: [],
    criteria: { layers: null, query: '', speakers: null, certainty: null, notes: null },
    ...patch,
  };
  return filterSegments(input);
}

it('folds Greek sigma the same way on the text and the query', () => {
  expect(textMatchRanges('ΟΣ', 'ος')).toEqual([[0, 2]]);
  expect(textMatchRanges('ΟΣ', 'ΟΣ')).toEqual([[0, 2]]);
  expect(textMatchRanges('ος', 'ΟΣ')).toEqual([[0, 2]]);
});

it('returns original ranges when a ligature before the hit expands under NFKC', () => {
  const text = 'ﬃ老人';
  const ranges = textMatchRanges(text, '老人');
  expect(ranges).toEqual([[1, 3]]);
  expect(text.slice(1, 3)).toBe('老人');
  expect(textMatchExcerpt(text, ranges[0]!, 0)).toBe('…老人');
});

it('matches a length-changing prefix without using the normalized index', () => {
  const text = 'ﬃka';
  const ranges = textMatchRanges(text, 'ka');
  expect(ranges).toEqual([[1, 3]]);
  expect(text.slice(ranges[0]![0], ranges[0]![1])).toBe('ka');
});

it('matches a combining acute and a precomposed acute in either direction', () => {
  const combining = 'e\u0301';
  const composed = '\u00e9';
  expect(textMatchRanges(combining, composed)).toEqual([[0, combining.length]]);
  expect(combining.slice(0, combining.length)).toBe(combining);
  expect(textMatchRanges(composed, combining)).toEqual([[0, composed.length]]);
  expect(composed.slice(0, composed.length)).toBe(composed);
});

it('matches fullwidth letters against a lowercase query', () => {
  const text = 'ＫＡ';
  expect(textMatchRanges(text, 'ka')).toEqual([[0, 2]]);
  expect(text.slice(0, 2)).toBe(text);
});

it('lists only the independent layer when the hit is not on the main layer', () => {
  const result = run({
    units: [
      unit({ id: 'host', text: 'hello' }),
      unit({ id: 'host', textLayerId: 'zh', text: '你好', textId: 'zh-host' }),
      unit({ id: 'sound', ownerLayerId: 'ipa', textLayerId: 'ipa', text: 'ŋa', sortOrder: 1 }),
    ],
    criteria: { layers: null, query: 'ŋa', speakers: null, certainty: null, notes: null },
  });
  expect(result.groups.map((group) => group.rootLayerId)).toEqual(['ipa']);
  expect(result.groups[0]).toMatchObject({ showHeader: true, count: 1 });
  expect(result.groups[0]?.rows.map((row) => row.unitId)).toEqual(['sound']);
  expect(result).toMatchObject({
    hitCount: 1,
    totalCount: 2,
    showRatio: true,
    matchedUnitIds: ['sound'],
  });
});

it('groups a main hit and an independent hit, and keeps the translation on a summary line', () => {
  const result = run({
    units: [
      unit({ id: 'host', text: 'ŋa' }),
      unit({
        id: 'host',
        textLayerId: 'zh',
        text: '一二三四五六七八九ŋa一二三四五六七八九',
        textId: 'zh-host',
      }),
      unit({ id: 'sound', ownerLayerId: 'ipa', textLayerId: 'ipa', text: 'ŋa', sortOrder: 1 }),
    ],
    criteria: { layers: null, query: 'ŋa', speakers: null, certainty: null, notes: null },
  });
  expect(result.groups.map((group) => [group.rootLayerId, group.showHeader, group.count])).toEqual([
    ['main', true, 1],
    ['ipa', true, 1],
  ]);
  const main = result.groups[0]?.rows[0];
  expect(main?.body).toBe('ŋa');
  expect(main?.bodyRanges).toEqual([[0, 2]]);
  expect(main?.summaries[0]?.text.slice(9, 11)).toBe('ŋa');
  expect(main?.summaries[0]?.excerpt.startsWith('…')).toBe(true);
  expect(main?.summaries[0]?.excerpt.endsWith('…')).toBe(true);
  expect(main?.summaries).toEqual([
    expect.objectContaining({
      layerName: '汉语',
      ranges: [[9, 11]],
    }),
  ]);
  expect(result).toMatchObject({ hitCount: 2, totalCount: 2, titleCount: 2 });
});

it('shows the main list unchanged when no criterion is set', () => {
  const result = run({
    units: [
      unit({ id: 'host', text: 'hello', sortOrder: 1 }),
      unit({ id: 'earlier', text: 'first', sortOrder: 0 }),
      unit({ id: 'sound', ownerLayerId: 'ipa', textLayerId: 'ipa', text: 'ŋa' }),
    ],
  });
  expect(result.active).toBe(false);
  expect(result.showRatio).toBe(false);
  expect(result.titleCount).toBe(2);
  expect(result.shownUnitIds).toBeNull();
  expect(result.groups).toEqual([
    expect.objectContaining({
      showHeader: false,
      rows: [
        expect.objectContaining({ unitId: 'earlier' }),
        expect.objectContaining({ unitId: 'host' }),
      ],
    }),
  ]);
});

it('treats choices inside one criterion as OR and criteria as AND', () => {
  const units = [
    unit({ id: 'ada', text: 'ŋa', speakerId: 'ada', selfCertainty: 'certain' }),
    unit({ id: 'bo', text: 'ŋa', speakerId: 'bo', selfCertainty: 'uncertain', sortOrder: 1 }),
    unit({ id: 'bare', text: 'other', speakerId: 'ada', sortOrder: 2 }),
  ];
  const speakers = run({
    units,
    criteria: { layers: null, query: 'ŋa', speakers: ['ada', 'bo'], certainty: null, notes: null },
  });
  expect(speakers.matchedUnitIds).toEqual(['ada', 'bo']);
  const both = run({
    units,
    criteria: {
      layers: null,
      query: 'ŋa',
      speakers: ['ada'],
      certainty: ['uncertain'],
      notes: null,
    },
  });
  expect(both.matchedUnitIds).toEqual([]);
});

it('accepts certainty and notes from any selected layer of the same segment', () => {
  const units = [
    unit({ id: 'host', text: 'ŋa', selfCertainty: 'certain' }),
    unit({
      id: 'host',
      textLayerId: 'zh',
      text: '老人',
      textId: 'zh-host',
      selfCertainty: 'not_understood',
    }),
  ];
  const certainty = run({
    units,
    criteria: {
      layers: null,
      query: '',
      speakers: null,
      certainty: ['not_understood'],
      notes: null,
    },
  });
  expect(certainty.matchedUnitIds).toEqual(['host']);
  const absent = run({
    units,
    notes: [{ anchorKind: 'unit_text', unitId: 'host', unitTextId: 'zh-host' }],
    criteria: { layers: null, query: '', speakers: null, certainty: null, notes: ['absent'] },
  });
  expect(absent.matchedUnitIds).toEqual([]);
  const present = run({
    units,
    notes: [
      { anchorKind: 'unit', unitId: 'host', unitTextId: null },
      { anchorKind: 'unit_text', unitId: 'sound', unitTextId: 'ipa-text', attachment: 'detached' },
    ],
    criteria: { layers: ['ipa'], query: '', speakers: null, certainty: null, notes: ['present'] },
  });
  expect(present.matchedUnitIds).toEqual([]);
  const ipaNote = run({
    units: [
      unit({
        id: 'sound',
        ownerLayerId: 'ipa',
        textLayerId: 'ipa',
        text: 'ŋa',
        textId: 'ipa-text',
      }),
    ],
    notes: [{ anchorKind: 'unit_text', unitId: 'sound', unitTextId: 'ipa-text' }],
    criteria: { layers: ['ipa'], query: '', speakers: null, certainty: null, notes: ['present'] },
  });
  expect(ipaNote.groups.map((group) => group.rootLayerId)).toEqual(['ipa']);
  expect(ipaNote.matchedUnitIds).toEqual(['sound']);
});

it('does not reveal a segment that starts matching after the snapshot', () => {
  const result = run({
    units: [
      unit({ id: 'a', text: 'one', speakerId: 'ada' }),
      unit({ id: 'b', text: 'two', speakerId: 'ada', sortOrder: 1 }),
    ],
    criteria: { layers: null, query: '', speakers: ['ada'], certainty: null, notes: null },
    snapshot: ['a'],
  });
  expect(result.shownUnitIds).toEqual(['a']);
  expect(result.matchedUnitIds).toEqual(['a']);
  expect(result.staleUnitIds).toEqual([]);
  expect(result.hitCount).toBe(1);
  expect(result.groups.flatMap((group) => group.rows.map((row) => row.unitId))).toEqual(['a']);
});

it('keeps a snapshotted segment visible after it stops matching', () => {
  const result = run({
    units: [unit({ id: 'host', text: 'hello', speakerId: 'ada' })],
    criteria: { layers: null, query: '', speakers: ['bo'], certainty: null, notes: null },
    snapshot: ['host'],
  });
  expect(result.matchedUnitIds).toEqual([]);
  expect(result.staleUnitIds).toEqual(['host']);
  expect(result.shownUnitIds).toEqual(['host']);
  expect(result.groups[0]?.rows[0]).toMatchObject({ unitId: 'host', stale: true });
  expect(result.hitCount).toBe(0);
});

it('projects one unit id across associated layers and empties a segmentation with no hit', () => {
  const projected = projectSegmentTracks(
    [
      { id: 'main', units: [{ id: 'host' }, { id: 'other' }], points: [{ id: 'p' }] },
      { id: 'zh', units: [{ id: 'host' }, { id: 'other' }] },
      { id: 'ipa', units: [{ id: 'sound' }] },
    ],
    new Set(['host']),
    visibleSegmentLayerIds({ layers, criteriaLayers: null }),
  );
  expect(projected.map((layer) => layer.id)).toEqual(['main', 'zh', 'ipa']);
  expect(projected[0]?.units.map((unit) => unit.id)).toEqual(['host']);
  expect(projected[0]).toMatchObject({ points: [{ id: 'p' }] });
  expect(projected[1]?.units.map((unit) => unit.id)).toEqual(['host']);
  expect(projected[2]?.units).toEqual([]);
});

it('drops every other track when one independent layer is selected', () => {
  const projected = projectSegmentTracks(
    [
      { id: 'main', units: [{ id: 'host' }] },
      { id: 'zh', units: [{ id: 'host' }] },
      { id: 'ipa', units: [{ id: 'sound' }] },
    ],
    new Set(['sound']),
    visibleSegmentLayerIds({ layers, criteriaLayers: ['ipa'] }),
  );
  expect(projected.map((layer) => layer.id)).toEqual(['ipa']);
  expect(projected[0]?.units.map((unit) => unit.id)).toEqual(['sound']);
});

it('counts a unit once when a dependent layer repeats it', () => {
  const counts = speakerSegmentCounts({
    layers: [
      ...layers,
      { id: 'point', name: '点', sortOrder: 3, hostLayerId: null, contentType: 'point' },
    ],
    units: [
      unit({ id: 'host', text: '老人', speakerId: 'ada' }),
      unit({ id: 'host', text: '老人', speakerId: 'ada', textLayerId: 'zh', ownerLayerId: 'main' }),
      unit({ id: 'sound', text: 'ŋa', speakerId: 'ada', ownerLayerId: 'ipa', textLayerId: 'ipa' }),
      unit({ id: 'bare', text: '', speakerId: null }),
      unit({
        id: 'mark',
        text: '',
        speakerId: 'ada',
        ownerLayerId: 'point',
        textLayerId: 'point',
      }),
    ],
  });
  expect(counts.get('ada')).toBe(2);
  expect(counts.get(null)).toBe(1);
});

it('keeps default main rows while previewing associated translations and text notes', () => {
  const units = [
    unit({ id: 'host', text: 'hello' }),
    unit({
      id: 'host',
      textLayerId: 'zh',
      text: '你好',
      textId: 'zh-host',
      selfCertainty: 'certain',
    }),
    unit({ id: 'other', ownerLayerId: 'ipa', textLayerId: 'ipa', text: 'ŋa' }),
  ];
  const result = run({
    units,
    notes: [{ anchorKind: 'unit_text', unitId: 'host', unitTextId: 'zh-host', text: '译文备注' }],
  });
  expect(result.showRatio).toBe(false);
  expect(result.titleCount).toBe(1);
  const row = result.groups.flatMap((group) => group.rows)[0]!;
  expect(row.body).toBe('hello');
  expect(row.summaries).toEqual([]);
  expect(row.preview.map((layer) => [layer.layerId, layer.text, layer.certainty])).toEqual([
    ['main', 'hello', null],
    ['zh', '你好', 'certain'],
  ]);
  expect(row.noteTexts).toEqual(['译文备注']);
  const narrowed = run({
    units,
    criteria: { layers: ['main'], query: '', speakers: null, certainty: null, notes: null },
  });
  expect(narrowed.groups[0]?.rows[0]?.preview.map((layer) => layer.layerId)).toEqual(['main']);
});

it('counts each addressed segment once and intersects the two roles', () => {
  const first = unit({
    id: '1',
    text: 'a',
    speakerId: 'ada',
    recipientIds: ['b', 'c', 'b'],
    parentUnitId: 'parent',
  });
  const units = [
    first,
    { ...first, textLayerId: 'zh' },
    unit({ id: '2', text: 'b', recipientIds: ['b'] }),
    unit({ id: '3', text: '', audience: 'everyone' }),
    unit({ id: '4', text: '', audience: 'unknown' }),
    unit({ id: '5', text: '' }),
  ];
  const counts = recipientSegmentCounts({ layers, units });
  expect(counts).toEqual(
    new Map<string | null, number>([
      ['b', 2],
      ['c', 1],
      ['@everyone', 1],
      ['@unknown', 1],
      [null, 1],
    ]),
  );
  const by = (recipients: (string | null)[], speakers: string[] | null = null) =>
    run({
      units,
      criteria: { layers: null, query: '', speakers, recipients, certainty: null, notes: null },
    });
  expect(by(['b', 'c']).matchedUnitIds).toEqual(['1', '2']);
  const result = by(['b', 'c'], ['ada']);
  expect(result.hitCount).toBe(1);
  expect(result.groups[0]?.rows[0]).toMatchObject({
    unitId: '1',
    recipientIds: first.recipientIds,
    parentUnitId: 'parent',
  });
  expect(by(['@everyone']).matchedUnitIds).toEqual(['3']);
  expect(by(['@unknown']).matchedUnitIds).toEqual(['4']);
  expect(by([null]).matchedUnitIds).toEqual(['5']);
});

it('counts roots only for interlocutors and preserves the entire visible write scope', () => {
  const before = featureFlags.desktopInterlocutorsEnabled;
  try {
    const root = unit({ id: 'a', text: 'root', speakerId: 'ada', recipientIds: ['b'] });
    const units = [
      { ...root, id: 'c', parentUnitId: 'b', text: 'child' },
      { ...root, id: 'b', parentUnitId: 'a', text: 'child' },
      root,
      unit({ id: 'other', text: '' }),
    ];
    const criteria = {
      layers: null,
      query: '',
      speakers: ['ada'],
      recipients: ['b'],
      certainty: null,
      notes: null,
    };
    Object.assign(featureFlags, { desktopInterlocutorsEnabled: true });
    expect(speakerSegmentCounts({ layers, units }).get('ada')).toBe(1);
    expect(recipientSegmentCounts({ layers, units }).get('b')).toBe(1);
    const result = run({ units, criteria });
    expect(result).toMatchObject({
      hitCount: 1,
      totalCount: 2,
      titleCount: 1,
      matchedUnitIds: ['a', 'b', 'c'],
      shownUnitIds: ['a', 'b', 'c'],
    });
    expect(result.groups[0]?.count).toBe(1);
    expect(run({ units, criteria: { ...criteria, query: 'child' } })).toMatchObject({
      hitCount: 1,
      shownUnitIds: ['b', 'c'],
    });
    expect(
      run({ units, criteria: { ...criteria, speakers: null, recipients: null, query: 'child' } })
        .hitCount,
    ).toBe(2);
    Object.assign(featureFlags, { desktopInterlocutorsEnabled: false });
    expect(speakerSegmentCounts({ layers, units }).get('ada')).toBe(3);
    expect(run({ units, criteria: { ...criteria, recipients: null } }).hitCount).toBe(3);
  } finally {
    Object.assign(featureFlags, { desktopInterlocutorsEnabled: before });
  }
});
