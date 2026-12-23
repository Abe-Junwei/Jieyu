import { createHash } from 'node:crypto';
import { layerOrder } from './unitUntimedCreate';
import { writeUnitOrder } from './unitOrder';
import { withEditReceipt } from './editReceipts';
import { rememberSessionEdit } from './sessionEdit';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import {
  openDesktopSession,
  closeDesktopSession,
  resetDesktopSessions,
  requireDesktopSession,
} from './projectSession';
import type { Unit } from './units';
import type { Manuscript } from './manuscripts';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-1b7-review-'));
  roots.push(dir);
  writeFileSync(join(dir, 'a.wav'), '');
  const { sessionId } = openDesktopSession(dir, [dir]);
  const call = (method: string, args: unknown = {}) => callDesktopSession(sessionId, method, args);
  const media = call('media.create', {
    relpath: 'a.wav',
    sha256: createHash('sha256').update('').digest('hex'),
    duration: 4,
  }) as {
    id: string;
  };
  const manuscript = call('manuscripts.create', {
    title: { und: 'Review' },
    mediaId: media.id,
  }) as Manuscript;
  const layer = call('layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const make = (
    startMs: number | null,
    endMs: number | null,
    text = 'ab',
    layerId = layer.id,
    parentUnitId?: string,
  ) =>
    call('units.create', {
      layerId,
      startMs,
      endMs,
      text,
      ...(parentUnitId !== undefined ? { parentUnitId } : {}),
    }) as Unit;
  const current = () =>
    (call('manuscripts.list') as Manuscript[]).find((row) => row.id === manuscript.id)!;
  return { dir, sessionId, call, media, manuscript, layer, make, current };
}
it('1b7 rejects text-only splitting of a timed unit without changing data', () => {
  const f = fixture();
  const unit = f.make(0, 1000);
  expect(() => f.call('units.split', { unitId: unit.id, cutIndex: 1, rawInput: 'ab' })).toThrow(
    'timed unit needs a time split',
  );
  expect(f.call('units.get', { id: unit.id })).toEqual(unit);
});
it('1b7 rejects detach while this manuscript has a running task', () => {
  const f = fixture();
  f.call('modelRuns.start', {
    manuscriptId: f.manuscript.id,
    layerId: f.layer.id,
    modelId: 'test',
    modelVersion: '1',
    manifestSha256: 'a'.repeat(64),
    params: {},
    rangeStartMs: 0,
    rangeEndMs: 1000,
  });
  const before = f.current();
  expect(() => f.call('manuscripts.detachMedia', { id: f.manuscript.id })).toThrow(
    'manuscript has a running task',
  );
  expect(f.current()).toEqual(before);
});
it('1b7 advances media lifecycle monotonically on detach undo redo and survives reopen', () => {
  const f = fixture();
  const unit = f.make(0, 1000);
  const initial = f.current().lifecycleGeneration;
  f.call('manuscripts.detachMedia', { id: f.manuscript.id });
  expect(f.current().lifecycleGeneration).toBe(initial + 1);
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.current()).toMatchObject({ mediaId: f.media.id, lifecycleGeneration: initial + 2 });
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  expect(f.current()).toMatchObject({ mediaId: null, lifecycleGeneration: initial + 3 });
  closeDesktopSession(f.sessionId);
  const again = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(again.sessionId, 'units.get', { id: unit.id })).toEqual(unit);
  expect(
    (callDesktopSession(again.sessionId, 'manuscripts.list', {}) as Manuscript[])[0],
  ).toMatchObject({ mediaId: null, lifecycleGeneration: initial + 3 });
});
it('1b7 refuses media undo when retained points exceed recording bounds', () => {
  const f = fixture();
  const pt = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'pt',
    name: { und: 'Points' },
    tierType: 'time-aligned',
    contentType: 'point',
  }) as { id: string };
  const point = f.call('points.create', { layerId: pt.id, timeMs: 1000, label: 'keep' }) as {
    id: string;
  };
  f.call('manuscripts.detachMedia', { id: f.manuscript.id });
  f.call('points.move', { id: point.id, timeMs: 9000 });
  f.call('units.dropUndo', { manuscriptId: f.manuscript.id });
  expect(() => f.call('units.undo', { manuscriptId: f.manuscript.id })).toThrow('media bounds');
  expect(f.current().mediaId).toBeNull();
  expect(f.call('points.get', { id: point.id })).toMatchObject({ timeMs: 9000 });
});
it('1b7 previews and clears every descendant time in mixed merge and restores in one undo', () => {
  const f = fixture();
  const left = f.make(0, 2000);
  const right = f.make(null, null);
  const childLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'children',
    name: { und: 'Children' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  }) as { id: string };
  const child = f.make(100, 1800, 'child', childLayer.id, left.id);
  const grandLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'grandchildren',
    name: { und: 'Grandchildren' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const grand = f.make(200, 500, 'grand', grandLayer.id, child.id);
  const preview = f.call('units.mergePreview', { keepId: left.id, removeId: right.id }) as {
    baseline: string;
    droppedTimes: { unitId: string }[];
  };
  expect(preview.droppedTimes.map((row) => row.unitId).sort()).toEqual(
    [left.id, child.id, grand.id].sort(),
  );
  f.call('units.merge', { keepId: left.id, removeId: right.id, baseline: preview.baseline });
  for (const unit of [child, grand])
    expect(f.call('units.get', { id: unit.id })).toMatchObject({
      startMs: null,
      endMs: null,
      text: unit.text,
    });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  for (const unit of [left, right, child, grand])
    expect(f.call('units.get', { id: unit.id })).toMatchObject({
      startMs: unit.startMs,
      endMs: unit.endMs,
      parentUnitId: unit.parentUnitId,
      text: unit.text,
    });
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  for (const unit of [child, grand])
    expect(f.call('units.get', { id: unit.id })).toMatchObject({ startMs: null, endMs: null });
});
it('1b7 assignment enforces parent bounds before persistence', () => {
  const f = fixture();
  const parent = f.make(1000, 2000);
  const child = f.make(null, null, 'child', f.layer.id, parent.id);
  expect(() =>
    f.call('units.assignTime', { unitId: child.id, startMs: 2100, endMs: 2500 }),
  ).toThrow('outside its parent');
  expect(f.call('units.get', { id: child.id })).toMatchObject({ startMs: null, endMs: null });
});

