import { readSpeakerAssignmentBasis } from './speakerAssign';
import { callDesktopSession as rawCall } from './desktopCall';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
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
  const media = call('media.create', { relpath: 'a.wav', sha256: 'aa', duration: 10 }) as {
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
  const speaker = call('speakers.create', {
    operationId: globalThis.crypto.randomUUID(),
    name: 'Visible speaker',
  }) as { id: string };
  call('speakers.assign', { unitIds: [a.id], speakerId: speaker.id });
  const db = requireDesktopSession(session).db;
  const scope = {
    kind: 'units' as const,
    manuscriptId: manuscript.id,
    unitIds: [a.id],
  };
  const guard = (method: string, input: Record<string, unknown>) => ({
    ...input,
    ...(call('units.previewViewEdit', { method, input, scope }) as UnitViewGuard),
  });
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

function treeFixture() {
  const f = setup();
  const childLayer = f.call('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'child',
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
    key: 'leaf',
    name: { und: 'Leaves' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  }) as { id: string };
  const leaf = f.call('units.create', {
    layerId: leafLayer.id,
    parentUnitId: f.a.id,
    startMs: 200,
    endMs: 400,
    text: 'leaf',
  }) as Unit;
  // Stored projects may already contain deeper chains than the layer UI exposes.
  f.db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?').run(child.id, leaf.id);
  const ids = [f.a.id, child.id, leaf.id];
  return {
    ...f,
    child,
    leaf,
    childLayer,
    ids,
    speakers: () => ids.map((id) => f.read(id).speakerId),
  };
}
it('assigns the complete tree, keeps it visible to the new speaker, and undoes/redoes before reopen', () => {
  const f = treeFixture();
  const original = f.read(f.a.id).speakerId;
  const speaker = f.call('speakers.create', {
    operationId: globalThis.crypto.randomUUID(),
    name: 'Other',
  }) as { id: string };
  const payload = {
    unitIds: [f.a.id],
    speakerId: speaker.id,
    operationId: 'tree-assign',
    assignmentBasis: readSpeakerAssignmentBasis(f.db, { unitIds: [f.a.id], speakerId: speaker.id }),
  };
  f.call('speakers.assign', payload);
  expect(f.speakers()).toEqual(f.ids.map(() => speaker.id));
  expect(f.call('speakers.assign', payload)).toHaveLength(3);
  const input = { unitId: f.a.id, delta: 10 };
  const scope = { kind: 'units' as const, manuscriptId: f.manuscript.id, unitIds: f.ids };
  const guard = f.call('units.previewViewEdit', {
    method: 'units.moveUnit',
    input,
    scope,
  }) as UnitViewGuard;
  expect(() => f.call('units.moveUnit', { ...input, ...guard })).not.toThrow();
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.speakers()).toEqual(f.ids.map(() => original));
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  expect(f.speakers()).toEqual(f.ids.map(() => speaker.id));
  f.call('reopen');
  expect(f.speakers()).toEqual(f.ids.map(() => speaker.id));
});
it('clears the complete tree and rejects independent child assignment or clearing', () => {
  const f = treeFixture();
  const original = f.speakers();
  const speaker = f.call('speakers.create', {
    operationId: globalThis.crypto.randomUUID(),
    name: 'Other',
  }) as { id: string };
  expect(() => f.call('speakers.assign', { unitIds: [f.child.id], speakerId: speaker.id })).toThrow(
    /parent/,
  );
  expect(() => f.call('speakers.clear', { unitIds: [f.child.id] })).toThrow(/parent/);
  expect(f.speakers()).toEqual(original);
  f.call('speakers.clear', { unitIds: [f.a.id] });
  expect(f.speakers()).toEqual([null, null, null]);
  f.call('units.undo', { manuscriptId: f.manuscript.id });
  expect(f.speakers()).toEqual(original);
  f.call('units.redo', { manuscriptId: f.manuscript.id });
  expect(f.speakers()).toEqual([null, null, null]);
});
it('previews all descendants and refuses hidden descendants without partial assignment', () => {
  const f = treeFixture();
  const speaker = f.call('speakers.create', {
    operationId: globalThis.crypto.randomUUID(),
    name: 'Other',
  }) as { id: string };
  const input = { unitIds: [f.a.id], speakerId: speaker.id };
  const guarded = f.guard('speakers.assign', {
    ...input,
    operationId: 'hidden',
    assignmentBasis: readSpeakerAssignmentBasis(f.db, input),
  });
  expect(guarded.expectedAffectedUnitIds).toHaveLength(3);
  expect(() => f.call('speakers.assign', guarded)).toThrow('view excludes hidden unit');
  expect(f.read(f.a.id).speakerId).toBe(f.speakerId);
});
it('creates and assigns one speaker to the tree and refuses undo after the tree changes', () => {
  const f = treeFixture();
  const made = f.call('speakers.createAndAssign', {
    name: 'New',
    unitIds: [f.a.id],
    operationId: 'new-tree',
  }) as { speaker: { id: string } };
  expect(f.speakers()).toEqual(f.ids.map(() => made.speaker.id));
  f.db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?').run(f.a.id, f.leaf.id);
  expect(() => f.call('units.undo', { manuscriptId: f.manuscript.id })).toThrow(/stale/);
  expect(f.speakers()).toEqual(f.ids.map(() => made.speaker.id));
});

