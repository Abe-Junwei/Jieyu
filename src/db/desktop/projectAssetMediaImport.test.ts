import { listActiveMedia } from './media';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { DesktopMediaProbe } from '../../desktop/mediaQualification';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { callDesktopSession, callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { requalifyUnavailableAssets } from './projectAssetImport';
import {
  desktopSessionEpoch,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { prepareAssetCandidate } from './projectAssetCandidates';
import type { AssetSnapshot } from './projectAssets';
import { exportDesktopJym, importDesktopJym } from './projectExchange';
import { openProject } from './openProject';
import { saveDailyProjectBackup } from './dailyBackup';
const roots: string[] = [];
const folder = () => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-media-import-'));
  roots.push(root);
  return root;
};
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture(filename = 'clip.mp4') {
  const root = folder();
  const { sessionId } = openDesktopSession(root, [root]);
  const db = () => requireDesktopSession(sessionId).db;
  declareFixtureRoles(db());
  const source = join(root, filename);
  writeFileSync(source, 'synthetic media bytes');
  const scope = () => ({ sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder: root });
  const call = <T = unknown>(method: string, input: unknown = {}) =>
    callDesktopSession(sessionId, method, input) as T;
  const prepare = (value: DesktopMediaProbe) =>
    prepareAssetCandidate(
      scope(),
      source,
      () => true,
      async () => value,
    );
  const input = (candidateId: string) => ({
    candidateId,
    operationId: randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Clip' } },
    association: null,
  });
  return { root, source, db, call, prepare, input, sessionId };
}
it('persists shared media identity, independent assets and qualification through reopen, package and daily backup', async () => {
  const f = fixture();
  const firstInput = f.input(await f.prepare({ status: 'ready', durationSec: 1 }));
  const first = f.call<AssetSnapshot>('assets.import', firstInput);
  const second = f.call<AssetSnapshot>(
    'assets.import',
    f.input(await f.prepare({ status: 'ready', durationSec: 1 })),
  );
  expect(first.asset.media_qualification_status).toBe('ready');
  expect(second.asset.id).not.toBe(first.asset.id);
  expect(second.asset.media_id).toBe(first.asset.media_id);
  expect(f.db().prepare('SELECT count(*) AS n FROM media').get()).toEqual({ n: 1 });
  expect(f.db().prepare('SELECT count(*) AS n FROM attachment_files').get()).toEqual({ n: 0 });
  f.call('reopen');
  expect(f.call('assets.get', { assetId: first.asset.id })).toEqual(first);
  expect(f.call('assets.import', firstInput)).toEqual(first);
  const packed = exportDesktopJym(f.db(), f.root);
  const backup = saveDailyProjectBackup({
    db: f.db(),
    folder: f.root,
    backupDir: folder(),
    now: new Date('2026-12-06T12:00:00Z'),
  });
  for (const bytes of [packed, readFileSync(backup)]) {
    const restored = folder();
    importDesktopJym(restored, bytes);
    const opened = openProject(restored);
    try {
      expect(
        opened.db
          .prepare('SELECT media_qualification_status,media_id FROM project_assets WHERE id=?')
          .get(first.asset.id),
      ).toEqual({ media_qualification_status: 'ready', media_id: first.asset.media_id });
      const media = opened.db
        .prepare('SELECT relpath,duration FROM media WHERE id=?')
        .get(first.asset.media_id) as { relpath: string; duration: number };
      expect(media.duration).toBe(1);
      expect(readFileSync(join(restored, media.relpath))).toEqual(readFileSync(f.source));
    } finally {
      opened.close();
    }
  }
});
it('stores a qualified QuickTime asset in the existing managed media format and preserves its container and bytes without a source label', async () => {
  const f = fixture('clip.mov');
  const asset = f.call<AssetSnapshot>(
    'assets.import',
    f.input(await f.prepare({ status: 'ready', durationSec: 2 })),
  );
  f.call('reopen');
  const file = f
    .db()
    .prepare('SELECT relpath, filename FROM media WHERE id=?')
    .get(asset.asset.media_id) as {
    relpath: string;
    filename: string;
  };
  expect(file.filename).toBe('media.mov');
  expect(file.relpath).toMatch(/^media\/[a-f0-9]{64}\.mp4$/);
  expect(readFileSync(join(f.root, file.relpath))).toEqual(readFileSync(f.source));
});

it.each(['no-audio', 'unsupported-or-damaged', 'unknown-duration', 'unavailable'] as const)(
  'keeps %s as an attachment with a durable reason',
  async (status) => {
    const f = fixture();
    const saved = f.call<AssetSnapshot>('assets.import', f.input(await f.prepare({ status })));
    f.call('reopen');
    expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id }).asset).toMatchObject({
      media_qualification_status: status,
      media_id: null,
    });
    expect(saved.asset.file_id).not.toBeNull();
    expect(f.db().prepare('SELECT count(*) AS n FROM media').get()).toEqual({ n: 0 });
  },
);
it('promotes an unavailable recording on the next catalog read and leaves a missing file unavailable', async () => {
  const f = fixture();
  const saved = f.call<AssetSnapshot>(
    'assets.import',
    f.input(await f.prepare({ status: 'unavailable' })),
  );
  writeFileSync(f.source, 'a different recording');
  const missing = f.call<AssetSnapshot>(
    'assets.import',
    f.input(await f.prepare({ status: 'unavailable' })),
  );
  const gone = f
    .db()
    .prepare('SELECT relpath FROM attachment_files WHERE id=?')
    .get(missing.asset.file_id) as {
    relpath: string;
  };
  rmSync(join(f.root, gone.relpath));
  let probes = 0;
  const catalog = await callDesktopSessionWithVerifiedFiles(
    f.sessionId,
    'assets.catalog',
    {},
    undefined,
    0,
    () => true,
    undefined,
    async () => {
      probes += 1;
      return { status: 'ready', durationSec: 2.5 };
    },
  );
  expect(probes).toBe(1);
  const ready = (catalog as { asset: AssetSnapshot['asset'] }[]).find(
    (item) => item.asset.id === saved.asset.id,
  )?.asset;
  expect(ready).toMatchObject({
    media_qualification_status: 'ready',
    file_id: null,
    media_id: expect.any(String),
  });
  expect(f.db().prepare('SELECT duration FROM media WHERE id=?').get(ready?.media_id)).toEqual({
    duration: 2.5,
  });
  expect(
    f.call<AssetSnapshot>('assets.get', { assetId: missing.asset.id }).asset
      .media_qualification_status,
  ).toBe('unavailable');
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id }).asset).toMatchObject({
    media_id: ready?.media_id,
    media_qualification_status: 'ready',
  });
  await requalifyUnavailableAssets(f.db(), f.root, async () => ({ status: 'no-audio' }));
  expect(
    f.call<AssetSnapshot>('assets.get', { assetId: missing.asset.id }).asset
      .media_qualification_status,
  ).toBe('unavailable');
});

