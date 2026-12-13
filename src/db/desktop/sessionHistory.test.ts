import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { prepareHistoryInterruption } from './historyInvalidation';
import Database from 'better-sqlite3';
import {
  afterHistoryCommit,
  withHistoryTransaction,
  historyInTransaction,
  manuscriptScope,
  type historyState,
} from './sessionHistory';

type State = ReturnType<typeof historyState>;
const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-history-'));
  roots.push(folder);
  writeFileSync(join(folder, 'audio.wav'), '');
  const { sessionId } = openDesktopSession(folder, [folder]);
  const call = <T = unknown>(method: string, args: unknown = {}) =>
    callDesktopSession(sessionId, method, args) as T;
  const media = call<{ id: string }>('media.create', {
    relpath: 'audio.wav',
    sha256: 'aa',
    duration: 2,
  });
  const manuscript = call<{ id: string }>('manuscripts.create', {
    title: { und: 'History' },
    mediaId: media.id,
  });
  const layer = call<{ id: string }>('layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const unit = call<{ id: string }>('units.create', {
    layerId: layer.id,
    startMs: 0,
    endMs: 1000,
    text: 'before',
  });
  const scopeId = manuscriptScope(manuscript.id);
  const state = () => call<State>('history.state', { scopeId });
  const request = (direction: 'undo' | 'redo', operationId: string) => {
    const current = state();
    return {
      scopeId,
      frameId: current[direction].at(-1)!.frameId,
      revisions: { [scopeId]: current.revision },
      operationId,
    };
  };
  return { call, state, request, unit, sessionId, db: requireDesktopSession(sessionId).db };
}

it('keeps the frame identity across undo/redo, rejects old revisions and replays a committed command once', () => {
  const f = fixture();
  f.call('units.updateText', { unitId: f.unit.id, text: 'after', operationId: 'text' });
  const initial = f.state();
  const undo = f.request('undo', 'undo');
  const result = f.call('history.undo', undo);
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'before' });
  expect(f.state().redo.at(-1)?.frameId).toBe(initial.undo.at(-1)?.frameId);
  const afterUndo = f.state();
  expect(f.call('history.undo', undo)).toEqual(result);
  expect(f.state()).toEqual(afterUndo);
  expect(() => f.call('history.redo', { ...undo, operationId: 'stale' })).toThrow(
    'revision is stale',
  );
  f.call('history.redo', f.request('redo', 'redo'));
  expect(f.state().undo.at(-1)?.frameId).toBe(initial.undo.at(-1)?.frameId);
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'after' });
});

it('publishes neither a new step nor a moved step when the receipt transaction fails', () => {
  const f = fixture();
  const before = f.state();
  f.db.exec(
    "CREATE TRIGGER fail_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt fault'); END;",
  );
  expect(() =>
    f.call('units.setSkipProcessing', { unitId: f.unit.id, skip: true, operationId: 'failed' }),
  ).toThrow('receipt fault');
  expect(f.state()).toEqual(before);
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ skipProcessing: false });
  f.db.exec('DROP TRIGGER fail_receipt');
  f.call('units.updateText', { unitId: f.unit.id, text: 'after', operationId: 'text' });
  const after = f.state();
  f.db.exec(
    "CREATE TRIGGER fail_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt fault'); END;",
  );
  expect(() => f.call('history.undo', f.request('undo', 'failed-undo'))).toThrow('receipt fault');
  expect(f.state()).toEqual(after);
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'after' });
});

it('coalesces explicitly grouped text saves while keeping independent receipts and the first before-state', () => {
  const f = fixture();
  f.call('units.updateText', { unitId: f.unit.id, text: 'a', operationId: 'a', groupId: 'typing' });
  const first = f.state();
  f.call('units.updateText', {
    unitId: f.unit.id,
    text: 'ab',
    operationId: 'ab',
    groupId: 'typing',
  });
  const grouped = f.state();
  expect(grouped.undo).toHaveLength(first.undo.length);
  expect(grouped.undo.at(-1)).toMatchObject({
    frameId: first.undo.at(-1)!.frameId,
    operationIds: ['a', 'ab'],
  });
  f.call('history.undo', f.request('undo', 'undo-group'));
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'before' });
  f.call('history.redo', f.request('redo', 'redo-group'));
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'ab' });
  f.call('units.updateText', {
    unitId: f.unit.id,
    text: 'abc',
    operationId: 'abc',
    groupId: 'later',
  });
  expect(f.state().undo).toHaveLength(grouped.undo.length + 1);
});