it('1b7 media binding roundtrip keeps finished candidates stale', () => {
  const f = fixture();
  const run = f.call('modelRuns.start', {
    manuscriptId: f.manuscript.id,
    layerId: f.layer.id,
    modelId: 'test',
    modelVersion: '1',
    manifestSha256: 'a'.repeat(64),
    params: {},
    rangeStartMs: 0,
    rangeEndMs: 1000,
  }) as { id: string };
  f.call('modelRuns.finish', { runId: run.id, status: 'ok', chunkCount: 0 });
  f.call('manuscripts.detachMedia', { id: f.manuscript.id });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(() =>
    f.call('modelRuns.preview', {
      runId: run.id,
      candidates: [{ chunkIndex: 0, segmentIndex: 0, mediaStart: 0, mediaEnd: 1 }],
    }),
  ).toThrow('transcription run is stale');
});
it('1b7 rejects a stale detach preview without changing the link', () => {
  const f = fixture();
  const preview = f.call('manuscripts.detachMediaPreview', { id: f.manuscript.id }) as {
    baseline: string;
  };
  f.make(0, 1000);
  expect(() =>
    f.call('manuscripts.detachMedia', { id: f.manuscript.id, baseline: preview.baseline }),
  ).toThrow('preview is stale');
  expect(f.current().mediaId).toBe(f.media.id);
});

it('1b7 splits an untimed parent at an explicit continuous child boundary, undo and redo preserve subtrees', () => {
  const f = fixture();
  const parent = f.make(null, null, 'abcd');
  const childLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'sub',
    name: { und: 'Children' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  }) as { id: string };
  const children = [0, 1, 2].map((i) => f.make(null, null, `child${i}`, childLayer.id, parent.id));
  const grandchild = f.make(null, null, 'grandchild', f.layer.id, children[1]!.id);
  const preview = f.call('units.splitPreview', { unitId: parent.id }) as {
    baseline: string;
    layers: { layerId: string }[];
  };
  expect(() => f.call('units.split', { unitId: parent.id, cutIndex: 2, rawInput: 'abcd' })).toThrow(
    'child boundary',
  );
  const split = f.call('units.split', {
    unitId: parent.id,
    baseline: preview.baseline,
    childSplitIndex: 2,
    cutIndex: 2,
    rawInput: 'abcd',
  }) as { left: Unit; right: Unit };
  expect(split.left).toMatchObject({ text: 'ab', startMs: null, endMs: null });
  expect(split.right).toMatchObject({ text: 'cd', startMs: null, endMs: null });
  for (const [i, child] of children.entries())
    expect(f.call('units.get', { id: child.id })).toMatchObject({
      parentUnitId: i < 2 ? split.left.id : split.right.id,
    });
  expect(f.call('units.get', { id: grandchild.id })).toMatchObject({
    parentUnitId: children[1]!.id,
  });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.call('units.get', { id: parent.id })).toMatchObject({ text: 'abcd' });
  for (const child of children)
    expect(f.call('units.get', { id: child.id })).toMatchObject({ parentUnitId: parent.id });
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  expect(f.call('units.get', { id: split.right.id })).toMatchObject({ text: 'cd' });
  closeDesktopSession(f.sessionId);
  const again = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(again.sessionId, 'units.get', { id: children[2]!.id })).toMatchObject({
    parentUnitId: split.right.id,
  });
});