it('does not re-probe a file already marked unsupported-or-damaged on subsequent reads', async () => {
  const f = fixture();
  const saved = f.call<AssetSnapshot>(
    'assets.import',
    f.input(await f.prepare({ status: 'unavailable' })),
  );
  f.db()
    .prepare(
      `UPDATE project_assets SET media_qualification_status='unsupported-or-damaged' WHERE id=?`,
    )
    .run(saved.asset.id);
  let probes = 0;
  await requalifyUnavailableAssets(f.db(), f.root, async () => {
    probes += 1;
    return { status: 'ready', durationSec: 10 };
  });
  expect(probes).toBe(0);
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id }).asset).toMatchObject({
    media_qualification_status: 'unsupported-or-damaged',
    media_id: null,
  });
});

it('rolls qualification, media, asset and history back when the receipt fails, and permits a fresh retry', async () => {
  const f = fixture();
  const input = f.input(await f.prepare({ status: 'ready', durationSec: 1 }));
  f.db().exec(
    "CREATE TEMP TRIGGER fail_import BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  expect(() => f.call('assets.import', input)).toThrow('receipt failed');
  for (const table of ['media', 'project_assets', 'edit_receipts'])
    expect(f.db().prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
  f.db().exec('DROP TRIGGER fail_import');
  const saved = f.call<AssetSnapshot>('assets.import', input);
  f.call('reopen');
  expect(f.call('assets.get', { assetId: saved.asset.id })).toEqual(saved);
});

it('promotes an explicitly reused attachment after a successful retry and replays both identities', async () => {
  const f = fixture();
  const old = f.call<AssetSnapshot>(
    'assets.import',
    f.input(await f.prepare({ status: 'unavailable' })),
  );
  const candidateId = await f.prepare({ status: 'ready', durationSec: 1 });
  const saved = f.call<AssetSnapshot>('assets.import', {
    candidateId,
    operationId: randomUUID(),
    choice: {
      kind: 'reuse',
      assetId: old.asset.id,
      assetExpectedRevision: old.asset.metadata_revision,
    },
    association: null,
  });
  expect(saved.asset.id).toBe(old.asset.id);
  expect(saved.asset.file_id).toBeNull();
  expect(saved.asset.media_id).not.toBeNull();
  expect(saved.asset.media_qualification_status).toBe('ready');
  const project = f.call<{ id: string }>('project.get');
  const scopeId = `project/${project.id}`;
  const replay = (direction: 'undo' | 'redo') => {
    const state = f.call<{
      revision: number;
      undo: { frameId: string }[];
      redo: { frameId: string }[];
    }>('history.state', { scopeId });
    f.call(`history.${direction}`, {
      scopeId,
      frameId: state[direction].at(-1)!.frameId,
      revisions: { [scopeId]: state.revision },
      operationId: randomUUID(),
    });
  };
  replay('undo');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: old.asset.id }).asset).toMatchObject({
    file_id: old.asset.file_id,
    media_id: null,
    media_qualification_status: 'unavailable',
  });
  replay('redo');
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: old.asset.id }).asset).toMatchObject({
    file_id: null,
    media_id: saved.asset.media_id,
    media_qualification_status: 'ready',
  });
});

