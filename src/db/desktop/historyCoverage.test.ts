import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { callDesktopSession } from './desktopCall';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import * as history from './sessionHistory';
import * as processing from './unitProcessing';
import * as units from './units';
import { captureCoverage, expectIndependentEdit } from './historyCoverage.cases';
import type { Unit } from './units';
import type { readHistorySummary } from './historyJump';
import type { ProjectIdentity } from './projectIdentity';
import type { MetadataSnapshot } from './metadataSnapshot';

const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-history-coverage-'));
  roots.push(folder);
  writeFileSync(join(folder, 'audio.wav'), '');
  let { sessionId } = openDesktopSession(folder, [folder]);
  const call = <T = unknown>(method: string, input: unknown = {}) =>
    callDesktopFixture(sessionId, method, input) as T;
  const media = call<{ id: string }>('media.create', {
    relpath: 'audio.wav',
    sha256: 'aa',
    duration: 2,
  });
  const project = call<ProjectIdentity>('project.get');
  const make = (title: string) => {
    const manuscript = call<{ id: string }>('manuscripts.create', {
      title: { und: title },
      mediaId: media.id,
    });
    const layer = call<{ id: string }>('layers.create', {
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const unit = call<Unit>('units.create', {
      layerId: layer.id,
      startMs: 0,
      endMs: 1000,
      text: title,
    });
    return { unit, scope: history.manuscriptScope(manuscript.id) };
  };
  const a = make('A'),
    b = make('B'),
    c = make('C');
  declareFixtureRoles(requireDesktopSession(sessionId).db);
  const metadata = call<MetadataSnapshot>('project.metadata.get', { id: project.id });
  call('project.metadata.update', {
    id: project.id,
    expectedRevision: metadata.revision,
    operationId: 'seed-project',
    patch: {
      title: { und: 'Existing project edit' },
      objectLanguages: metadata.objectLanguages,
      workingLanguages: metadata.workingLanguages,
      newLanguages: [],
    },
  });
  const projectScope: history.HistoryScope = `project/${project.id}`;
  const state = (scopeId: history.HistoryScope) =>
    call<ReturnType<typeof history.historyState>>('history.state', { scopeId });
  const request = (
    scopeId: history.HistoryScope,
    direction: 'undo' | 'redo',
    operationId: string,
  ) => {
    const current = state(scopeId),
      frame = current[direction].at(-1)!;
    return {
      scopeId,
      frameId: frame.frameId,
      operationId,
      revisions: Object.fromEntries(frame.scopeIds.map((scope) => [scope, state(scope).revision])),
    };
  };
  // Preserve a real redo branch in B, so accidental session-wide changes cannot hide in empty stacks.
  call('units.setSkipProcessing', { unitId: b.unit.id, skip: true, operationId: 'seed-b' });
  call('history.undo', request(b.scope, 'undo', 'seed-b-undo'));
  const snapshot = () =>
    captureCoverage(
      requireDesktopSession(sessionId).db,
      call<Unit>('units.get', { id: a.unit.id }).skipProcessing,
      {
        [projectScope]: state(projectScope),
        [a.scope]: state(a.scope),
        [b.scope]: state(b.scope),
        [c.scope]: state(c.scope),
      },
    );
  const input = { unitId: a.unit.id, skip: true, operationId: 'coverage-skip' };
  const expected = { value: true, scopes: [a.scope], kind: 'skip', operationId: input.operationId };
  return {
    call,
    a,
    b,
    state,
    request,
    snapshot,
    input,
    expected,
    get sessionId() {
      return sessionId;
    },
    get db() {
      return requireDesktopSession(sessionId).db;
    },
    reopen() {
      closeDesktopSession(sessionId);
      sessionId = openDesktopSession(folder, [folder]).sessionId;
    },
  };
}

it('registers a single-manuscript edit, replays it once, and reads the redone value after reopening', () => {
  const f = fixture(),
    before = f.snapshot();
  const result = callDesktopSession(f.sessionId, 'units.setSkipProcessing', f.input);
  const after = f.snapshot();
  expectIndependentEdit(before, after, f.expected);
  const frameId = after.histories[f.a.scope]!.undo.at(-1)!.frameId;
  const summary = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
    scopeId: f.a.scope,
  });
  expect(summary.current).toBe(frameId);
  expect(summary.rows.at(-1)).toMatchObject({ frameId, kind: 'skip', scopeIds: [f.a.scope] });
  expect(callDesktopSession(f.sessionId, 'units.setSkipProcessing', f.input)).toEqual(result);
  expect(f.snapshot()).toEqual(after);
  f.call('history.undo', f.request(f.a.scope, 'undo', 'coverage-undo'));
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(false);
  expect(f.state(f.a.scope).redo.at(-1)?.frameId).toBe(frameId);
  f.call('history.redo', f.request(f.a.scope, 'redo', 'coverage-redo'));
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(true);
  expect(f.state(f.a.scope).undo.at(-1)?.frameId).toBe(frameId);
  expect(f.state(f.b.scope)).toEqual(before.histories[f.b.scope]);
  const jump = (target: { kind: 'after'; frameId: string }, operationId: string) => {
    const current = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
      scopeId: f.a.scope,
    });
    f.call('history.jump', {
      scopeId: f.a.scope,
      epoch: current.epoch,
      target,
      revisions: { [f.a.scope]: current.revisions[f.a.scope] },
      operationId,
    });
  };
  jump({ kind: 'after', frameId: before.histories[f.a.scope]!.undo.at(-1)!.frameId }, 'jump-back');
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(false);
  jump({ kind: 'after', frameId }, 'jump-forward');
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(true);
  expect(f.state(f.b.scope)).toEqual(before.histories[f.b.scope]);
  f.reopen();
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(true);
  expect(f.state(f.a.scope)).toMatchObject({ undo: [], redo: [] });
});