it('1b7 batches after the structural last selection, retries once, undo and redo preserve IDs and multiline text', () => {
  const f = fixture();
  const first = f.make(null, null, 'first');
  const second = f.make(null, null, 'second');
  const last = f.make(null, null, 'last');
  const target = { layerId: f.layer.id, afterIds: [second.id, first.id] };
  const preview = f.call('units.untimedInsertPreview', target) as { baseline: string };
  const input = {
    ...target,
    texts: ['one\nline', 'two'],
    baseline: preview.baseline,
    operationId: 'batch-1',
  };
  const created = f.call('units.createUntimed', input) as Unit[];
  expect(f.call('units.createUntimed', input)).toEqual(created);
  const ids = () => (f.call('units.list', { layerId: f.layer.id }) as Unit[]).map((row) => row.id);
  expect(ids()).toEqual([first.id, second.id, ...created.map((row) => row.id), last.id]);
  expect(
    f.call('units.inspectEdit', { operationId: 'batch-1', kind: 'createUntimed', payload: input }),
  ).toMatchObject({ status: 'committed' });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(ids()).toEqual([first.id, second.id, last.id]);
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  expect(ids()).toEqual([first.id, second.id, ...created.map((row) => row.id), last.id]);
  closeDesktopSession(f.sessionId);
  const again = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(again.sessionId, 'units.get', { id: created[0]!.id })).toMatchObject({
    text: 'one\nline',
    startMs: null,
    endMs: null,
  });
});
it('1b7 batch failure rolls back every new unit and rejects a stale insertion preview', () => {
  const f = fixture();
  const preview = f.call('units.untimedInsertPreview', { layerId: f.layer.id }) as {
    baseline: string;
  };
  f.make(null, null, 'later');
  expect(() =>
    f.call('units.createUntimed', {
      layerId: f.layer.id,
      texts: ['a'],
      baseline: preview.baseline,
    }),
  ).toThrow('preview is stale');
  expect(() =>
    f.call('units.createUntimed', {
      layerId: f.layer.id,
      texts: ['a', 'b'],
      parentUnitId: 'missing',
    }),
  ).toThrow();
  expect((f.call('units.list', { layerId: f.layer.id }) as Unit[]).map((row) => row.text)).toEqual([
    'later',
  ]);
});
it('1b7 clears the complete alignment tree with receipt, one undo, redo and reopen', () => {
  const f = fixture();
  const parent = f.make(0, 2000, 'parent');
  const sub = (key: string, hostLayerId: string) =>
    (
      f.call('layers.create', {
        manuscriptId: f.manuscript.id,
        key,
        name: { und: key },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId }],
      }) as { id: string }
    ).id;
  const childLayer = sub('children', f.layer.id);
  const grandLayer = (
    f.call('layers.create', {
      manuscriptId: f.manuscript.id,
      key: 'grand',
      name: { und: 'Grand' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string }
  ).id;
  const child = f.make(100, 500, 'child', childLayer, parent.id);
  const grand = f.make(200, 400, 'grand', grandLayer, child.id);
  const preview = f.call('units.clearAlignmentPreview', { unitId: parent.id }) as {
    baseline: string;
    rows: { id: string }[];
  };
  expect(preview.rows.map((row) => row.id).sort()).toEqual([parent.id, child.id, grand.id].sort());
  const input = { unitId: parent.id, baseline: preview.baseline, operationId: 'clear-1' };
  f.call('units.clearAlignment', input);
  f.call('units.clearAlignment', input);
  for (const row of [parent, child, grand])
    expect(f.call('units.get', { id: row.id })).toMatchObject({
      startMs: null,
      endMs: null,
      text: row.text,
    });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  for (const row of [parent, child, grand])
    expect(f.call('units.get', { id: row.id })).toMatchObject({
      startMs: row.startMs,
      endMs: row.endMs,
    });
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  closeDesktopSession(f.sessionId);
  const again = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(again.sessionId, 'units.get', { id: grand.id })).toMatchObject({
    startMs: null,
    endMs: null,
  });
});
it('1b7 retired paragraph reordering refuses new writes without changing order', () => {
  const f = fixture();
  const a = f.make(null, null, 'a'),
    b = f.make(null, null, 'b');
  const before = f.call('units.list', { layerId: f.layer.id });
  expect(() => f.call('units.reorderPreview', { unitIds: [a.id], afterId: b.id })).toThrow();
  for (const operationId of [undefined, 'removed-order']) {
    expect(() =>
      f.call('units.reorder', {
        unitIds: [a.id],
        afterId: b.id,
        ...(operationId !== undefined ? { operationId } : {}),
      }),
    ).toThrow('paragraph reordering has been removed');
    expect(f.call('units.list', { layerId: f.layer.id })).toEqual(before);
  }
});

