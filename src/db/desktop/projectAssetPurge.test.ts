import { desktopMediaPlayUrl, desktopRecordingImportUrl } from './mediaUrl';
import {
  bindDesktopMediaSession,
  releaseDesktopMediaSession,
  resetDesktopMediaGrants,
} from '../../desktop/skeleton/desktopMediaGrant';
import { openProject, readExistingProjectIdentity } from './openProject';
import { assetPurgePending } from './projectAssetPurgeReceipt';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  renameSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { callDesktopSession } from './desktopCall';
import {
  desktopSessionEpoch,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
  sweepCurrentAttachments,
  closeDesktopSession,
} from './projectSession';
import { prepareAssetCandidate } from './projectAssetCandidates';
import type { AssetSnapshot } from './projectAssets';
import type { AssetLifecycleEdit } from './projectAssetLifecycle';
import type { AssetPurgeResult, previewAssetPurge } from './projectAssetPurge';
import type { MediaTrash } from './mediaCleanup';
import { holdAssetFile } from './projectAssetReferences';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { exportDesktopJym, exportDesktopJyt, importDesktopJyt } from './projectExchange';
import { createDesktopClient } from './client';
import { assetBytesHash, publishManagedBytes } from './projectAssetFiles';
import { createMedia } from './media';
import { registerSourceAsset } from './projectAssets';
const roots: string[] = [];
const start = '2026-01-01T00:00:00.000Z';
const day = (n: number) => new Date(Date.parse(start) + n * 86400000).toISOString();
afterEach(() => {
  resetDesktopSessions();
  resetDesktopMediaGrants();
  vi.useRealTimers();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
async function fixture(
  clearHistory = true,
  kind: 'attachment' | 'source' | 'media' = 'attachment',
  remind = true,
) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-purge-'));
  roots.push(folder);
  let { sessionId } = openDesktopSession(folder, [folder]);
  const db = () => requireDesktopSession(sessionId).db;
  declareFixtureRoles(db());
  const source = join(folder, 'original.txt'),
    bytes = Buffer.from('original bytes'),
    digest = assetBytesHash(bytes);
  writeFileSync(source, bytes);
  const call = <T = unknown>(method: string, input: unknown = {}, trash?: MediaTrash) =>
    callDesktopSession(sessionId, method, input, trash) as T;
  let saved: AssetSnapshot;
  const prepare = () =>
    prepareAssetCandidate(
      { sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder },
      source,
      () => true,
    );
  if (kind === 'attachment') {
    const candidateId = await prepare();
    saved = call<AssetSnapshot>('assets.import', {
      candidateId,
      operationId: randomUUID(),
      choice: { kind: 'new', information: { displayName: 'Retained original' } },
    });
  } else {
    const relpath = kind === 'media' ? `media/${digest}.wav` : `sources/${digest}.eaf`;
    publishManagedBytes(folder, relpath, bytes);
    if (kind === 'media')
      createMedia(db(), folder, {
        relpath,
        sha256: digest,
        duration: 1,
        filename: 'Retained original',
      });
    else
      registerSourceAsset(
        db(),
        { relpath, sha256: digest, format: 'eaf' },
        'Retained original',
        bytes.length,
      );
    const row = db().prepare('SELECT id FROM project_assets').get() as { id: string };
    saved = call<AssetSnapshot>('assets.get', { assetId: row.id });
  }
  const get = () => call<AssetSnapshot>('assets.get', { assetId: saved.asset.id });
  const input = (): AssetLifecycleEdit => ({
    assetId: saved.asset.id,
    assetExpectedRevision: get().asset.metadata_revision,
    assetExpectedGeneration: get().asset.lifecycle_generation,
    operationId: randomUUID(),
  });
  call('assets.delete', input());
  vi.setSystemTime(day(30));
  if (remind) call('assets.reminder', input());
  vi.setSystemTime(day(37));
  const restart = () => {
    closeDesktopSession(sessionId);
    readExistingProjectIdentity(folder);
    sessionId = openDesktopSession(folder, [folder]).sessionId;
  };
  if (clearHistory) restart();
  const absolute = join(
    folder,
    kind === 'attachment'
      ? `attachments/objects/${digest}`
      : kind === 'media'
        ? `media/${digest}.wav`
        : `sources/${digest}.eaf`,
  );
  const purge = (request = input(), trash?: MediaTrash) =>
    call<Promise<AssetPurgeResult>>('assets.purge', request, trash);
  const preview = () =>
    call<ReturnType<typeof previewAssetPurge>>('assets.previewPurge', { assetId: saved.asset.id });
  return {
    folder,
    get sessionId() {
      return sessionId;
    },
    restart,
    source,
    bytes,
    digest,
    saved,
    db,
    get,
    call,
    input,
    purge,
    preview,
    absolute,
    prepare,
  };
}
it('allows immediate manual purge without a reminder and preserves active file pins', async () => {
  const f = await fixture(false);
  vi.setSystemTime(day(1));
  f.db()
    .prepare('UPDATE project_assets SET reminder_shown_at=NULL WHERE id=?')
    .run(f.saved.asset.id);
  expect(f.preview().canPurge).toBe(true);
  const release = holdAssetFile(f.db(), { kind: 'attachment', id: f.saved.asset.file_id! });
  expect(f.preview().blocker).toBe('pinned');
  await expect(f.purge(f.input(), async () => 'moved')).rejects.toThrow('pinned');
  release();
  expect(
    (
      await f.purge(f.input(), async (file) => {
        unlinkSync(file);
        return 'moved';
      })
    ).state,
  ).toBe('purged');
  f.restart();
  expect(() => f.get()).toThrow('missing');
});

it.each([
  { now: 29, shown: 23, removed: false },
  { now: 30, shown: null, removed: false },
  { now: 30, shown: 24, removed: false },
  { now: 30, shown: 23, removed: true },
  { now: 36, shown: 30, removed: false },
  { now: 37, shown: 30, removed: true },
])(
  'sweeps only after 30 days and 7 days from display ($now, $shown)',
  async ({ now, shown, removed }) => {
    const f = await fixture();
    f.db()
      .prepare('UPDATE project_assets SET reminder_shown_at=NULL WHERE id=?')
      .run(f.saved.asset.id);
    if (shown !== null) {
      vi.setSystemTime(day(shown));
      f.call('assets.reminder', f.input());
    }
    f.restart();
    expect(f.get().asset.reminder_shown_at).toBe(shown === null ? null : day(shown));
    vi.setSystemTime(day(now));
    await sweepCurrentAttachments(async (file) => {
      unlinkSync(file);
      return 'moved';
    });
    f.restart();
    if (removed) {
      expect(() => f.get()).toThrow('missing');
      expect(existsSync(f.absolute)).toBe(false);
    } else {
      expect(f.get().asset.retain_until).toBe(day(30));
      expect(readFileSync(f.absolute)).toEqual(f.bytes);
    }
  },
);

it.each(['attachment', 'source', 'media'] as const)(
  'confirms %s trash removal before deleting identities and returns the original receipt after reopen',
  async (kind) => {
    const f = await fixture(true, kind),
      request = f.input(),
      trash = vi.fn<MediaTrash>(async (file) => {
        unlinkSync(file);
        return 'moved';
      });
    expect(f.preview()).toMatchObject({ canPurge: true, removesFile: true });
    const result = await f.purge(request, trash);
    expect(result).toEqual({ assetId: f.saved.asset.id, state: 'purged', fileRemoved: true });
    expect(() => f.get()).toThrow('missing');
    expect(existsSync(f.absolute)).toBe(false);
    expect(readFileSync(f.source)).toEqual(f.bytes);
    f.call('reopen');
    expect(await f.purge(request, trash)).toEqual(result);
    expect(trash).toHaveBeenCalledTimes(1);
    expect(
      f.call('units.inspectEdit', {
        operationId: request.operationId,
        kind: 'assets.purge',
        payload: request,
      }),
    ).toEqual({ status: 'committed', result });
  },
);
it.each([false, true])(
  'purges only the independent logical record when another owner shares the file (retained=%s)',
  async (retained) => {
    const f = await fixture(),
      candidateId = await f.prepare();
    const second = f.call<AssetSnapshot>('assets.import', {
      candidateId,
      operationId: randomUUID(),
      choice: { kind: 'new', information: { displayName: 'Independent other owner' } },
    });
    if (retained)
      f.call('assets.delete', {
        assetId: second.asset.id,
        assetExpectedRevision: second.asset.metadata_revision,
        assetExpectedGeneration: second.asset.lifecycle_generation,
        operationId: randomUUID(),
      });
    expect(f.preview()).toMatchObject({ canPurge: true, removesFile: false });
    expect(await f.purge()).toEqual({
      assetId: f.saved.asset.id,
      state: 'purged',
      fileRemoved: false,
    });
    expect(readFileSync(f.absolute)).toEqual(f.bytes);
    expect(
      f.call<AssetSnapshot>('assets.get', { assetId: second.asset.id }).asset.display_name,
    ).toBe('Independent other owner');
  },
);
it.each(['attachment', 'source', 'media'] as const)(
  'persists unknown %s outcomes across reopen, blocks restore and backup, and never repeats trash',
  async (kind) => {
    const f = await fixture(true, kind),
      request = f.input(),
      trash = vi.fn<MediaTrash>(async () => 'unknown');
    expect((await f.purge(request, trash)).state).toBe('unknown');
    expect(f.get().asset.deleted_at).not.toBeNull();
    expect(() => f.call('assets.restore', f.input())).toThrow('unresolved');
    expect(() => exportDesktopJym(f.db(), f.folder)).toThrow('unresolved');
    const destination = mkdtempSync(join(tmpdir(), 'jieyu-pending-purge-'));
    roots.push(destination);
    importDesktopJyt(destination, exportDesktopJyt(f.db()));
    const reopened = openProject(destination);
    try {
      expect(assetPurgePending(reopened.db, f.get().asset, request.operationId)).toBe(true);
    } finally {
      reopened.close();
    }
    f.restart();
    expect(f.preview().blocker).toBe('unresolved');
    expect((await f.purge(request, trash)).state).toBe('unknown');
    await expect(f.purge(f.input(), trash)).rejects.toThrow('unresolved');
    expect(trash).toHaveBeenCalledTimes(1);
  },
  15_000,
);
it('treats moved-with-file-still-present as unknown, never successful deletion', async () => {
  const f = await fixture(),
    trash = vi.fn<MediaTrash>(async () => 'moved');
  expect((await f.purge(f.input(), trash)).state).toBe('unknown');
  expect(f.get()).toBeDefined();
  f.call('reopen');
  expect(readFileSync(f.absolute)).toEqual(f.bytes);
});
it('reconnects and backs up a missing original after purge preflight fails', async () => {
  const f = await fixture();
  const trash = vi.fn<MediaTrash>(async () => 'moved');
  unlinkSync(f.absolute);
  expect((await f.purge(f.input(), trash)).state).toBe('failed');
  expect(trash).not.toHaveBeenCalled();
  f.restart();
  const candidateId = await f.prepare();
  f.call('assets.reconnect', {
    assetId: f.saved.asset.id,
    assetExpectedRevision: f.get().asset.metadata_revision,
    operationId: randomUUID(),
    candidateId,
  });
  f.call('assets.restore', f.input());
  f.restart();
  expect(f.get().asset.deleted_at).toBeNull();
  expect(readFileSync(f.absolute)).toEqual(f.bytes);
  expect(exportDesktopJym(f.db(), f.folder).byteLength).toBeGreaterThan(0);
});
it('records a known failure only when the original bytes stayed intact and requires a fresh explicit operation to retry', async () => {
  const f = await fixture(),
    request = f.input(),
    trash = vi.fn<MediaTrash>(async () => {
      throw new Error('trash denied');
    });
  expect((await f.purge(request, trash)).state).toBe('failed');
  f.call('reopen');
  expect(f.preview().canPurge).toBe(true);
  expect((await f.purge(request, trash)).state).toBe('failed');
  expect(trash).toHaveBeenCalledTimes(1);
  const moved = await f.purge(f.input(), async (file) => {
    unlinkSync(file);
    return 'moved';
  });
  expect(moved.state).toBe('purged');
});
it('keeps unknown registration when trash throws after moving bytes', async () => {
  const f = await fixture();
  expect(
    (
      await f.purge(f.input(), async (file) => {
        unlinkSync(file);
        throw new Error('reply lost');
      })
    ).state,
  ).toBe('unknown');
  f.call('reopen');
  expect(f.get()).toBeDefined();
  expect(existsSync(f.absolute)).toBe(false);
});
it('rolls back the intent if receipt persistence fails before trash is invoked', async () => {
  const f = await fixture(),
    trash = vi.fn<MediaTrash>(async () => 'moved');
  f.db().exec(
    "CREATE TEMP TRIGGER fail_purge BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  await expect(f.purge(f.input(), trash)).rejects.toThrow('receipt failed');
  expect(trash).not.toHaveBeenCalled();
  expect(f.preview().canPurge).toBe(true);
  expect(readFileSync(f.absolute)).toEqual(f.bytes);
});
it('retains unknown identities if the final receipt commit fails after a confirmed move', async () => {
  const f = await fixture(),
    request = f.input();
  f.db().exec(
    "CREATE TEMP TRIGGER fail_purge_finish BEFORE UPDATE ON edit_receipts BEGIN SELECT RAISE(ABORT,'final commit failed'); END",
  );
  expect(
    (
      await f.purge(request, async (file) => {
        unlinkSync(file);
        return 'moved';
      })
    ).state,
  ).toBe('unknown');
  expect(f.get()).toBeDefined();
  f.call('reopen');
  expect((await f.purge(request)).state).toBe('unknown');
  expect(existsSync(f.absolute)).toBe(false);
});
it('blocks reference creation and restore while trash waits', async () => {
  const f = await fixture(true, 'media'),
    request = f.input();
  let finish!: (result: 'moved' | 'unknown') => void;
  const pending = f.purge(
    request,
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  expect(() =>
    f.call('sources.create', {
      label: 'New source',
      externalId: 'new-source',
      mediaId: f.saved.asset.media_id,
    }),
  ).toThrow('unresolved');
  expect(() => f.call('assets.restore', f.input())).toThrow('unresolved');
  expect(() => desktopMediaPlayUrl(f.sessionId, f.saved.asset.media_id!)).toThrow('unresolved');
  expect(() =>
    desktopRecordingImportUrl(f.sessionId, { relpath: `media/${f.digest}.wav`, sha256: f.digest }),
  ).toThrow('unresolved');
  expect((await f.purge(request)).state).toBe('unknown');
  finish('unknown');
  expect((await pending).state).toBe('unknown');
});
it('does not access a closed database or retry trash if the project reopens during the external move', async () => {
  const f = await fixture(),
    request = f.input();
  let finish!: (result: 'moved' | 'unknown') => void;
  const pending = f.purge(
    request,
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.call('reopen');
  unlinkSync(f.absolute);
  finish('moved');
  expect((await pending).state).toBe('unknown');
  expect(f.get()).toBeDefined();
  expect((await f.purge(request)).state).toBe('unknown');
});
it('recovers a lost purge reply from the durable receipt without another trash call', async () => {
  const f = await fixture(),
    trash = vi.fn<MediaTrash>(async (file) => {
      unlinkSync(file);
      return 'moved';
    });
  let lost = true;
  const client = createDesktopClient({
    desktopCall: async (sessionId, method, args) => {
      const result = await callDesktopSession(sessionId, method, args, trash);
      if (method === 'assets.purge' && lost) {
        lost = false;
        throw new Error('reply lost');
      }
      return result;
    },
  });
  const { operationId, ...input } = f.input();
  expect((await client.purgeProjectAsset(f.sessionId, input, operationId)).state).toBe('purged');
  expect(trash).toHaveBeenCalledTimes(1);
});

it('rechecks actual consumers after trash reports a move and keeps registration when an unexpected consumer appeared', async () => {
  const f = await fixture(true, 'media');
  const result = await f.purge(f.input(), async (file) => {
    f.db()
      .prepare(
        'INSERT INTO sources(id,media_id,label,external_id,created_at,updated_at) VALUES (?,?,?,?,?,?)',
      )
      .run('late-source', f.saved.asset.media_id, 'Late consumer', 'late', day(37), day(37));
    unlinkSync(file);
    return 'moved';
  });
  expect(result.state).toBe('unknown');
  expect(f.get()).toBeDefined();
  expect(
    f.db().prepare('SELECT id FROM media WHERE id=?').get(f.saved.asset.media_id),
  ).toBeDefined();
});
it('still opens after an unknown cleanup once the expiry reminder is acknowledged', async () => {
  const f = await fixture(false, 'attachment', false);
  expect((await f.purge(f.input(), async () => 'unknown')).state).toBe('unknown');
  const revision = f.get().asset.metadata_revision;
  f.call('assets.reminder', f.input());
  expect(f.get().asset).toMatchObject({
    reminder_shown_at: day(37),
    metadata_revision: revision,
  });
  f.restart();
  expect(f.get().asset.reminder_shown_at).toBe(day(37));
});
it('does not accept a stale purge receipt as permission to reopen an unrelated cleanup state', async () => {
  const f = await fixture();
  await f.purge(f.input(), async () => 'unknown');
  f.db()
    .prepare('UPDATE project_assets SET lifecycle_generation=lifecycle_generation+1 WHERE id=?')
    .run(f.saved.asset.id);
  expect(() => readExistingProjectIdentity(f.folder)).toThrow('asset reference is invalid');
});

it('refuses corrupt original bytes without invoking trash or removing identity', async () => {
  const f = await fixture(),
    trash = vi.fn<MediaTrash>(async () => 'moved');
  writeFileSync(f.absolute, 'corrupt original');
  expect((await f.purge(f.input(), trash)).state).toBe('failed');
  expect(trash).not.toHaveBeenCalled();
  expect(f.get()).toBeDefined();
  expect(readFileSync(f.absolute, 'utf8')).toBe('corrupt original');
});
it('retains unknown registration if the managed parent changes during the trash call', async () => {
  const f = await fixture();
  const result = await f.purge(f.input(), async (file) => {
    unlinkSync(file);
    renameSync(join(f.folder, 'attachments/objects'), join(f.folder, 'attachments/previous'));
    mkdirSync(join(f.folder, 'attachments/objects'));
    return 'moved';
  });
  expect(existsSync(join(f.folder, 'attachments/previous'))).toBe(true);
  expect(existsSync(join(f.folder, 'attachments/objects'))).toBe(true);
  expect(result.state).toBe('unknown');
  expect(f.get()).toBeDefined();
  f.restart();
  expect(f.preview().blocker).toBe('unresolved');
});
it('holds a primary playback grant until session release and does not accumulate leases on URL rereads', async () => {
  const f = await fixture(true, 'media');
  bindDesktopMediaSession(f.sessionId);
  f.call('media.delete', { id: f.saved.asset.media_id });
  const first = desktopMediaPlayUrl(f.sessionId, f.saved.asset.media_id!);
  expect(
    desktopRecordingImportUrl(f.sessionId, { relpath: `media/${f.digest}.wav`, sha256: f.digest }),
  ).toBe(first.url);
  expect(desktopMediaPlayUrl(f.sessionId, f.saved.asset.media_id!)).toEqual(first);
  expect(f.preview().blocker).toBe('pinned');
  await expect(f.purge(f.input(), async () => 'moved')).rejects.toThrow('pinned');
  f.call('reopen');
  expect(f.preview().blocker).toBe('pinned');
  expect(desktopMediaPlayUrl(f.sessionId, f.saved.asset.media_id!)).toEqual(first);
  releaseDesktopMediaSession(f.sessionId);
  expect(f.preview()).toMatchObject({ canPurge: false, blocker: 'held' });
  await expect(f.purge(f.input(), async () => 'moved')).rejects.toThrow('held');
  expect(readFileSync(f.absolute)).toEqual(f.bytes);
  f.restart();
  expect(f.preview()).toMatchObject({ canPurge: true, blocker: null });
  expect(
    (
      await f.purge(f.input(), async (file) => {
        unlinkSync(file);
        return 'moved';
      })
    ).state,
  ).toBe('purged');
});

it('rejects an old project center asset confirmation and accepts the refreshed version', async () => {
  const f = await fixture();
  const { readProjectCenter, purgeProjectCenterItem } = await import('./projectCenterAccess');
  const entry = {
    projectId: f.call<{ id: string }>('project.get').id,
    absolutePath: f.folder,
    displayTitle: { und: 'Project' },
    lastOpenedAt: start,
  };
  const current = () => readProjectCenter(entry).deleted.find((row) => row.id === f.saved.asset.id);
  const old = current()!;
  f.call('assets.restore', f.input());
  f.call('assets.delete', f.input());
  f.restart();
  const trash: MediaTrash = async (file) => {
    unlinkSync(file);
    return 'moved';
  };
  await expect(purgeProjectCenterItem(entry, 'asset', old.id, old.version!, trash)).rejects.toThrow(
    'asset revision conflict',
  );
  expect(readFileSync(f.absolute)).toEqual(f.bytes);
  const fresh = current()!;
  await expect(
    purgeProjectCenterItem(
      entry,
      'asset',
      old.id,
      { ...fresh.version!, generation: old.version!.generation },
      trash,
    ),
  ).rejects.toThrow('asset lifecycle changed');
  await purgeProjectCenterItem(entry, 'asset', fresh.id, fresh.version!, trash);
  f.restart();
  expect(current()).toBeUndefined();
  expect(existsSync(f.absolute)).toBe(false);
});

it.each(['attachment', 'source', 'media'] as const)(
  'reopens a legacy pending %s purge sharing a speaker edit id without enabling replay',
  async (kind) => {
    const f = await fixture(true, kind);
    const { id } = f.call<{ id: string }>('speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: 'Before',
    });
    const request = f.input();
    const trash = vi.fn<MediaTrash>(async () => 'unknown');
    f.call('speakers.patch', {
      id,
      operationId: 'legacy',
      name: { value: 'After', expectedRevision: 0 },
    });
    expect((await f.purge(request, trash)).state).toBe('unknown');
    f.db()
      .prepare("UPDATE diagnostic_deliveries SET operation_id=? WHERE operation_id='legacy'")
      .run(request.operationId);
    f.restart();
    expect(f.preview().blocker).toBe('unresolved');
    expect(f.call('speakers.list')).toMatchObject([{ id, name: 'After' }]);
    await expect(async () => f.purge(request, trash)).rejects.toThrow('operation id conflict');
    expect(() => f.call('speakers.redeliver', { operationId: request.operationId })).toThrow(
      'operation id conflict',
    );
    expect(trash).toHaveBeenCalledTimes(1);
    expect(readFileSync(f.absolute)).toEqual(f.bytes);
    f.db()
      .prepare('UPDATE edit_receipts SET digest=? WHERE operation_id=?')
      .run('0'.repeat(64), request.operationId);
    expect(assetPurgePending(f.db(), f.get().asset, request.operationId)).toBe(false);
  },
);