it('retires a promoted attachment only after its last reference and history hold disappear', async () => {
  const f = fixture();
  const save = async () =>
    f.call<AssetSnapshot>('assets.import', f.input(await f.prepare({ status: 'unavailable' })));
  const a = await save(),
    b = await save();
  const state = () =>
    f.db().prepare('SELECT state FROM attachment_files WHERE id=?').get(a.asset.file_id);
  const promote = (id: string) =>
    requalifyUnavailableAssets(
      f.db(),
      f.root,
      async () => ({ status: 'ready', durationSec: 2 }),
      () => true,
      id,
    );
  await promote(a.asset.id);
  expect(state()).toEqual({ state: 'ready' });
  await promote(b.asset.id);
  expect(state()).toEqual({ state: 'cleanup_pending' });
  const { sweepUnheldAttachments } = await import('./attachments');
  const sweep = () =>
    sweepUnheldAttachments(f.db(), f.root, async (file) => {
      rmSync(file);
      return 'moved';
    });
  await sweep();
  expect(state()).toEqual({ state: 'cleanup_pending' });
  const dest = folder();
  importDesktopJym(dest, exportDesktopJym(f.db(), f.root));
  const restored = openProject(dest);
  try {
    expect(restored.db.prepare('SELECT id FROM attachment_files').all()).toEqual([]);
    expect(restored.db.prepare('SELECT id FROM media').all()).toHaveLength(1);
    expect(restored.db.prepare('SELECT DISTINCT media_id FROM project_assets').all()).toHaveLength(
      1,
    );
  } finally {
    restored.close();
  }
  const { expireAndSweepAttachments } = await import('./projectSession');
  await expireAndSweepAttachments(async (file) => {
    rmSync(file);
    return 'moved';
  });
  f.call('reopen');
  expect(state()).toBeUndefined();
});

it.each(['no-audio', 'unavailable'] as const)(
  'keeps silent manuscript playback after reuse probes as %s',
  async (status) => {
    const f = fixture();
    const first = f.call<AssetSnapshot>(
      'assets.import',
      f.input(await f.prepare({ status: 'ready-video-only', durationSec: 2 })),
    );
    const assetId = first.asset.id;
    const manuscript = f.call<{ id: string }>('manuscripts.create', {
      title: { und: 'Silent' },
      assetId,
    });
    const input = {
      ...f.input(await f.prepare({ status })),
      choice: { kind: 'reuse', assetId, assetExpectedRevision: first.asset.metadata_revision },
    };
    f.call('assets.import', input);
    f.call('reopen');
    expect(f.call('manuscripts.list')).toContainEqual(
      expect.objectContaining({ id: manuscript.id, assetId, videoOnly: true }),
    );
    expect(f.call('assets.get', { assetId })).toEqual(first);
    expect(f.call('assets.import', input)).toEqual(first);
    expect(listActiveMedia(f.db())).toContainEqual(
      expect.objectContaining({ id: first.asset.media_id, duration: 2 }),
    );
  },
);

it('blocks demoting a promoted silent source used by a newer manuscript', async () => {
  const f = fixture();
  const old = f.call<AssetSnapshot>(
    'assets.import',
    f.input(await f.prepare({ status: 'no-audio' })),
  );
  const assetId = old.asset.id;
  const saved = f.call<AssetSnapshot>('assets.import', {
    ...f.input(await f.prepare({ status: 'ready-video-only', durationSec: 2 })),
    choice: { kind: 'reuse', assetId, assetExpectedRevision: old.asset.metadata_revision },
  });
  const manuscript = f.call<{ id: string }>('manuscripts.create', {
    title: { und: 'Silent' },
    assetId,
  });
  const scopeId = 'project/' + f.call<{ id: string }>('project.get').id;
  const state = f.call<{ revision: number; undo: { frameId: string }[] }>('history.state', {
    scopeId,
  });
  expect(() =>
    f.call('history.undo', {
      scopeId,
      frameId: state.undo.at(-1)!.frameId,
      revisions: { [scopeId]: state.revision },
      operationId: randomUUID(),
    }),
  ).toThrow('asset undo is stale');
  expect(f.call('history.state', { scopeId })).toEqual(state);
  f.call('reopen');
  expect(f.call('assets.get', { assetId })).toEqual(saved);
  expect(f.call('manuscripts.list')).toContainEqual(
    expect.objectContaining({ id: manuscript.id, assetId, videoOnly: true }),
  );
});