it('1b7 prevents detached time-lock bypass and restores source with monotonic history and hidden points', () => {
  const f = fixture();
  const unit = f.make(0, 3000, 'retained');
  const pointLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'pts',
    name: { und: 'Points' },
    tierType: 'time-aligned',
    contentType: 'point',
  }) as { id: string };
  const point = f.call('points.create', {
    layerId: pointLayer.id,
    timeMs: 3500,
    label: 'hidden point',
  }) as { id: string };
  f.call('manuscripts.detachMedia', { id: f.manuscript.id });
  const initial = f.current().lifecycleGeneration;
  writeFileSync(join(f.dir, 'short.wav'), '');
  const short = f.call('media.create', {
    relpath: 'short.wav',
    sha256: createHash('sha256').update('').digest('hex'),
    duration: 3,
  }) as {
    id: string;
  };
  // Detaching cannot bypass a recoverable-time lock. Its own history restores the known source.
  const assetId = assetFor(f.sessionId, short.id);
  const preview = f.call('manuscripts.attachMediaPreview', {
    id: f.manuscript.id,
    assetId,
  }) as { baseline: string };
  expect(preview).toMatchObject({ requiresAlignment: true, recoverableOutside: true });
  expect(() =>
    f.call('manuscripts.attachMedia', {
      id: f.manuscript.id,
      assetId,
      baseline: preview.baseline,
      operationId: 'blocked-detached-source',
    }),
  ).toThrow('locked');
  expect(f.current()).toMatchObject({ mediaId: null, lifecycleGeneration: initial });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.current()).toMatchObject({ mediaId: f.media.id, lifecycleGeneration: initial + 1 });
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  expect(f.current()).toMatchObject({ mediaId: null, lifecycleGeneration: initial + 2 });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.current()).toMatchObject({ mediaId: f.media.id, lifecycleGeneration: initial + 3 });
  expect(f.call('units.get', { id: unit.id })).toMatchObject({ startMs: 0, endMs: 3000 });
  expect(f.call('points.get', { id: point.id })).toMatchObject({ timeMs: 3500 });
  closeDesktopSession(f.sessionId);
  const again = openDesktopSession(f.dir, [f.dir]);
  expect(
    (callDesktopSession(again.sessionId, 'manuscripts.list', {}) as Manuscript[])[0],
  ).toMatchObject({ mediaId: f.media.id, lifecycleGeneration: initial + 3 });
});

it('1b7 Enter saves the entire multiline body and creates one next unit atomically, including undo and retry', () => {
  const f = fixture();
  const unit = f.make(null, null, 'old');
  f.call('units.putTextDraft', {
    unitId: unit.id,
    textLayerId: f.layer.id,
    rawInput: 'new\nbody',
    baseBody: 'old',
  });
  const input = {
    unitId: unit.id,
    textLayerId: f.layer.id,
    text: 'new\nbody',
    baseBody: 'old',
    operationId: 'enter-1',
  };
  const created = f.call('units.saveAndNext', input) as Unit[];
  expect(f.call('units.saveAndNext', input)).toEqual(created);
  expect(f.call('units.get', { id: unit.id })).toMatchObject({
    text: 'new\nbody',
    draftText: null,
  });
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ text: '', startMs: null, endMs: null });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.call('units.get', { id: unit.id })).toMatchObject({
    text: 'old',
    draftText: 'new\nbody',
  });
  expect(f.call('units.get', { id: created[0]!.id })).toBeNull();
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  expect(f.call('units.get', { id: created[0]!.id })).toMatchObject({ text: '' });
  expect(
    f.call('units.saveAndNext', {
      unitId: created[0]!.id,
      textLayerId: f.layer.id,
      text: '',
      baseBody: '',
    }),
  ).toEqual([]);
});

