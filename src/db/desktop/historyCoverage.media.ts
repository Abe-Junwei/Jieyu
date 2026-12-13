import { expect, vi } from 'vitest';
import { change } from './historyCoverage.layers';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { assetBytesHash } from './projectAssetFiles';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';

function deleted() {
  const f = fixture();
  writeFileSync(join(f.folder, 'other.wav'), 'other');
  const { id } = f.call<{ id: string }>('media.create', {
    relpath: 'other.wav',
    sha256: assetBytesHash(Buffer.from('other')),
    duration: 1,
  });
  f.call('media.delete', { id });
  return { f, id };
}
function reminder(f: ReturnType<typeof fixture>, id: string, read: () => string | null) {
  expect(read()).toBeNull();
  return {
    db: f.db,
    sessionId: f.sessionId,
    input: { id },
    capture: () => captureCoverage(f.db, read() !== null, f.histories()),
    expected: f.expected,
  };
}
function retained(f: ReturnType<typeof fixture>, read: () => string | null, stamp: string | null) {
  expect(stamp).toEqual(expect.any(String));
  f.call('history.redo', f.request(f.b.scope, 'redo', 'redo-b'));
  f.call('history.undo', f.request(f.b.scope, 'undo', 'undo-b'));
  expect(read()).toBe(stamp);
  f.reopen();
  expect(read()).toBe(stamp);
}
export const coverageScenarios = {
  'media.delete|linked|desktop:call': async (verify) => {
    const f = fixture(),
      id = f.media.id;
    const deletedId = f.c.scope.slice(11);
    f.call('manuscripts.delete', { id: deletedId });
    f.call('manuscripts.showReminder', { id: deletedId });
    const read = () =>
      f.call<{ alreadyDeleted: boolean; manuscripts: { id: string; alreadyDeleted: boolean }[] }>(
        'media.previewDelete',
        { id },
      );
    const before = read();
    const input = { id, operationId: 'media-delete' };
    const capture = () =>
      captureCoverage(
        f.db,
        read().manuscripts.filter((row) => row.alreadyDeleted).length,
        f.histories(),
      );
    const result = verify({
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture,
      expected: {
        operationId: input.operationId,
        kind: 'mediaLifecycle',
        scopes: [f.projectScope, f.a.scope, f.b.scope, f.c.scope],
        value: 3,
      },
    });
    expect(result).toMatchObject({ id });
    const saved = capture();
    expect(f.call('media.delete', input)).toEqual(result);
    expect(capture()).toEqual(saved);
    await callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'history.undo',
      f.request(f.a.scope, 'undo', 'undo-media'),
    );
    expect(read()).toEqual(before);
    expect(f.call('manuscripts.listDeleted')).toMatchObject([
      { id: deletedId, reminderShownAt: expect.any(String) },
    ]);
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-media'));
    const jump = async (frameId: string, operationId: string) => {
      const scopeId = f.projectScope;
      const { epoch, revisions } = f.call<{ epoch: number; revisions: Record<string, number> }>(
        'history.readSummary',
        { scopeId },
      );
      await callDesktopSessionWithVerifiedFiles(f.sessionId, 'history.jump', {
        scopeId,
        epoch,
        revisions,
        target: { kind: 'after', frameId },
        operationId,
      });
    };
    const frames = f.state(f.projectScope).undo;
    await jump(frames.at(-2)!.frameId, 'jump-media-back');
    expect(read()).toEqual(before);
    await jump(frames.at(-1)!.frameId, 'jump-media-forward');
    expect(capture().value).toBe(3);
    f.reopen();
    expect(read().alreadyDeleted).toBe(true);
    expect(capture().value).toBe(3);
  },
  'media.restoreRegistered|deleted|desktop:call': (verify) => {
    const { f, id } = deleted();
    const reminder = f.call('media.showReminder', { id });
    const list = () => f.call<{ id: string }[]>('media.listDeleted');
    const input = { id, operationId: 'media-restore' };
    const capture = () => captureCoverage(f.db, list(), f.histories());
    expect(
      verify({
        db: f.db,
        sessionId: f.sessionId,
        input,
        capture,
        expected: {
          operationId: input.operationId,
          kind: 'mediaLifecycle',
          scopes: [f.projectScope],
          value: [],
        },
      }),
    ).toEqual({ id });
    const saved = capture();
    expect(f.call('media.restoreRegistered', input)).toEqual({ id });
    expect(capture()).toEqual(saved);
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-media-restore'));
    expect(list()).toMatchObject([reminder]);
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-media-restore'));
    f.reopen();
    expect(list()).toEqual([]);
    expect(f.call('media.list')).toContainEqual(expect.objectContaining({ id }));
  },

  'media.create|register|desktop:call': async (verify) => {
    const f = fixture();
    const bytes = Buffer.from('registered media');
    const file = join(f.folder, 'demo.wav');
    writeFileSync(file, bytes);
    const list = () => f.call<{ id: string; relpath: string }[]>('media.list');
    const c = change(
      f,
      { relpath: 'demo.wav', duration: 1, sha256: assetBytesHash(bytes) },
      () => list().length,
      2,
      'projectAsset',
    );
    const result = verify(c.effect) as { id: string };
    expect(f.call('media.create', c.effect.input)).toEqual(result);
    const asset = () =>
      f.db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(result.id);
    const saved = asset();
    expect(saved).toBeDefined();
    f.call('history.undo', f.request(f.projectScope, 'undo', 'remove-registration'));
    expect(list()).toMatchObject([{ id: f.media.id }]);
    expect(asset()).toBeUndefined();
    expect(readFileSync(file)).toEqual(bytes);
    const redo = f.request(f.projectScope, 'redo', 'restore-registration');
    writeFileSync(file, 'changed');
    const history = f.histories();
    await expect(
      callDesktopSessionWithVerifiedFiles(f.sessionId, 'history.redo', redo),
    ).rejects.toThrow(/corrupt/);
    expect(f.histories()).toEqual(history);
    writeFileSync(file, bytes);
    await callDesktopSessionWithVerifiedFiles(f.sessionId, 'history.redo', redo);
    expect(asset()).toEqual(saved);
    f.reopen();
    expect(list()).toContainEqual(result);
    expect(asset()).toEqual(saved);
  },
  'media.reregister|created|desktop:call': (verify) => {
    const f = fixture();
    writeFileSync(join(f.folder, 'again.wav'), 'reregister');
    const c = change(
      f,
      { relpath: 'again.wav', duration: 1 },
      () => f.call<unknown[]>('media.list').length,
      2,
      'projectAsset',
    );
    const result = verify(c.effect) as { status: string; id: string };
    expect(result.status).toBe('created');
    c.replay(() => expect(f.call('media.reregister', c.effect.input)).toEqual(result));
    expect(f.call('media.list')).toContainEqual(
      expect.objectContaining({ id: result.id, relpath: 'again.wav' }),
    );
    f.call('media.delete', { id: result.id });
    const history = f.histories();
    expect(f.call('media.reregister', { relpath: 'again.wav', duration: 1 })).toEqual({
      status: 'choose',
      ids: [result.id],
    });
    expect(f.histories()).toEqual(history);
  },

  'media.showReminder|first|desktop:call': (verify) => {
    const { f, id } = deleted();
    const read = () =>
      f.call<{ reminderShownAt: string | null }[]>('media.listDeleted')[0]!.reminderShownAt;
    const effect = reminder(f, id, read);
    expect(verify(effect)).toEqual({ id, reminderShownAt: read() });
    const stamp = read();
    expect(f.call('media.showReminder', { id })).toEqual({ id, reminderShownAt: stamp });
    retained(f, read, stamp);
  },
  'manuscripts.showReminder|first|desktop:call': (verify) => {
    const f = fixture(),
      id = f.c.scope.slice(11);
    f.call('manuscripts.delete', { id });
    const read = () =>
      f.call<{ reminderShownAt: string | null }[]>('manuscripts.listDeleted')[0]!.reminderShownAt;
    const effect = reminder(f, id, read);
    expect(verify(effect)).toEqual({ id, reminderShownAt: read() });
    const stamp = read();
    expect(f.call('manuscripts.showReminder', { id })).toEqual({ id, reminderShownAt: stamp });
    retained(f, read, stamp);
  },

  'media.list|active|desktop:call': (verify) => {
    const { f, id } = deleted();
    expect(verify(readEffect(f))).toMatchObject([
      { id: f.media.id, relpath: 'audio.wav', duration: 2 },
    ]);
    expect(f.call('media.listDeleted')).toMatchObject([{ id }]);
  },
  'media.listDeleted|retention|desktop:call': (verify) => {
    const { f, id } = deleted();
    expect(verify(readEffect(f))).toMatchObject([
      { id, relpath: 'other.wav', reminderShownAt: null, retainUntil: expect.any(String) },
    ]);
    expect(f.call('media.previewDelete', { id })).toMatchObject({ alreadyDeleted: true });
  },
  'media.previewDelete|linked|desktop:call': (verify) => {
    const f = fixture();
    const ids = [f.a, f.b, f.c].map((m) => m.scope.slice(11)).sort();
    expect(verify(readEffect(f, { id: f.media.id }))).toMatchObject({
      id: f.media.id,
      alreadyDeleted: false,
      running: false,
      manuscripts: ids.map((id) => ({ id, alreadyDeleted: false, retainUntil: null })),
    });
    expect(f.call('media.list')).toMatchObject([{ id: f.media.id }]);
  },
  'deletion.listDue|week|desktop:call': (verify) => {
    const { f, id } = deleted();
    const manuscript = f.c.scope.slice(11);
    f.call('manuscripts.delete', { id: manuscript });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-13T00:00:00.000Z'));
      const cutoff = '2026-12-20T00:00:00.000Z';
      f.db.prepare('UPDATE media SET retain_until=? WHERE id=?').run(cutoff, id);
      f.db
        .prepare('UPDATE manuscripts SET retain_until=? WHERE id=?')
        .run('2026-12-20T00:00:00.001Z', manuscript);
      expect(verify(readEffect(f))).toMatchObject([
        { id, target: 'media', retainUntil: cutoff, removable: false },
      ]);
      vi.setSystemTime(new Date('2026-12-13T00:00:00.001Z'));
      expect(f.call('deletion.listDue')).toMatchObject([
        { id: manuscript, target: 'manuscript' },
        { id, target: 'media' },
      ]);
    } finally {
      vi.useRealTimers();
    }
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void | Promise<void>>;