it('rejects independent divergence at the storage boundary even when bypassing RPC', () => {
  const f = treeFixture();
  const speakerId = f.read(f.a.id).speakerId;
  expect(() =>
    f.db.prepare('UPDATE units SET speaker_id = NULL WHERE id = ?').run(f.leaf.id),
  ).toThrow(/inheritance|FOREIGN KEY/);
  f.call('speakers.assign', { unitIds: [f.a.id], speakerId });
  expect(f.speakers()).toEqual(f.ids.map(() => speakerId));
});
it('rolls back a new directory entry when a child cannot be assigned independently', () => {
  const f = treeFixture();
  const before = f.call('speakers.list');
  const values = f.speakers();
  expect(() =>
    f.call('speakers.createAndAssign', {
      name: 'Must not remain',
      unitIds: [f.child.id],
      operationId: 'child-new-rejected',
    }),
  ).toThrow(/parent/);
  expect(f.call('speakers.list')).toEqual(before);
  expect(f.speakers()).toEqual(values);
});

it('rejects unguarded speaker writes even through the raw session', () => {
  const f = treeFixture();
  const before = f.speakers();
  for (const [method, fields] of [
    ['speakers.assign', { speakerId: f.speakerId }],
    ['speakers.clear', {}],
    ['speakers.createAndAssign', { name: 'Unwanted' }],
  ] as const) {
    const input = { unitIds: [f.a.id], ...fields };
    expect(() => rawCall(f.session, method, input)).toThrow(/operationId/);
    expect(() => rawCall(f.session, method, { ...input, operationId: '   ' })).toThrow(
      /operationId/,
    );
    expect(() => rawCall(f.session, method, { ...input, operationId: method })).toThrow(
      /assignmentBasis/,
    );
  }
  expect(f.speakers()).toEqual(before);
});

it.each(['speakers.assign', 'speakers.clear', 'speakers.createAndAssign'] as const)(
  'rejects a late %s across the entire batch without a receipt, profile or history step',
  (method) => {
    const f = treeFixture();
    const other = (
      f.call('speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: 'Chosen',
      }) as { id: string }
    ).id;
    const speakerId = (
      f.call('speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: 'Intervening',
      }) as { id: string }
    ).id;
    const unitIds = [f.b.id, f.a.id];
    const intent = {
      unitIds,
      ...(method === 'speakers.assign'
        ? { speakerId: other }
        : method === 'speakers.createAndAssign'
          ? { name: 'No orphan' }
          : {}),
    };
    const request = {
      ...intent,
      operationId: 'late',
      assignmentBasis: readSpeakerAssignmentBasis(f.db, intent),
    };
    f.call('speakers.assign', { speakerId, unitIds: [f.a.id] });
    const before = f.call('history.state', { scopeId: 'manuscript/' + f.manuscript.id });
    const people = f.call('speakers.list');
    const filtered = f.call('units.previewViewEdit', {
      method,
      input: request,
      scope: { ...f.scope, unitIds: [f.b.id, ...f.ids] },
    }) as UnitViewGuard;
    for (const scope of [
      {},
      { viewScope: { kind: 'all', manuscriptId: f.manuscript.id } },
      filtered,
    ]) {
      expect(() => rawCall(f.session, method, { ...request, ...scope })).toThrow(
        /speaker assignment is stale/,
      );
    }
    expect(f.call('history.state', { scopeId: 'manuscript/' + f.manuscript.id })).toEqual(before);
    expect(
      f.db.prepare("SELECT operation_id FROM edit_receipts WHERE operation_id='late'").get(),
    ).toBeUndefined();
    expect(f.call('speakers.list')).toEqual(people);
    expect(f.read(f.b.id).speakerId).toBeNull();
    expect(f.speakers()).toEqual(f.ids.map(() => speakerId));
    f.call('reopen');
    expect(f.speakers()).toEqual(f.ids.map(() => speakerId));
    expect(f.read(f.b.id).speakerId).toBeNull();
    expect(f.call('speakers.list')).toEqual(people);
  },
);

it('checks changed descendants and target profile, and replays an already committed assignment before stale checks', () => {
  const f = treeFixture();
  const target = (
    f.call('speakers.create', { operationId: globalThis.crypto.randomUUID(), name: 'Chosen' }) as {
      id: string;
    }
  ).id;
  const intent = { unitIds: [f.a.id], speakerId: target };
  const request = () => ({
    ...intent,
    operationId: 'stable',
    assignmentBasis: readSpeakerAssignmentBasis(f.db, intent),
  });
  const old = request();
  f.db.prepare('UPDATE units SET parent_unit_id=? WHERE id=?').run(f.a.id, f.leaf.id);
  expect(() => rawCall(f.session, 'speakers.assign', old)).toThrow(/stale/);
  const next = request();
  f.db.prepare("UPDATE speakers SET updated_at='changed' WHERE id=?").run(target);
  expect(() => rawCall(f.session, 'speakers.assign', next)).toThrow(/stale/);
  const fresh = request();
  const made = rawCall(f.session, 'speakers.assign', fresh);
  f.call('speakers.clear', { unitIds: [f.a.id] });
  f.call('reopen');
  expect(rawCall(f.session, 'speakers.assign', fresh)).toEqual(made);
  expect(f.speakers()).toEqual(f.ids.map(() => null));
  expect(() => rawCall(f.session, 'speakers.assign', old)).toThrow(/operation id conflict/);
});

it('rejects a pre-undo intent even if the assignment returns to the same value within one tick', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const f = treeFixture();
    const unitIds = [f.a.id];
    const request = {
      unitIds,
      operationId: 'earlier',
      assignmentBasis: readSpeakerAssignmentBasis(f.db, { unitIds }),
    };
    f.call('speakers.clear', { unitIds });
    f.call('units.undo', { manuscriptId: f.manuscript.id });
    expect(f.speakers()).toEqual(f.ids.map(() => f.speakerId));
    expect(() => rawCall(f.session, 'speakers.clear', request)).toThrow(/stale/);
  } finally {
    vi.useRealTimers();
  }
});
