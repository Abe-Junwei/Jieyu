import { afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../src/db/desktop/projectSession';
import { callDesktopFixture as call } from '../src/test/desktopLayerFixture';
import { refreshVersionDurations } from './mediaSourceDuration';
const { probe } = vi.hoisted(() => ({ probe: vi.fn() }));
vi.mock('./mediaProbe', () => ({ probeDesktopMedia: probe }));
const folders: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  probe.mockReset();
  for (const f of folders.splice(0)) rmSync(f, { recursive: true, force: true });
});
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-precise-source-'));
  folders.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const db = requireDesktopSession(sessionId).db;
  const source = (name: string, duration: number) => {
    writeFileSync(join(folder, name), name);
    const m = call(sessionId, 'media.create', {
      relpath: name,
      sha256: createHash('sha256').update(name).digest('hex'),
      duration,
    }) as { id: string };
    return (
      db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(m.id) as { id: string }
    ).id;
  };
  const a = source('old.wav', 2),
    b = source('new.wav', 1.5);
  const manuscript = call(sessionId, 'manuscripts.create', {
    title: { und: 'Precision' },
    assetId: a,
  }) as { id: string };
  return { folder, sessionId, db, a, b, manuscript };
}
it('refreshes rounded legacy duration facts before comparing and persists them through reopening', async () => {
  const f = fixture();
  probe.mockImplementation(async (_decoder, path: string) => ({
    status: 'ready',
    durationSec: path.endsWith('old.wav') ? 2.004 : 1.503,
  }));
  await refreshVersionDurations(f.sessionId, f.manuscript.id, f.b, 'ffmpeg');
  const p = call(f.sessionId, 'manuscripts.attachMediaPreview', {
    id: f.manuscript.id,
    assetId: f.b,
    intent: 'sameRecordingVersion',
  });
  expect(p).toMatchObject({
    before: { duration: 2.004 },
    source: { duration: 1.503 },
    toleranceExceeded: true,
  });
  resetDesktopSessions();
  const opened = openDesktopSession(f.folder, [f.folder]);
  expect(
    call(opened.sessionId, 'manuscripts.attachMediaPreview', {
      id: f.manuscript.id,
      assetId: f.b,
      intent: 'sameRecordingVersion',
    }),
  ).toMatchObject({
    before: { duration: 2.004 },
    source: { duration: 1.503 },
    toleranceExceeded: true,
  });
});
it('does not publish duration facts for a manuscript switched during the probes', async () => {
  const f = fixture();
  let finish!: () => void;
  const wait = new Promise<void>((resolve) => {
    finish = resolve;
  });
  probe.mockImplementation(async () => {
    await wait;
    return { status: 'ready', durationSec: 2.001 };
  });
  const pending = refreshVersionDurations(f.sessionId, f.manuscript.id, f.b, 'ffmpeg');
  const p = call(f.sessionId, 'manuscripts.attachMediaPreview', {
    id: f.manuscript.id,
    assetId: f.b,
  }) as { baseline: string };
  call(f.sessionId, 'manuscripts.attachMedia', {
    id: f.manuscript.id,
    assetId: f.b,
    baseline: p.baseline,
  });
  finish();
  await expect(pending).rejects.toThrow('stale');
  expect(f.db.prepare('SELECT duration FROM media ORDER BY duration').all()).toEqual([
    { duration: 1.5 },
    { duration: 2 },
  ]);
});