it('1b7 rolls a failed second paragraph back with no receipt and retries the same operation once', () => {
  const f = fixture(),
    db = requireDesktopSession(f.sessionId).db;
  const first = f.make(null, null, 'first');
  db.exec(
    "CREATE TEMP TRIGGER fail_second_paragraph BEFORE INSERT ON unit_texts WHEN NEW.body = 'b' BEGIN SELECT RAISE(ABORT,'injected batch failure'); END",
  );
  const input = {
    layerId: f.layer.id,
    texts: ['a', 'b'],
    afterIds: [first.id],
    operationId: 'fault-batch',
  };
  expect(() => f.call('units.createUntimed', input)).toThrow('injected batch failure');
  expect((f.call('units.list', { layerId: f.layer.id }) as Unit[]).map((row) => row.text)).toEqual([
    'first',
  ]);
  expect(
    f.call('units.inspectEdit', {
      operationId: input.operationId,
      kind: 'createUntimed',
      payload: input,
    }),
  ).toMatchObject({ status: 'not-submitted' });
  db.exec('DROP TRIGGER fail_second_paragraph');
  f.call('units.createUntimed', input);
  f.call('units.createUntimed', input);
  expect((f.call('units.list', { layerId: f.layer.id }) as Unit[]).map((row) => row.text)).toEqual([
    'first',
    'a',
    'b',
  ]);
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.call('units.list', { layerId: f.layer.id })).toEqual([first]);
});
it('1b7 dynamic order parking works above one million and refuses unsafe capacity without writes', () => {
  const f = fixture(),
    db = requireDesktopSession(f.sessionId).db;
  const a = f.make(null, null, 'a'),
    b = f.make(null, null, 'b');
  db.prepare('UPDATE units SET sort_order = sort_order + 1000001 WHERE layer_id = ?').run(
    f.layer.id,
  );
  const before = f.call('units.list', { layerId: f.layer.id });
  const inserted = f.call('units.createUntimed', {
    layerId: f.layer.id,
    afterIds: [a.id],
    texts: ['inserted'],
  }) as Unit[];
  expect((f.call('units.list', { layerId: f.layer.id }) as Unit[]).map((row) => row.id)).toEqual([
    a.id,
    inserted[0]!.id,
    b.id,
  ]);
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.call('units.list', { layerId: f.layer.id })).toEqual(before);
  db.prepare('UPDATE units SET sort_order = ? WHERE id = ?').run(Number.MAX_SAFE_INTEGER, b.id);
  expect(() => f.call('units.createUntimed', { layerId: f.layer.id, texts: ['x'] })).toThrow(
    'capacity exceeded',
  );
  expect((f.call('units.list', { layerId: f.layer.id }) as Unit[]).map((row) => row.id)).toEqual([
    a.id,
    b.id,
  ]);
});

