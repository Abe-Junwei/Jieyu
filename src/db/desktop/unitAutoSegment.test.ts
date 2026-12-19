import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createDesktopClient } from './client';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import type { UnitAutoSegmentInput } from './unitAutoSegment';
import { createUnit, type Unit } from './units';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function seed() {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-vad-write-'));
  roots.push(dir);
  writeFileSync(join(dir, 'test.wav'), '');
  const { sessionId } = openDesktopSession(dir, [dir]);
  const call = (method: string, input: unknown) => callDesktopSession(sessionId, method, input);
  const createId = (method: string, input: unknown) => (call(method, input) as { id: string }).id;
  const mediaId = createId('media.create', { relpath: 'test.wav', sha256: 'aa', duration: 4 });
  const manuscriptId = createId('manuscripts.create', { title: { und: 'Clip' }, mediaId });
  const layerId = createId('layers.create', {
    manuscriptId,
    key: 'tx',
    name: { en: 'Transcript' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const scope = { manuscriptId, layerId, mediaId, durationMs: 4000, engine: 'silero' } as const;
  const db = requireDesktopSession(sessionId).db;
  const add = (startMs: number | null, endMs: number | null, text = '', speakerId?: string) =>
    createUnit(db, {
      layerId,
      startMs,
      endMs,
      text,
      ...(speakerId === undefined ? {} : { speakerId }),
    });
  const read = () => call('units.list', { layerId }) as Unit[];
  const history = () =>
    call('history.state', { scopeId: `manuscript/${manuscriptId}` }) as ReturnType<
      typeof import('./sessionHistory').historyState
    >;
  return { dir, sessionId, scope, db, call, createId, add, read, history };
}

it('protects all speakers, clips to free half-open spans, retries one receipt, and reopens with one batch', async () => {
  const { dir, sessionId, scope, call, createId, add, read, history } = seed();
  const speaker = createId('speakers.create', {
    operationId: globalThis.crypto.randomUUID(),
    name: 'Other',
  });
  const retained = add(1000, 1600, 'spoken');
  const untimed = add(null, null, 'untimed');
  const overlap = add(1400, 1800, 'other speaker', speaker);
  const before = read();
  const undoBefore = history().undo;
  const request: UnitAutoSegmentInput = {
    ...scope,
    candidates: [
      { startMs: 0, endMs: 1200 },
      { startMs: 500, endMs: 2200 },
      { startMs: 2200, endMs: 2750 },
      { startMs: 2500, endMs: 2900 }, // the remaining 150 ms is filtered
      { startMs: 3500, endMs: 5000 },
    ],
  };
  let first = true;
  let operationId = '';
  const client = createDesktopClient({
    async desktopCall(id, method, args) {
      const value = callDesktopSession(id, method, args);
      if (method === 'units.autoSegment' && first) {
        first = false;
        operationId = (args as { operationId: string }).operationId;
        throw new Error('lost reply');
      }
      return value;
    },
  });
  const added = await client.autoSegment(sessionId, request);
  expect(
    added.map(({ startMs, endMs, speakerId, text }) => [startMs, endMs, speakerId, text]),
  ).toEqual([
    [0, 1000, null, ''],
    [1800, 2200, null, ''],
    [2200, 2750, null, ''],
    [3500, 4000, null, ''],
  ]);
  expect(call('units.autoSegment', { ...request, operationId })).toEqual(added);
  expect(() => call('units.autoSegment', { ...request, operationId, engine: 'energy' })).toThrow(
    /conflict/,
  );
  expect(
    read()
      .filter((unit) => [retained.id, untimed.id, overlap.id].includes(unit.id))
      .map(({ id, text, startMs, endMs }) => ({ id, text, startMs, endMs })),
  ).toEqual(before.map(({ id, text, startMs, endMs }) => ({ id, text, startMs, endMs })));
  call('units.undo', { manuscriptId: scope.manuscriptId });
  expect(read()).toEqual(before);
  expect(history().undo).toEqual(undoBefore);
  expect(call('units.autoSegment', { ...scope, candidates: [], operationId: 'empty-run' })).toEqual(
    [],
  );
  expect(call('units.redo', { manuscriptId: scope.manuscriptId })).toEqual(added);
  const written = read();
  closeDesktopSession(sessionId);
  const reopened = openDesktopSession(dir, [dir]);
  expect(callDesktopSession(reopened.sessionId, 'units.list', { layerId: scope.layerId })).toEqual(
    written,
  );
});

it('rolls back inserts and shifts when a later insert or the receipt fails', () => {
  const { scope, db, call, read, history, add } = seed();
  add(2500, 3000, 'tail');
  const before = read();
  const historyBefore = history();
  const payload = {
    ...scope,
    candidates: [
      { startMs: 0, endMs: 700 },
      { startMs: 900, endMs: 1700 },
    ],
    operationId: 'failure',
  };
  db.exec(`CREATE TEMP TRIGGER fail_vad BEFORE INSERT ON units WHEN NEW.start_ms = 900
    BEGIN SELECT RAISE(ABORT, 'injected insert failure'); END;`);
  expect(() => call('units.autoSegment', payload)).toThrow(/injected insert failure/);
  expect(read()).toEqual(before);
  db.exec('DROP TRIGGER fail_vad');
  db.exec(`CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON edit_receipts
    BEGIN SELECT RAISE(ABORT, 'injected receipt failure'); END;`);
  expect(() => call('units.autoSegment', payload)).toThrow(/injected receipt failure/);
  expect(read()).toEqual(before);
  expect(history()).toEqual(historyBefore);
  db.exec('DROP TRIGGER fail_receipt');
  expect(call('units.autoSegment', payload)).toHaveLength(2);
});

it('rejects stale media and prevents undo or redo from erasing newer edits', () => {
  const { scope, db, call, createId, add, read } = seed();
  const payload = {
    ...scope,
    candidates: [
      { startMs: 0, endMs: 700 },
      { startMs: 900, endMs: 1700 },
    ],
    operationId: 'stale',
  };
  expect(() => call('units.autoSegment', { ...payload, durationMs: 3900 })).toThrow(/stale/);
  const created = call('units.autoSegment', payload) as Unit[];
  const prepared = call('units.prepareTextEdit', {
    unitId: created[1]!.id,
    textLayerId: scope.layerId,
  }) as import('./unitTextIdentity').UnitTextBasis;
  call('units.putTextDraft', {
    ...prepared,
    unitId: created[1]!.id,
    textLayerId: scope.layerId,
    rawInput: 'draft',
  });
  expect(() => call('units.undo', { manuscriptId: scope.manuscriptId })).toThrow(/stale/);
  expect(read()).toHaveLength(2);
  expect(read()[1]?.draftText).toBe('draft');
  db.prepare('DELETE FROM unit_text_drafts WHERE unit_id = ?').run(created[1]!.id);
  call('units.undo', { manuscriptId: scope.manuscriptId });
  const speaker = createId('speakers.create', {
    operationId: globalThis.crypto.randomUUID(),
    name: 'New speaker',
  });
  const later = add(1000, 1100, 'new', speaker);
  expect(() => call('units.redo', { manuscriptId: scope.manuscriptId })).toThrow(/stale/);
  expect(read()).toEqual([later]);
});