it('advances only a declared newer local draft with the queued save, binding inspection to the complete payload', () => {
  const f = fixture();
  f.call('units.putTextDraft', { unitId: f.unit.id, rawInput: 'later', baseBody: 'before' });
  const first = {
    unitId: f.unit.id,
    text: 'middle',
    groupId: 'first',
    operationId: 'queued',
    draftBasis: {
      ...(f.call('units.prepareTextEdit', {
        unitId: f.unit.id,
      }) as import('./unitTextIdentity').UnitTextBasis),
      baseBody: 'before',
      rawInput: 'later',
    },
  };
  f.call('units.updateText', first);
  expect(f.call('units.readTextDraft', { unitId: f.unit.id })).toMatchObject({
    rawInput: 'later',
    baseBody: 'middle',
  });
  expect(
    f.call('units.inspectTextSave', {
      unitId: f.unit.id,
      text: first.text,
      operationId: first.operationId,
      draftBasis: first.draftBasis,
    }),
  ).toBe('committed');
  expect(
    f.call('units.inspectTextSave', {
      unitId: f.unit.id,
      text: first.text,
      operationId: first.operationId,
      draftBasis: { ...first.draftBasis, rawInput: undefined },
    }),
  ).toBe('conflict');
  f.call('units.updateText', {
    unitId: f.unit.id,
    text: 'later',
    groupId: 'second',
    operationId: 'final',
    draftBasis: {
      ...(f.call('units.prepareTextEdit', {
        unitId: f.unit.id,
      }) as import('./unitTextIdentity').UnitTextBasis),
      baseBody: 'middle',
    },
  });
  expect(f.call('units.readTextDraft', { unitId: f.unit.id })).toBeNull();
  f.call('history.undo', f.request('undo', 'undo-final'));
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'middle' });
  f.call('history.undo', f.request('undo', 'undo-first'));
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'before' });
});

it('can retry the original pending save against a draft anticipating that exact text, but refuses a different writer baseline', () => {
  const f = fixture();
  f.call('units.putTextDraft', { unitId: f.unit.id, rawInput: 'later', baseBody: 'before' });
  const before = f.state();
  expect(() =>
    f.call('units.updateText', {
      unitId: f.unit.id,
      text: 'middle',
      operationId: 'wrong',
      draftBasis: {
        ...(f.call('units.prepareTextEdit', {
          unitId: f.unit.id,
        }) as import('./unitTextIdentity').UnitTextBasis),
        baseBody: 'someone else',
      },
    }),
  ).toThrow('queued draft changed');
  expect(f.state()).toEqual(before);
  f.call('units.updateText', {
    unitId: f.unit.id,
    text: 'middle',
    operationId: 'original',
    draftBasis: {
      ...(f.call('units.prepareTextEdit', {
        unitId: f.unit.id,
      }) as import('./unitTextIdentity').UnitTextBasis),
      baseBody: 'before',
      rawInput: 'later',
    },
  });
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'middle' });
  expect(f.call('units.readTextDraft', { unitId: f.unit.id })).toMatchObject({
    rawInput: 'later',
    baseBody: 'middle',
  });
});

it('rolls back the formal body, text receipt, carried draft and history if advancing the draft fails', () => {
  const f = fixture();
  f.call('units.putTextDraft', { unitId: f.unit.id, rawInput: 'later', baseBody: 'before' });
  const before = f.state();
  f.db.exec(
    "CREATE TRIGGER carry_fault BEFORE UPDATE OF base_body ON unit_text_drafts BEGIN SELECT RAISE(ABORT,'carry fault'); END;",
  );
  expect(() =>
    f.call('units.updateText', {
      unitId: f.unit.id,
      text: 'middle',
      operationId: 'failed-carry',
      draftBasis: {
        ...(f.call('units.prepareTextEdit', {
          unitId: f.unit.id,
        }) as import('./unitTextIdentity').UnitTextBasis),
        baseBody: 'before',
        rawInput: 'later',
      },
    }),
  ).toThrow('carry fault');
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'before' });
  expect(f.call('units.readTextDraft', { unitId: f.unit.id })).toMatchObject({
    rawInput: 'later',
    baseBody: 'before',
  });
  expect(
    f.db
      .prepare('SELECT operation_id FROM text_save_receipts WHERE operation_id=?')
      .get('failed-carry'),
  ).toBeUndefined();
  expect(f.state()).toEqual(before);
});