it('1b7 rejects surrogate and endpoint cuts without writes, and forbids cross-manuscript parentage', () => {
  const f = fixture();
  const unit = f.make(null, null, 'a😀b');
  const before = f.call('units.list', { layerId: f.layer.id });
  for (const cutIndex of [0, 2, 4]) {
    expect(() => f.call('units.split', { unitId: unit.id, cutIndex, rawInput: 'a😀b' })).toThrow();
    expect(f.call('units.list', { layerId: f.layer.id })).toEqual(before);
  }
  const other = f.call('manuscripts.createText', { title: { und: 'Other' } }) as Manuscript;
  const foreign = f.call('layers.create', {
    manuscriptId: other.id,
    key: 'other',
    name: { und: 'Other' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  expect(() => f.make(null, null, 'foreign child', foreign.id, unit.id)).toThrow(
    'parent is outside manuscript',
  );
  expect(f.call('units.list', { layerId: foreign.id })).toEqual([]);
});
it('1b7 null units can be segmented for annotation but cannot be used as recording transcription spans', () => {
  const f = fixture();
  const unit = f.make(null, null, 'one two');
  const voice = f.call('recordings.createPair', {
    hostLayerId: f.layer.id,
    kind: 'voice',
    audioName: { und: 'Voice' },
    textName: { und: 'Text' },
  }) as { audioLayerId: string };
  const target = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'target',
    name: { und: 'Target' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  expect(
    f.call('recordings.planTranscription', {
      unitId: unit.id,
      layerId: voice.audioLayerId,
      targetLayerId: f.layer.id,
    }),
  ).toMatchObject({ action: 'write', unitId: unit.id });
  expect(() =>
    f.call('recordings.planTranscription', {
      unitId: unit.id,
      layerId: voice.audioLayerId,
      targetLayerId: target.id,
    }),
  ).toThrow('recording span is missing');
  const words = f.call('analysis.segmentWords', { unitId: unit.id }) as unknown[];
  expect(words.length).toBeGreaterThan(0);
  expect(f.call('units.get', { id: unit.id })).toMatchObject({
    text: 'one two',
    startMs: null,
    endMs: null,
  });
  closeDesktopSession(f.sessionId);
  const again = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(again.sessionId, 'analysis.listWords', { unitId: unit.id })).toEqual(
    words,
  );
  expect(callDesktopSession(again.sessionId, 'units.get', { id: unit.id })).toMatchObject({
    startMs: null,
    endMs: null,
  });
});

it.each(['paste', 'next', 'clear', 'assign', 'attach', 'detach', 'text-manuscript'] as const)(
  '1b7 real client recovers unknown %s receipt exactly once and keeps its persisted result after reopen',
  async (kind) => {
    const { createDesktopClient } = await import('./client');
    const f = fixture();
    const a = f.make(null, null, 'first');
    const textBasis = f.call('units.prepareTextEdit', {
      unitId: a.id,
      textLayerId: f.layer.id,
    }) as import('./unitTextIdentity').UnitTextBasis;
    f.make(null, null, 'second');
    let available = false;
    const ids: string[] = [];
    let inspection: unknown;
    const client = createDesktopClient({
      desktopCall: async (_session, method, args) => {
        if (method === 'units.inspectEdit') {
          inspection = args;
          if (!available) throw new Error('inspection unavailable');
        }
        const result = f.call(method, args);
        if (method !== 'units.inspectEdit') {
          ids.push((args as { operationId: string }).operationId);
          if (!available) throw new Error('lost committed reply');
        }
        return result;
      },
    });
    const operationId = `unknown-${kind}`;
    if (kind === 'clear') f.call('units.assignTime', { unitId: a.id, startMs: 0, endMs: 100 });
    if (kind === 'attach') f.call('manuscripts.detachMedia', { id: f.manuscript.id });
    const clear = f.call('units.clearAlignmentPreview', { unitId: a.id }) as { baseline: string };
    const attach = f.call('manuscripts.attachMediaPreview', {
      id: f.manuscript.id,
      assetId: assetFor(f.sessionId, f.media.id),
    }) as { baseline: string };
    const detach =
      kind === 'detach'
        ? (f.call('manuscripts.detachMediaPreview', { id: f.manuscript.id }) as {
            baseline: string;
          })
        : { baseline: '' };
    const write = () => {
      switch (kind) {
        case 'paste':
          return client.createUntimedUnits(
            f.sessionId,
            { layerId: f.layer.id, texts: ['one\nline', 'two'] },
            operationId,
          );
        case 'next':
          return client.saveAndNext(
            f.sessionId,
            {
              unitId: a.id,
              textLayerId: f.layer.id,
              text: 'saved\nbody',
              baseBody: 'first',
              basis: textBasis,
            },
            operationId,
          );
        case 'clear':
          return client.clearUnitAlignment(
            f.sessionId,
            { unitId: a.id, baseline: clear.baseline },
            operationId,
          );
        case 'assign':
          return client.assignUnitTime(
            f.sessionId,
            { unitId: a.id, startMs: 0, endMs: 100 },
            operationId,
          );
        case 'attach':
          return client.attachManuscriptMedia(
            f.sessionId,
            {
              id: f.manuscript.id,
              assetId: assetFor(f.sessionId, f.media.id),
              baseline: attach.baseline,
            },
            operationId,
          );
        case 'detach':
          return client.detachManuscriptMedia(
            f.sessionId,
            f.manuscript.id,
            detach.baseline,
            operationId,
          );
        case 'text-manuscript':
          return client.createTextManuscript(f.sessionId, { und: 'New text' }, operationId);
      }
    };
    await expect(write()).rejects.toThrow('edit outcome is unknown');
    const read = (call: typeof f.call) => ({
      units: call('units.list', { layerId: f.layer.id }),
      manuscripts: call('manuscripts.list'),
    });
    const committed = read(f.call);
    available = true;
    const result = await write();
    expect(read(f.call)).toEqual(committed);
    expect(ids).toEqual([operationId, operationId]);
    const receipt = f.call('units.inspectEdit', inspection) as { status: string; result: unknown };
    expect(receipt).toMatchObject({ status: 'committed', result });
    closeDesktopSession(f.sessionId);
    const again = openDesktopSession(f.dir, [f.dir]);
    const call = (method: string, args: unknown = {}) =>
      callDesktopSession(again.sessionId, method, args);
    expect(read(call)).toEqual(committed);
    expect(call('units.inspectEdit', inspection)).toMatchObject({ status: 'committed', result });
  },
);

it('1b7 assignment accepts cross-speaker overlap in structural order, rejects same-speaker overlap and reversed starts, and requires a timed parent', () => {
  const f = fixture();
  f.make(0, 1000, 'left');
  const pending = f.make(null, null, 'pending');
  f.make(2000, 3000, 'right');
  const before = f.call('units.list', { layerId: f.layer.id });
  expect(() =>
    f.call('units.assignTime', { unitId: pending.id, startMs: 500, endMs: 1500 }),
  ).toThrow('same speaker intervals overlap');
  expect(() =>
    f.call('units.assignTime', { unitId: pending.id, startMs: 2500, endMs: 2600 }),
  ).toThrow('out of sort order');
  expect(f.call('units.list', { layerId: f.layer.id })).toEqual(before);
  const speaker = f.call('speakers.create', {
    operationId: globalThis.crypto.randomUUID(),
    name: 'Other',
  }) as { id: string };
  f.call('speakers.assign', { unitIds: [pending.id], speakerId: speaker.id });
  expect(f.call('units.assignTime', { unitId: pending.id, startMs: 0, endMs: 1500 })).toMatchObject(
    { startMs: 0, endMs: 1500 },
  );
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.call('units.get', { id: pending.id })).toMatchObject({ startMs: null, endMs: null });
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  const parent = f.make(null, null, 'untimed parent');
  const child = f.make(null, null, 'child', f.layer.id, parent.id);
  expect(() =>
    f.call('units.assignTime', { unitId: child.id, startMs: 3100, endMs: 3200 }),
  ).toThrow('needs a timed parent');
  closeDesktopSession(f.sessionId);
  const again = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(again.sessionId, 'units.get', { id: pending.id })).toMatchObject({
    startMs: 0,
    endMs: 1500,
    speakerId: speaker.id,
  });
});

it('1b7 legacy reorder receipts and undo frames remain readable after removal', () => {
  const f = fixture();
  const db = requireDesktopSession(f.sessionId).db;
  const a = f.make(null, null, 'a'),
    b = f.make(null, null, 'b');
  const before = layerOrder(db, f.layer.id);
  const after = [
    { id: b.id, sort_order: before[0]!.sort_order },
    { id: a.id, sort_order: before[1]!.sort_order },
  ];
  const payload = { unitIds: [a.id], afterId: b.id };
  const operationId = 'legacy-reorder';
  // Model a receipt and session frame written by the previous version.
  const result = withEditReceipt(
    db,
    { operationId, kind: 'reorder', payload, manuscriptId: () => f.manuscript.id },
    () => {
      writeUnitOrder(
        db,
        f.layer.id,
        after.map((row) => row.id),
        after.map((row) => row.sort_order),
      );
      const fingerprint = createHash('sha256')
        .update(
          JSON.stringify(
            db
              .prepare(
                'SELECT id,parent_unit_id,speaker_id,start_ms,end_ms FROM units WHERE layer_id = ? ORDER BY id',
              )
              .all(f.layer.id),
          ),
        )
        .digest('hex');
      rememberSessionEdit(f.sessionId, {
        kind: 'reorder',
        undo: { manuscriptId: f.manuscript.id, layerId: f.layer.id, before, after, fingerprint },
      });
      return f.call('units.list', { layerId: f.layer.id });
    },
  );
  expect(f.call('units.reorder', { ...payload, operationId })).toEqual(result);
  expect(layerOrder(db, f.layer.id)).toEqual(after);
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(layerOrder(db, f.layer.id)).toEqual(before);
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  expect(layerOrder(db, f.layer.id)).toEqual(after);
  closeDesktopSession(f.sessionId);
  const reopened = openDesktopSession(f.dir, [f.dir]);
  expect(
    callDesktopSession(reopened.sessionId, 'units.inspectEdit', {
      kind: 'reorder',
      payload,
      operationId,
    }),
  ).toEqual({ status: 'committed', result });
  expect(callDesktopSession(reopened.sessionId, 'units.list', { layerId: f.layer.id })).toEqual(
    result,
  );
});

it('1b7 clears retained parent and descendant times and splits atomically with one undo and redo', () => {
  const f = fixture();
  const parent = f.make(100, 2000, 'abcdef');
  const childLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'child',
    name: { und: 'Child' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  }) as { id: string };
  const first = f.make(100, 500, 'first', childLayer.id, parent.id);
  const last = f.make(600, 1900, 'last', childLayer.id, parent.id);
  f.call('manuscripts.detachMedia', { id: f.manuscript.id });
  const preview = f.call('units.splitPreview', { unitId: parent.id }) as {
    baseline: string;
    retainedTimes: unknown[];
  };
  expect(preview.retainedTimes).toHaveLength(3);
  const split = f.call('units.split', {
    unitId: parent.id,
    clearAlignment: true,
    baseline: preview.baseline,
    formalCuts: [{ layerId: f.layer.id, cutIndex: 3 }],
    childSplitIndex: 1,
  }) as { left: Unit; right: Unit };
  expect(split.left).toMatchObject({ startMs: null, endMs: null });
  expect(split.right).toMatchObject({ startMs: null, endMs: null });
  expect(f.call('units.get', { id: first.id })).toMatchObject({
    startMs: null,
    endMs: null,
    parentUnitId: split.left.id,
  });
  expect(f.call('units.get', { id: last.id })).toMatchObject({
    startMs: null,
    endMs: null,
    parentUnitId: split.right.id,
  });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.call('units.get', { id: parent.id })).toMatchObject({ startMs: 100, endMs: 2000 });
  expect(f.call('units.get', { id: first.id })).toMatchObject({
    startMs: 100,
    endMs: 500,
    parentUnitId: parent.id,
  });
  expect(f.call('units.get', { id: last.id })).toMatchObject({
    startMs: 600,
    endMs: 1900,
    parentUnitId: parent.id,
  });
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  closeDesktopSession(f.sessionId);
  const reopened = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(reopened.sessionId, 'units.get', { id: first.id })).toMatchObject({
    startMs: null,
    endMs: null,
    parentUnitId: split.left.id,
  });
});

