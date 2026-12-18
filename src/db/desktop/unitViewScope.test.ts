import { readSpeakerAssignmentBasis } from './speakerAssign';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import type { UnitViewGuard } from './operationContract';
import type { Unit } from './units';

const folders: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
function setup() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-view-scope-'));
  folders.push(folder);
  writeFileSync(join(folder, 'a.wav'), '');
  const session = openDesktopSession(folder, [folder]).sessionId;
  const call = (method: string, input: unknown = {}) => callDesktopSession(session, method, input);
  const media = call('media.create', {
    relpath: 'a.wav',
    sha256: createHash('sha256').update('').digest('hex'),
    duration: 10,
  }) as {
    id: string;
  };
  const manuscript = call('manuscripts.create', {
    title: { und: 'View scope' },
    mediaId: media.id,
  }) as { id: string };
  const layer = call('layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Transcription' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const a = call('units.create', {
    layerId: layer.id,
    startMs: 0,
    endMs: 1000,
    text: 'visible',
  }) as Unit;
  const b = call('units.create', {
    layerId: layer.id,
    startMs: 1000,
    endMs: 2000,
    text: 'hidden',
  }) as Unit;
  const speaker = call('speakers.create', { name: 'Visible speaker' }) as { id: string };
  call('speakers.assign', { unitIds: [a.id], speakerId: speaker.id });
  const db = requireDesktopSession(session).db;
  const scope = {
    kind: 'units' as const,
    manuscriptId: manuscript.id,
    unitIds: [a.id],
  };
  const guard = (method: string, input: Record<string, unknown>) => {
    const checked =
      method === 'units.updateText'
        ? {
            ...input,
            draftBasis: call('units.prepareTextEdit', {
              unitId: input.unitId,
              ...(input.textLayerId !== undefined ? { textLayerId: input.textLayerId } : {}),
            }),
          }
        : input;
    return {
      ...checked,
      ...(call('units.previewViewEdit', { method, input: checked, scope }) as UnitViewGuard),
    };
  };
  const read = (id: string) => call('units.get', { id }) as Unit;
  return {
    session,
    folder,
    call,
    manuscript,
    layer,
    a,
    b,
    db,
    scope,
    speakerId: speaker.id,
    guard,
    read,
  };
}
it('keeps a snapshotted unit writable after its speaker changes', () => {
  const f = setup();
  f.call('speakers.clear', { unitIds: [f.a.id] });
  f.call(
    'units.setSkipProcessing',
    f.guard('units.setSkipProcessing', {
      unitId: f.a.id,
      skip: true,
      operationId: 'still-in-snapshot',
    }),
  );
  expect(f.read(f.a.id)).toMatchObject({ speakerId: null, skipProcessing: true });
});
it('rejects a hidden target without writing or consuming the preceding undo step', () => {
  const f = setup();
  const before = f.read(f.b.id);
  expect(() =>
    f.call(
      'units.setSkipProcessing',
      f.guard('units.setSkipProcessing', { unitId: f.b.id, skip: true, operationId: 'hidden' }),
    ),
  ).toThrow('view excludes hidden unit');
  expect(f.read(f.b.id)).toEqual(before);
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.read(f.a.id).speakerId).toBeNull();
});
it('replays an assigned operation after its target leaves the filter, and rejects changed scope under the same id', () => {
  const f = setup();
  const input = f.guard('speakers.clear', {
    unitIds: [f.a.id],
    operationId: 'clear-visible',
    assignmentBasis: readSpeakerAssignmentBasis(f.db, { unitIds: [f.a.id] }),
  });
  const first = f.call('speakers.clear', input);
  expect(f.read(f.a.id).speakerId).toBeNull();
  expect(f.call('speakers.clear', input)).toEqual(first);
  expect(() =>
    f.call('speakers.clear', {
      ...input,
      viewScope: { kind: 'all', manuscriptId: f.manuscript.id },
    }),
  ).toThrow('operation id conflict');
  f.call('units.undo', { manuscriptId: f.manuscript.id, viewScope: f.scope });
  expect(f.read(f.a.id).speakerId).toBe(f.speakerId);
  f.call('units.redo', { manuscriptId: f.manuscript.id, viewScope: f.scope });
  expect(f.read(f.a.id).speakerId).toBeNull();
  f.call('units.undo', { manuscriptId: f.manuscript.id, viewScope: f.scope });
  f.call('reopen');
  expect(f.read(f.a.id).speakerId).toBe(f.speakerId);
});
it('allows a visible edge that leaves hidden children unchanged, but blocks clamping or moving them', () => {
  const f = setup();
  const layer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'child',
    name: { und: 'Children' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  }) as { id: string };
  const child = f.call('units.create', {
    layerId: layer.id,
    parentUnitId: f.a.id,
    startMs: 100,
    endMs: 900,
    text: 'hidden child',
  }) as Unit;
  // Seed a legacy mismatch; new speaker edits preserve parent inheritance.
  f.db.prepare('UPDATE units SET speaker_id = NULL WHERE id = ?').run(child.id);
  const before = f.read(child.id);
  const allowed = f.guard('units.moveEdge', {
    unitId: f.a.id,
    edge: 'end',
    time: 950,
    operationId: 'edge-visible',
  });
  f.call('units.moveEdge', allowed);
  expect(f.read(f.a.id).endMs).toBe(950);
  expect(f.read(child.id)).toEqual(before);
  for (const [method, input] of [
    ['units.moveEdge', { unitId: f.a.id, edge: 'start', time: 200 }],
    ['units.moveUnit', { unitId: f.a.id, delta: 10 }],
    ['units.split', { unitId: f.a.id, time: 500 }],
  ] as const) {
    expect(() => f.call(method, f.guard(method, input))).toThrow('view excludes hidden unit');
    expect(f.read(child.id)).toEqual(before);
    expect(f.read(f.a.id).endMs).toBe(950);
  }
});
it('checks the complete shared boundary and merge set instead of a visible subset', () => {
  const f = setup();
  for (const [method, input] of [
    ['units.moveSharedBoundary', { leftId: f.a.id, rightId: f.b.id, time: 900 }],
    ['units.updateBoundary', { leftId: f.a.id, rightId: f.b.id, time: 900 }],
    ['units.merge', { keepId: f.a.id, removeId: f.b.id, unitIds: [f.a.id, f.b.id] }],
    ['units.deleteMany', { unitIds: [f.a.id, f.b.id] }],
    [
      'units.setCertainty',
      { unitIds: [f.a.id, f.b.id], textLayerId: f.layer.id, value: 'certain' },
    ],
    [
      'notes.editUnits',
      { unitIds: [f.a.id, f.b.id], action: 'add', content: { und: 'must not write' } },
    ],
  ] as const)
    expect(() => f.call(method, f.guard(method, input))).toThrow('view excludes hidden unit');
  expect(f.read(f.a.id).endMs).toBe(1000);
  expect(f.read(f.b.id).startMs).toBe(1000);
  expect(f.call('notes.list', { manuscriptId: f.manuscript.id })).toEqual([]);
});
it('rejects stale and forged impact bases, then preserves a visible write through reopen', () => {
  const f = setup();
  const input = f.guard('units.setSkipProcessing', {
    unitId: f.a.id,
    skip: true,
    operationId: 'visible-skip',
  });
  expect(() =>
    f.call('units.setSkipProcessing', { ...input, expectedAffectedUnitIds: [] }),
  ).toThrow('view edit basis is stale');
  f.call('units.moveEdge', { unitId: f.a.id, edge: 'end', time: 900 });
  expect(() => f.call('units.setSkipProcessing', input)).toThrow('view edit basis is stale');
  expect(f.read(f.a.id).skipProcessing).toBe(false);
  f.call(
    'units.setSkipProcessing',
    f.guard('units.setSkipProcessing', { unitId: f.a.id, skip: true, operationId: 'visible-skip' }),
  );
  f.call('reopen');
  expect(f.read(f.a.id).skipProcessing).toBe(true);
});
it('blocks creation and whole-manuscript timing during filtering without clearing existing history', () => {
  const f = setup();
  for (const [method, input] of [
    ['units.create', { layerId: f.layer.id, startMs: 3000, endMs: 4000, text: '' }],
    ['manuscripts.retime', { manuscriptId: f.manuscript.id, offsetMs: 10, scale: 1 }],
  ] as const)
    expect(() => f.call(method, { ...input, viewScope: f.scope })).toThrow(
      'restore all speakers before this operation',
    );
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.read(f.a.id).speakerId).toBeNull();
});
it('rejects scope from another manuscript and an incomplete scope object', () => {
  const f = setup();
  expect(() =>
    f.call('units.setSkipProcessing', {
      unitId: f.a.id,
      skip: true,
      viewScope: { ...f.scope, manuscriptId: 'other' },
    }),
  ).toThrow('view targets do not belong to manuscript');
  expect(() =>
    f.call('units.setSkipProcessing', {
      unitId: f.a.id,
      skip: true,
      viewScope: { ...f.scope, includeUnassigned: false },
    }),
  ).toThrow('includeUnassigned is not supported');
});
it('keeps scoped text-save retries idempotent and includes note changes in later edit bases', () => {
  const f = setup();
  const input = f.guard('units.updateText', {
    unitId: f.a.id,
    text: 'saved in filter',
    operationId: 'view-text',
  });
  const saved = f.call('units.updateText', input);
  expect(f.call('units.updateText', input)).toEqual(saved);
  expect(
    f.call('units.inspectEdit', { operationId: 'view-text', kind: 'viewText', payload: input }),
  ).toMatchObject({ status: 'committed' });
  expect(() =>
    f.call('units.updateText', {
      ...input,
      viewScope: { kind: 'all', manuscriptId: f.manuscript.id },
    }),
  ).toThrow('operation id conflict');
  const skip = f.guard('units.setSkipProcessing', { unitId: f.a.id, skip: true });
  f.call('notes.editUnits', {
    unitIds: [f.a.id],
    action: 'add',
    content: { und: 'changed after preview' },
  });
  expect(() => f.call('units.setSkipProcessing', skip)).toThrow('view edit basis is stale');
  expect(f.read(f.a.id).skipProcessing).toBe(false);
  f.call('reopen');
  expect(f.read(f.a.id).text).toBe('saved in filter');
});
it('blocks every point write while filtered and allows the same point under all speakers', () => {
  const f = setup();
  const layer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'points',
    name: { und: 'Points' },
    tierType: 'time-aligned',
    contentType: 'point',
  }) as { id: string };
  const all = { kind: 'all', manuscriptId: f.manuscript.id };
  const point = f.call('points.create', {
    layerId: layer.id,
    timeMs: 500,
    label: 'point',
    viewScope: all,
  }) as { id: string };
  for (const [method, input] of [
    ['points.create', { layerId: layer.id, timeMs: 600 }],
    ['points.updateLabel', { id: point.id, label: 'must not change' }],
    ['points.move', { id: point.id, timeMs: 600 }],
    ['points.delete', { id: point.id }],
  ] as const)
    expect(() => f.call(method, { ...input, viewScope: f.scope })).toThrow(
      'restore all speakers before this operation',
    );
  f.call('points.move', { id: point.id, timeMs: 600, viewScope: all });
  expect(f.call('points.get', { id: point.id })).toMatchObject({ timeMs: 600, label: 'point' });
});
it('includes stored text drafts in the preview basis', () => {
  const f = setup();
  const input = f.guard('units.setSkipProcessing', { unitId: f.a.id, skip: true });
  f.call('units.putTextDraft', {
    unitId: f.a.id,
    rawInput: 'unsaved after preview',
    baseBody: 'visible',
  });
  expect(() => f.call('units.setSkipProcessing', input)).toThrow('view edit basis is stale');
  expect(f.read(f.a.id).skipProcessing).toBe(false);
});
it('does not omit a dependent child merely because its layer was soft-deleted', () => {
  const f = setup();
  const layer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'deleted-child',
    name: { und: 'Deleted child' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  }) as { id: string };
  f.call('units.create', {
    layerId: layer.id,
    parentUnitId: f.a.id,
    startMs: 100,
    endMs: 900,
    text: 'hidden by layer deletion',
  });
  f.call('layers.delete', { id: layer.id, mode: 'soft' });
  expect(() =>
    f.call('units.moveUnit', f.guard('units.moveUnit', { unitId: f.a.id, delta: 10 })),
  ).toThrow('view excludes hidden unit');
  expect(f.read(f.a.id).startMs).toBe(0);
});
it('finds hidden grandchildren when moving a whole segment', () => {
  const f = setup();
  const childLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'child-tree',
    name: { und: 'Children' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  }) as { id: string };
  const child = f.call('units.create', {
    layerId: childLayer.id,
    parentUnitId: f.a.id,
    startMs: 100,
    endMs: 900,
    text: 'child',
  }) as Unit;
  const leafLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'leaf-tree',
    name: { und: 'Grandchildren' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  }) as { id: string };
  const leaf = f.call('units.create', {
    layerId: leafLayer.id,
    parentUnitId: f.a.id,
    startMs: 200,
    endMs: 800,
    text: 'hidden grandchild',
  }) as Unit;
  // Existing/imported projects can contain deeper parent chains than the layer-creation UI exposes.
  // Seed that stored graph; the guarded mutation itself still uses the real registered operation.
  f.db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?').run(child.id, leaf.id);
  f.db.prepare('UPDATE units SET speaker_id = NULL WHERE id = ?').run(leaf.id);
  const guarded = f.guard('units.moveUnit', { unitId: f.a.id, delta: 10 });
  expect(guarded.expectedAffectedUnitIds).toHaveLength(3);
  expect(() => f.call('units.moveUnit', guarded)).toThrow('view excludes hidden unit');
  expect(f.read(f.a.id).startMs).toBe(0);
  expect(f.read(child.id).startMs).toBe(100);
  expect(f.read(leaf.id).startMs).toBe(200);
});

