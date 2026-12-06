import { afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../src/db/desktop/projectSession';
import { callDesktopFixture as call } from '../src/test/desktopLayerFixture';
import { probeSourceAudioDuration } from './mediaSourceDuration';
import { prepareAssetCandidate } from '../src/db/desktop/projectAssetCandidates';
import { desktopSessionEpoch } from '../src/db/desktop/projectSession';
import { getProjectAsset } from '../src/db/desktop/projectAssets';
import { callDesktopSessionWithVerifiedFiles } from '../src/db/desktop/desktopCall';
import { getManuscript } from '../src/db/desktop/manuscripts';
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
const verified = (session: string, method: string, input: unknown) =>
  callDesktopSessionWithVerifiedFiles(
    session,
    method,
    input,
    undefined,
    0,
    () => true,
    (file) => probeSourceAudioDuration('ffmpeg', file),
  );
for (const state of ['missing', 'corrupt'] as const) {
  it(`replaces a ${state} old original using its saved digest and duration without probing old bytes`, async () => {
    const f = fixture();
    const backup = join(f.folder, 'original-backup.wav');
    writeFileSync(backup, 'old.wav');
    const candidateId = await prepareAssetCandidate(
      { sessionId: f.sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder: f.folder },
      backup,
      () => true,
    );
    if (state === 'missing') rmSync(join(f.folder, 'old.wav'));
    else writeFileSync(join(f.folder, 'old.wav'), 'damaged');
    probe.mockImplementation(async (_decoder, file: string) => ({
      status: 'ready',
      durationSec: file.endsWith('old.wav') ? 2 : 8,
    }));
    await expect(
      verified(f.sessionId, 'manuscripts.attachMediaPreview', {
        id: f.manuscript.id,
        assetId: f.a,
      }),
    ).resolves.toMatchObject({ before: { duration: 2 } });
    expect(probe).not.toHaveBeenCalled();
    const input = { id: f.manuscript.id, assetId: f.b, intent: 'sameRecordingVersion' };
    const preview = (await verified(f.sessionId, 'manuscripts.attachMediaPreview', input)) as {
      baseline: string;
    };
    expect(preview).toMatchObject({
      before: { duration: 2 },
      audioDurationSec: 8,
      differenceSeconds: 6,
    });
    await verified(f.sessionId, 'manuscripts.attachMedia', {
      ...input,
      confirmed: true,
      baseline: preview.baseline,
    });
    expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b);
    for (const args of probe.mock.calls)
      expect(args[1]).toBe(realpathSync(join(f.folder, 'new.wav')));
    const history = call(f.sessionId, 'history.state', {
      scopeId: `manuscript/${f.manuscript.id}`,
    });
    await expect(
      verified(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id }),
    ).rejects.toThrow();
    expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b);
    expect(
      call(f.sessionId, 'history.state', { scopeId: `manuscript/${f.manuscript.id}` }),
    ).toEqual(history);
    await verified(f.sessionId, 'assets.reconnect', {
      assetId: f.a,
      assetExpectedRevision: getProjectAsset(f.db, f.a).asset.metadata_revision,
      candidateId,
      operationId: `restore-${state}`,
    });
    await verified(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
    expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a);
    await verified(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
    expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b);
    resetDesktopSessions();
    const reopened = openDesktopSession(f.folder, [f.folder]);
    expect(
      getManuscript(requireDesktopSession(reopened.sessionId).db, f.manuscript.id)?.assetId,
    ).toBe(f.b);
  });
}
it.each([1250, 1251])(
  'uses the candidate audio endpoint (not its longer picture duration), with equality allowed: %s ms',
  async (endMs) => {
    const f = fixture();
    f.db
      .prepare(
        'UPDATE media SET duration=4 WHERE id=(SELECT media_id FROM project_assets WHERE id=?)',
      )
      .run(f.b);
    const layer = call(f.sessionId, 'layers.create', {
      manuscriptId: f.manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string };
    const unit = call(f.sessionId, 'units.create', {
      layerId: layer.id,
      startMs: 0,
      endMs,
      text: 'unchanged',
    });
    probe.mockResolvedValue({ status: 'ready', durationSec: 1.25 });
    const input = { id: f.manuscript.id, assetId: f.b, intent: 'sameRecordingVersion' };
    const preview = (await verified(f.sessionId, 'manuscripts.attachMediaPreview', input)) as {
      baseline: string;
    };
    expect(preview).toMatchObject({
      durationMs: 1250,
      recoverableOutside: endMs > 1250,
      source: { duration: 4 },
      audioDurationSec: 1.25,
    });
    const submitted = verified(f.sessionId, 'manuscripts.attachMedia', {
      ...input,
      baseline: preview.baseline,
      confirmed: true,
    });
    if (endMs > 1250) await expect(submitted).rejects.toThrow('times');
    else {
      await expect(submitted).resolves.toMatchObject({ assetId: f.b });
      await verified(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
      expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a);
      await verified(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
      expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b);
    }
    expect(call(f.sessionId, 'units.list', { layerId: layer.id })).toEqual([unit]);
    resetDesktopSessions();
    const reopened = openDesktopSession(f.folder, [f.folder]);
    expect(
      getManuscript(requireDesktopSession(reopened.sessionId).db, f.manuscript.id)?.assetId,
    ).toBe(endMs > 1250 ? f.a : f.b);
    expect(call(reopened.sessionId, 'units.list', { layerId: layer.id })).toEqual([unit]);
    expect(
      requireDesktopSession(reopened.sessionId)
        .db.prepare(
          'SELECT duration FROM media WHERE id=(SELECT media_id FROM project_assets WHERE id=?)',
        )
        .get(f.b),
    ).toEqual({ duration: 4 });
  },
);
it('rejects a candidate changed while probing and writes no binding', async () => {
  const f = fixture();
  probe.mockImplementation(async () => {
    writeFileSync(join(f.folder, 'new.wav'), 'changed');
    return { status: 'ready', durationSec: 2 };
  });
  await expect(
    verified(f.sessionId, 'manuscripts.attachMediaPreview', {
      id: f.manuscript.id,
      assetId: f.b,
      intent: 'sameRecordingVersion',
    }),
  ).rejects.toThrow('stale');
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a);
});

it.each([
  { duration: 0.29, endMs: 290, outside: false },
  { duration: 1.249999, endMs: 1250, outside: true },
])(
  'keeps equality without rounding a genuinely short audio endpoint upward: $duration seconds',
  async ({ duration, endMs, outside }) => {
    const f = fixture();
    const layer = call(f.sessionId, 'layers.create', {
      manuscriptId: f.manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string };
    call(f.sessionId, 'units.create', { layerId: layer.id, startMs: 0, endMs, text: 'retained' });
    probe.mockResolvedValue({ status: 'ready', durationSec: duration });
    const input = { id: f.manuscript.id, assetId: f.b, intent: 'sameRecordingVersion' };
    const preview = (await verified(f.sessionId, 'manuscripts.attachMediaPreview', input)) as {
      baseline: string;
    };
    expect(preview).toMatchObject({ recoverableOutside: outside });
    const submit = verified(f.sessionId, 'manuscripts.attachMedia', {
      ...input,
      baseline: preview.baseline,
      confirmed: true,
    });
    if (outside) await expect(submit).rejects.toThrow('times');
    else await expect(submit).resolves.toMatchObject({ assetId: f.b });
  },
);