it('1b7 rejects a stale or invalid clear-and-split without clearing retained times', () => {
  const f = fixture(),
    parent = f.make(100, 2000, 'abcdef');
  f.call('manuscripts.detachMedia', { id: f.manuscript.id });
  const preview = f.call('units.splitPreview', { unitId: parent.id }) as { baseline: string };
  expect(() =>
    f.call('units.split', {
      unitId: parent.id,
      clearAlignment: true,
      baseline: preview.baseline,
      cutIndex: 0,
      rawInput: 'abcdef',
    }),
  ).toThrow();
  expect(f.call('units.get', { id: parent.id })).toMatchObject({ startMs: 100, endMs: 2000 });
  expect(() =>
    f.call('units.split', {
      unitId: parent.id,
      clearAlignment: true,
      baseline: 'stale',
      cutIndex: 3,
      rawInput: 'abcdef',
    }),
  ).toThrow('split base changed');
  expect(f.call('units.get', { id: parent.id })).toMatchObject({ startMs: 100, endMs: 2000 });
});

function assetFor(sessionId: string, mediaId: string): string {
  return (
    requireDesktopSession(sessionId)
      .db.prepare('SELECT id FROM project_assets WHERE media_id=?')
      .get(mediaId) as { id: string }
  ).id;
}