it('1b7 protects complete clear-alignment descendants and whole-layer reorder impact', () => {
  const f = setup();
  const childLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'hidden-child',
    name: { und: 'Child' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const child = f.call('units.create', {
    layerId: childLayer.id,
    parentUnitId: f.a.id,
    startMs: 100,
    endMs: 800,
    text: 'child',
  }) as Unit;
  const preview = f.call('units.clearAlignmentPreview', { unitId: f.a.id }) as { baseline: string };
  const guarded = f.guard('units.clearAlignment', {
    unitId: f.a.id,
    baseline: preview.baseline,
    operationId: 'hidden-clear',
  });
  expect(() => f.call('units.clearAlignment', guarded)).toThrow('view excludes hidden unit');
  expect(f.read(f.a.id).startMs).toBe(0);
  expect(f.read(child.id).startMs).toBe(100);
  const a = f.call('units.create', { layerId: f.layer.id, text: 'a' }) as Unit;
  const b = f.call('units.create', { layerId: f.layer.id, text: 'b' }) as Unit;
  f.call('speakers.assign', { unitIds: [a.id, b.id], speakerId: f.speakerId });
  const order = f.guard('units.reorder', {
    unitIds: [a.id],
    afterId: b.id,
    operationId: 'hidden-order',
  });
  expect(() => f.call('units.reorder', order)).toThrow('view excludes hidden unit');
  expect((f.call('units.list', { layerId: f.layer.id }) as Unit[]).map((row) => row.id)).toEqual([
    f.a.id,
    f.b.id,
    a.id,
    b.id,
  ]);
});
it('1b7 requires all speakers before insertion, Enter, media attach and detach', () => {
  const f = setup();
  const text = f.call('units.create', { layerId: f.layer.id, text: 'draft' }) as Unit;
  const detach = f.call('manuscripts.detachMediaPreview', { id: f.manuscript.id }) as {
    baseline: string;
  };
  const attach = f.call('manuscripts.attachMediaPreview', {
    id: f.manuscript.id,
    assetId: (f.call('assets.list') as { id: string }[])[0]!.id,
  }) as { baseline: string; assetId: string };
  const actions: [string, Record<string, unknown>][] = [
    ['units.createUntimed', { layerId: f.layer.id, texts: ['a'] }],
    [
      'units.saveAndNext',
      { unitId: text.id, textLayerId: f.layer.id, text: 'next', baseBody: 'draft' },
    ],
    ['manuscripts.detachMedia', { id: f.manuscript.id, baseline: detach.baseline }],
    [
      'manuscripts.attachMedia',
      { id: f.manuscript.id, assetId: attach.assetId, baseline: attach.baseline },
    ],
  ];
  for (const [method, input] of actions)
    expect(() => f.call(method, { ...input, viewScope: f.scope })).toThrow('restore all speakers');
  expect(f.read(text.id).text).toBe('draft');
});
