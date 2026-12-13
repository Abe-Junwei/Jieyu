import { expect, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';

function deleted() {
  const f = fixture();
  writeFileSync(join(f.folder, 'other.wav'), 'other');
  const { id } = f.call<{ id: string }>('media.create', {
    relpath: 'other.wav',
    sha256: 'bb',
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
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