it.each([false, true])(
  'direct split retains untimed children left and recurses through timed crossings, timed=%s',
  (timed) => {
    const f = fixture();
    const root = timed ? f.make(0, 2000, 'abcd') : f.make(null, null, 'abcd');
    const childLayer = f.call('layers.create', {
      manuscriptId: f.manuscript.id,
      key: 'sub',
      name: { und: 'Children' },
      tierType: 'time-subdivision',
      contentType: 'transcription',
      hosts: [{ hostLayerId: f.layer.id }],
    }) as { id: string };
    const untimed = f.make(null, null, 'child', childLayer.id, root.id);
    let grandLayer: string | undefined;
    if (timed) {
      const cross = f.make(200, 1800, 'cross', childLayer.id, root.id);
      grandLayer = (
        f.call('layers.create', {
          manuscriptId: f.manuscript.id,
          key: 'grand',
          name: { und: 'grand' },
          tierType: 'time-aligned',
          contentType: 'transcription',
        }) as { id: string }
      ).id;
      f.make(300, 1500, 'grandchild', grandLayer, cross.id);
      expect(() => f.call('units.splitPreview', { unitId: root.id, time: 305 })).toThrow(
        'split point is outside',
      );
    }
    const args = { unitId: root.id, ...(timed ? { time: 1000 } : {}) };
    const { baseline } = f.call('units.splitPreview', args) as { baseline: string };
    const { left, right } = f.call('units.split', { ...args, baseline }) as {
      left: Unit;
      right: Unit;
    };
    expect(left.text).toBe('abcd');
    expect(right.text).toBe('');
    const verify = (sessionId: string) => {
      const children = callDesktopSession(sessionId, 'units.list', {
        layerId: childLayer.id,
      }) as Unit[];
      expect(children.find((c) => c.id === untimed.id)).toMatchObject({
        parentUnitId: left.id,
        text: 'child',
        startMs: null,
        endMs: null,
      });
      if (grandLayer !== undefined) {
        const pieces = callDesktopSession(sessionId, 'units.list', {
          layerId: grandLayer,
        }) as Unit[];
        expect(pieces).toMatchObject([
          {
            parentUnitId: children.find((c) => c.text === 'cross')?.id,
            text: 'grandchild',
            endMs: 1000,
          },
          { parentUnitId: children.find((c) => c.startMs === 1000)?.id, text: '', startMs: 1000 },
        ]);
      }
      if (timed)
        expect(children).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ parentUnitId: left.id, text: 'cross', endMs: 1000 }),
            expect.objectContaining({ parentUnitId: right.id, text: '', startMs: 1000 }),
          ]),
        );
    };
    verify(f.sessionId);
    f.call('units.undo', { manuscriptId: f.manuscript.id });
    expect(f.call('units.get', { id: untimed.id })).toMatchObject({ parentUnitId: root.id });
    f.call('units.redo', { manuscriptId: f.manuscript.id });
    verify(f.sessionId);
    closeDesktopSession(f.sessionId);
    verify(openDesktopSession(f.dir, [f.dir]).sessionId);
  },
);