it.each(['edit', 'undo'] as const)(
  'reads the %s endpoint through a newly opened connection',
  (endpoint) => {
    const f = fixture();
    f.call('units.setSkipProcessing', f.input);
    if (endpoint === 'undo') f.call('history.undo', f.request(f.a.scope, 'undo', 'endpoint-undo'));
    f.reopen();
    expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(endpoint === 'edit');
  },
);

it('requires a valid read to leave SQLite and history unchanged, and rejects an injected write', () => {
  const f = fixture(),
    before = f.snapshot();
  f.db.pragma('query_only = ON');
  try {
    expect(callDesktopSession(f.sessionId, 'units.get', { id: f.a.unit.id })).toMatchObject({
      id: f.a.unit.id,
      text: 'A',
      skipProcessing: false,
    });
    expect(f.snapshot()).toEqual(before);
    const read = units.getUnit;
    vi.spyOn(units, 'getUnit').mockImplementationOnce((db, id) => {
      db.prepare('UPDATE units SET skip_processing=1 WHERE id=?').run(id);
      return read(db, id);
    });
    expect(() => callDesktopSession(f.sessionId, 'units.get', { id: f.a.unit.id })).toThrow(
      'readonly',
    );
    expect(f.snapshot()).toEqual(before);
  } finally {
    f.db.pragma('query_only = OFF');
  }
});

it('distinguishes an unchanged value and a rejected write from an effective edit', () => {
  const f = fixture();
  f.call('units.setSkipProcessing', f.input);
  const before = f.snapshot();
  f.call('units.setSkipProcessing', { ...f.input, operationId: 'unchanged' });
  const after = f.snapshot();
  expect(after.value).toBe(true);
  expect(after.histories).toEqual(before.histories);
  // A new receipt is a SQLite write, but it must not become a user-visible edit.
  expect(after.changes).toBeGreaterThan(before.changes);
  f.db.exec(
    "CREATE TRIGGER reject_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'coverage receipt failure'); END;",
  );
  const failedBefore = f.snapshot();
  expect(() =>
    f.call('units.setSkipProcessing', { ...f.input, skip: false, operationId: 'reject' }),
  ).toThrow('coverage receipt failure');
  const failedAfter = f.snapshot();
  expect(failedAfter.value).toBe(failedBefore.value);
  expect(failedAfter.histories).toEqual(failedBefore.histories);
  expect(
    f.db.prepare('SELECT 1 FROM edit_receipts WHERE operation_id=?').get('reject'),
  ).toBeUndefined();
  f.db.exec('DROP TRIGGER reject_receipt');
  f.reopen();
  expect(f.call<Unit>('units.get', { id: f.a.unit.id }).skipProcessing).toBe(true);
});

it.each(['missing frame', 'wrong manuscript', 'false no-change'] as const)(
  'rejects an effective write with %s, including after a same-ID retry',
  (fault) => {
    const f = fixture(),
      before = f.snapshot();
    const remember = history.rememberHistoryFrame;
    if (fault === 'missing frame')
      vi.spyOn(history, 'rememberHistoryFrame').mockImplementationOnce(() => {});
    if (fault === 'wrong manuscript')
      vi.spyOn(history, 'rememberHistoryFrame').mockImplementationOnce(
        (sessionId, edit, _scopes, options) => remember(sessionId, edit, [f.b.scope], options),
      );
    if (fault === 'false no-change') {
      const write = processing.setUnitsProcessing;
      vi.spyOn(processing, 'setUnitsProcessing').mockImplementationOnce((db, input) => ({
        ...write(db, input),
        undo: null,
      }));
    }
    f.call('units.setSkipProcessing', f.input);
    const after = f.snapshot();
    expect(after.value).toBe(true);
    expect(() => expectIndependentEdit(before, after, f.expected)).toThrow(
      'effective edit must register a frame',
    );
    f.call('units.setSkipProcessing', f.input);
    expect(f.snapshot()).toEqual(after);
    expect(() => expectIndependentEdit(before, f.snapshot(), f.expected)).toThrow();
  },
);