it('preserves an anticipated final draft equal to the current body through an intermediate queued step', () => {
  const f = fixture();
  f.call('units.putTextDraft', { unitId: f.unit.id, rawInput: 'before', baseBody: 'before' });
  f.call('units.updateText', {
    unitId: f.unit.id,
    text: 'middle',
    operationId: 'middle',
    groupId: 'middle',
    draftBasis: {
      ...(f.call('units.prepareTextEdit', {
        unitId: f.unit.id,
      }) as import('./unitTextIdentity').UnitTextBasis),
      baseBody: 'before',
      rawInput: 'before',
    },
  });
  expect(f.call('units.readTextDraft', { unitId: f.unit.id })).toMatchObject({
    rawInput: 'before',
    baseBody: 'middle',
  });
  f.call('units.updateText', {
    unitId: f.unit.id,
    text: 'before',
    operationId: 'return',
    groupId: 'return',
    draftBasis: {
      ...(f.call('units.prepareTextEdit', {
        unitId: f.unit.id,
      }) as import('./unitTextIdentity').UnitTextBasis),
      baseBody: 'middle',
    },
  });
  f.call('history.undo', f.request('undo', 'undo-return'));
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ text: 'middle' });
});

it('retimes without losing earlier undo steps and replays both directions', () => {
  const f = fixture();
  const before = f.state();
  f.call('manuscripts.retime', { manuscriptId: before.scopeId.slice(11), offsetMs: 10, scale: 1 });
  expect(f.state().undo.slice(0, -1)).toEqual(before.undo);
  f.call('history.undo', f.request('undo', 'undo-time'));
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ startMs: 0 });
  f.call('history.undo', f.request('undo', 'undo-unit'));
  f.call('history.redo', f.request('redo', 'redo-unit'));
  f.call('history.redo', f.request('redo', 'redo-time'));
  expect(f.call('units.get', { id: f.unit.id })).toMatchObject({ startMs: 10 });
});

it.each(['analysis.future', 'lexicon.future', 'other.future'])(
  'rejects a clear operation without an explicit policy: %s',
  (method) => {
    const f = fixture();
    // Simulate a new contract entry reaching the resolver before a policy exists.
    expect(() =>
      prepareHistoryInterruption(f.db, f.sessionId, method as never, {
        unitId: f.unit.id,
        tokenId: 'missing',
      }),
    ).toThrow('missing history interruption policy');
  },
);

it('records segmentation on the host but keeps a later edit on a no-op', () => {
  const f = fixture();
  const args = { unitId: f.unit.id };
  const other = f.call<{ id: string }>('manuscripts.create', { title: { und: 'Other' } });
  const layer = f.call<{ id: string }>('layers.create', {
    manuscriptId: other.id,
    key: 'tx',
    name: { und: 'Other' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  f.call('units.create', { layerId: layer.id, startMs: 0, endMs: 1000, text: 'unrelated' });
  const otherState = () => f.call<State>('history.state', { scopeId: manuscriptScope(other.id) });
  const unrelated = otherState();
  expect(unrelated.undo.length).toBeGreaterThan(0);
  expect(f.state().undo.length).toBeGreaterThan(0);
  const prior = f.state();
  const words = f.call('analysis.segmentWords', args);
  expect(words).toMatchObject([{ form: 'before' }]);
  expect(f.call('analysis.listWords', args)).toEqual(words);
  expect(otherState()).toEqual(unrelated);
  expect(f.state().undo.slice(0, -1)).toEqual(prior.undo);
  expect(f.state().undo).toHaveLength(prior.undo.length + 1);
  f.call('units.setSkipProcessing', { ...args, skip: true, operationId: 'skip' });
  const edited = f.state();
  expect(edited.undo).toHaveLength(prior.undo.length + 2);
  f.call('analysis.segmentWords', args);
  expect(f.state()).toEqual(edited);
});

it('runs diagnostic delivery only after commit, never on rollback', () => {
  const db = new Database(':memory:');
  const delivered: string[] = [];
  try {
    expect(() =>
      withHistoryTransaction(db, () => {
        afterHistoryCommit(() => delivered.push('aborted'));
        throw new Error('abort');
      }),
    ).toThrow('abort');
    withHistoryTransaction(db, () => {
      afterHistoryCommit(() => {
        expect(db.inTransaction).toBe(false);
        expect(historyInTransaction()).toBe(false);
        delivered.push('committed');
      });
      expect(delivered).toEqual([]);
    });
    expect(delivered).toEqual(['committed']);
  } finally {
    db.close();
  }
});
