import { createHash } from 'node:crypto';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { openProject } from './openProject';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';
import type { Manuscript } from './manuscripts';
import type { SourceAlignment, SourceAlignmentPreview } from './manuscriptSourceAlignment';
import {
  acquireBackupReadLease,
  createSourceAlignmentBackup,
  listSourceAlignmentBackups,
  restoreSourceAlignmentBackup,
  sourceAlignmentBackupPoolDir,
  type SourceAlignmentBackupManifest,
} from './sourceAlignmentBackup';
import { completeSourceAlignmentWithBackup } from './sourceAlignmentCompletionFlow';
import type { Unit } from './units';

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return { ...fs, createWriteStream: vi.fn(fs.createWriteStream) };
});

const FLAG = 'VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED';
const dirs: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  resetDesktopSessions();
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function call<T = unknown>(sessionId: string, method: string, input: Record<string, unknown>): T {
  return callDesktopFixture(sessionId, method, input) as T;
}

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

function setupDeletableAlignment() {
  vi.stubEnv(FLAG, '1');
  const folder = makeTempDir('jieyu-align-backup-proj-');
  const backupDir = makeTempDir('jieyu-align-backup-root-');
  const sessionId = openDesktopSession(folder, [folder]).sessionId;
  const { db } = requireDesktopSession(sessionId);

  const addAudio = (name: string, duration: number) => {
    const bytes = `${name}-${duration}`;
    writeFileSync(join(folder, name), bytes);
    const media = call<{ id: string }>(sessionId, 'media.create', {
      relpath: name,
      filename: name,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      duration,
    });
    const asset = db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
      id: string;
    };
    return { mediaId: media.id, assetId: asset.id };
  };

  const orig = addAudio('orig.wav', 20);
  const target = addAudio('target.wav', 10);
  const manuscript = call<Manuscript>(sessionId, 'manuscripts.create', {
    title: { und: 'Backup Test' },
    assetId: orig.assetId,
  });
  const layer = call<{ id: string }>(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Transcription' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const kept = call<Unit>(sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 1_000,
    endMs: 5_000,
    text: 'kept unit',
  });
  const removed = call<Unit>(sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 12_000,
    endMs: 16_000,
    text: 'outside unit',
  });
  const align = call<SourceAlignment>(sessionId, 'manuscripts.beginSourceAlignment', {
    manuscriptId: manuscript.id,
    assetId: target.assetId,
    expectedLifecycle: manuscript.lifecycleGeneration,
    operationId: 'begin-backup',
  });
  const preview = call<SourceAlignmentPreview>(
    sessionId,
    'manuscripts.previewSourceAlignmentCompletion',
    {
      manuscriptId: manuscript.id,
      alignmentId: align.id,
      expectedRevision: 0,
    },
  );
  return {
    folder,
    backupDir,
    sessionId,
    db,
    orig,
    target,
    manuscript,
    layer,
    kept,
    removed,
    align,
    preview,
  };
}

describe('source alignment ADR-0174 §4 pre-deletion backup', () => {
  it('keeps the verified media tail when stored duration is shorter and reads it back after reopen', async () => {
    const f = setupDeletableAlignment();
    expect(f.preview.backupRequired).toBe(true);
    const input = {
      manuscriptId: f.manuscript.id,
      alignmentId: f.align.id,
      expectedRevision: 0,
    };
    const probeMediaDuration = async () => 17;
    const preview = (await callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'manuscripts.previewSourceAlignmentCompletion',
      input,
      undefined,
      undefined,
      () => true,
      probeMediaDuration,
    )) as SourceAlignmentPreview;
    expect(preview).toMatchObject({ durationMs: 17_000, backupRequired: false });
    await expect(
      completeSourceAlignmentWithBackup({
        ...input,
        sessionId: f.sessionId,
        backupDir: f.backupDir,
        operationId: 'keep-media-tail',
        confirmedDigest: preview.previewDigest,
        probeMediaDuration,
      }),
    ).resolves.toMatchObject({ status: 'completed' });
    resetDesktopSessions();
    const reopened = openDesktopSession(f.folder, [f.folder]);
    expect(call(reopened.sessionId, 'units.list', { layerId: f.layer.id })).toMatchObject([
      { id: f.kept.id, startMs: 1_000, endMs: 5_000 },
      { id: f.removed.id, startMs: 12_000, endMs: 16_000 },
    ]);
  });

  it('rejects a speaker operation id before creating or rotating alignment backups', async () => {
    const f = setupDeletableAlignment();
    const operationId = 'speaker-edit';
    const { id } = call<{ id: string }>(f.sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: 'First',
    });
    call(f.sessionId, 'speakers.patch', {
      id,
      operationId,
      name: { expectedRevision: 0, value: 'Second' },
    });
    await expect(
      completeSourceAlignmentWithBackup({
        sessionId: f.sessionId,
        backupDir: f.backupDir,
        operationId,
        manuscriptId: f.manuscript.id,
        alignmentId: f.align.id,
        expectedRevision: 0,
        confirmedDigest: f.preview.previewDigest,
      }),
    ).rejects.toThrow('operation id conflict');
    expect(readdirSync(f.backupDir)).toEqual([]);
    expect(call(f.sessionId, 'units.list', { layerId: f.layer.id })).toMatchObject([
      { id: f.kept.id },
      { id: f.removed.id },
    ]);
  });

  it('creates verified backup, commits with verified receipt, and reuses receipt on unknown-outcome retry', async () => {
    const f = setupDeletableAlignment();
    expect(f.preview.backupRequired).toBe(true);

    const outcome = await completeSourceAlignmentWithBackup({
      sessionId: f.sessionId,
      backupDir: f.backupDir,
      operationId: 'op-verified-1',
      manuscriptId: f.manuscript.id,
      alignmentId: f.align.id,
      expectedRevision: 0,
      confirmedDigest: f.preview.previewDigest,
    });
    expect(outcome.status).toBe('completed');
    if (outcome.status !== 'completed') return;
    expect(outcome.result.backup).toEqual({
      state: 'verified',
      operationId: 'op-verified-1',
      previewDigest: f.preview.previewDigest,
      backupId: 'op-verified-1',
    });

    const poolDir = sourceAlignmentBackupPoolDir(f.backupDir);
    const manifestPath = join(poolDir, 'op-verified-1', 'manifest.json');
    expect(existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(
      readFileSync(manifestPath, 'utf8'),
    ) as SourceAlignmentBackupManifest;
    expect(manifest.contractVersion).toBe(1);
    expect(manifest.userVersion).toBe(DESKTOP_PROJECT_USER_VERSION);
    expect(manifest.operationId).toBe('op-verified-1');
    expect(manifest.previewDigest).toBe(f.preview.previewDigest);
    expect(manifest.publishSequence).toBe(1);
    expect(manifest.files.map((item) => item.relpath).sort()).toEqual([
      'orig.wav',
      'project.sqlite',
      'target.wav',
    ]);

    // Unknown-outcome retry with same operationId returns committed receipt without re-backing up
    const beforeHook = vi.fn();
    const retry = await completeSourceAlignmentWithBackup({
      sessionId: f.sessionId,
      backupDir: f.backupDir,
      operationId: 'op-verified-1',
      manuscriptId: f.manuscript.id,
      alignmentId: f.align.id,
      expectedRevision: 0,
      confirmedDigest: f.preview.previewDigest,
      beforePublishHook: beforeHook,
    });
    expect(beforeHook).not.toHaveBeenCalled();
    expect(retry).toEqual(outcome);

    await expect(
      completeSourceAlignmentWithBackup({
        sessionId: f.sessionId,
        backupDir: f.backupDir,
        operationId: 'op-verified-1',
        manuscriptId: f.manuscript.id,
        alignmentId: f.align.id,
        expectedRevision: 0,
        confirmedDigest: f.preview.previewDigest,
        excludedUntimedIds: ['other-intent'],
        beforePublishHook: beforeHook,
      }),
    ).rejects.toThrow('operation id conflict');
    expect(beforeHook).not.toHaveBeenCalled();
  });

  it('returns backup-failed on abort without publishing a backup or deleting units', async () => {
    const f = setupDeletableAlignment();
    const controller = new AbortController();
    controller.abort();

    const outcome = await completeSourceAlignmentWithBackup({
      sessionId: f.sessionId,
      backupDir: f.backupDir,
      operationId: 'op-aborted',
      manuscriptId: f.manuscript.id,
      alignmentId: f.align.id,
      expectedRevision: 0,
      confirmedDigest: f.preview.previewDigest,
      signal: controller.signal,
    });
    expect(outcome.status).toBe('backup-failed');
    expect(await listSourceAlignmentBackups({ backupDir: f.backupDir })).toEqual([]);
    const poolDir = sourceAlignmentBackupPoolDir(f.backupDir);
    const leftovers = existsSync(poolDir) ? readdirSync(poolDir) : [];
    expect(leftovers.filter((name) => !name.startsWith('.'))).toEqual([]);
    expect(f.db.prepare('SELECT id FROM units WHERE id=?').get(f.removed.id)).toBeDefined();
    const receipt = f.db
      .prepare('SELECT operation_id FROM edit_receipts WHERE operation_id=?')
      .get('op-aborted');
    expect(receipt).toBeUndefined();
  });

  it('rejects completion with backup while the feature flag is off, before any backup is made', async () => {
    const f = setupDeletableAlignment();
    vi.stubEnv(FLAG, 'false');
    await expect(
      completeSourceAlignmentWithBackup({
        sessionId: f.sessionId,
        backupDir: f.backupDir,
        operationId: 'op-flag-off',
        manuscriptId: f.manuscript.id,
        alignmentId: f.align.id,
        expectedRevision: 0,
        confirmedDigest: f.preview.previewDigest,
      }),
    ).rejects.toThrow('source alignment is disabled');
    expect(await listSourceAlignmentBackups({ backupDir: f.backupDir })).toEqual([]);
    expect(f.db.prepare('SELECT id FROM units WHERE id=?').get(f.removed.id)).toBeDefined();
  });

  it('rotates only after 4th published backup succeeds, ignores failed staging dirs, and respects read leases', async () => {
    const f = setupDeletableAlignment();
    const poolDir = sourceAlignmentBackupPoolDir(f.backupDir);

    // 3 successful backups
    for (const opId of ['op-1', 'op-2', 'op-3']) {
      await createSourceAlignmentBackup({
        db: f.db,
        folder: f.folder,
        backupDir: f.backupDir,
        sessionId: f.sessionId,
        operationId: opId,
        alignmentId: f.align.id,
        expectedRevision: 0,
        previewDigest: f.preview.previewDigest,
      });
    }
    expect(
      (await listSourceAlignmentBackups({ backupDir: f.backupDir })).map((b) => b.operationId),
    ).toEqual(['op-3', 'op-2', 'op-1']);

    // Failed 4th backup leaves no .pending-* dir and does not evict op-1
    await expect(
      createSourceAlignmentBackup({
        db: f.db,
        folder: f.folder,
        backupDir: f.backupDir,
        sessionId: f.sessionId,
        operationId: 'op-fail',
        alignmentId: f.align.id,
        expectedRevision: 0,
        previewDigest: f.preview.previewDigest,
        beforePublishHook: () => {
          throw new Error('simulated ENOSPC');
        },
      }),
    ).rejects.toThrow('simulated ENOSPC');
    expect(readdirSync(poolDir).filter((n) => n.startsWith('.pending-'))).toEqual([]);
    expect(
      (await listSourceAlignmentBackups({ backupDir: f.backupDir })).map((b) => b.operationId),
    ).toEqual(['op-3', 'op-2', 'op-1']);

    // Reusing same operationId & digest does not create a duplicate or advance sequence
    const reused = await createSourceAlignmentBackup({
      db: f.db,
      folder: f.folder,
      backupDir: f.backupDir,
      sessionId: f.sessionId,
      operationId: 'op-3',
      alignmentId: f.align.id,
      expectedRevision: 0,
      previewDigest: f.preview.previewDigest,
    });
    expect(reused.backupId).toBe('op-3');

    // Lease on op-1 protects it when op-4 publishes
    let rotationWarnings = 0;
    const releaseLease = acquireBackupReadLease(poolDir, 'op-1');
    try {
      await createSourceAlignmentBackup({
        db: f.db,
        folder: f.folder,
        backupDir: f.backupDir,
        sessionId: f.sessionId,
        operationId: 'op-4',
        alignmentId: f.align.id,
        expectedRevision: 0,
        previewDigest: f.preview.previewDigest,
        onRotationIncomplete: () => {
          rotationWarnings += 1;
        },
      });
      expect(rotationWarnings).toBe(1);
      expect(
        (await listSourceAlignmentBackups({ backupDir: f.backupDir })).map((b) => b.operationId),
      ).toEqual(['op-4', 'op-3', 'op-2', 'op-1']);
    } finally {
      releaseLease();
    }

    // After lease release, op-5 evicts both oldest (op-2 and op-1) leaving latest 3
    await createSourceAlignmentBackup({
      db: f.db,
      folder: f.folder,
      backupDir: f.backupDir,
      sessionId: f.sessionId,
      operationId: 'op-5',
      alignmentId: f.align.id,
      expectedRevision: 0,
      previewDigest: f.preview.previewDigest,
      onRotationIncomplete: () => {
        rotationWarnings += 1;
      },
    });
    expect(rotationWarnings).toBe(1);
    expect(
      (await listSourceAlignmentBackups({ backupDir: f.backupDir })).map((b) => b.operationId),
    ).toEqual(['op-5', 'op-4', 'op-3']);
  });

  it('records a waivable failure when the backup pool cannot be created', async () => {
    const f = setupDeletableAlignment();
    const blocker = join(f.backupDir, 'blocker');
    mkdirSync(f.backupDir, { recursive: true });
    writeFileSync(blocker, 'x');
    const input = {
      sessionId: f.sessionId,
      operationId: 'op-pool-fail',
      manuscriptId: f.manuscript.id,
      alignmentId: f.align.id,
      expectedRevision: 0,
      confirmedDigest: f.preview.previewDigest,
    };
    const failed = await completeSourceAlignmentWithBackup({ ...input, backupDir: blocker });
    expect(failed.status).toBe('backup-failed');
    if (failed.status !== 'backup-failed') return;
    expect(failed.failureDigest).not.toBe('');
    const waived = await completeSourceAlignmentWithBackup({
      ...input,
      backupDir: blocker,
      waiver: { attemptId: failed.attemptId, failureDigest: failed.failureDigest },
    });
    expect(waived.status).toBe('completed');
  });

  it('binds waiver strictly to session, operationId, attemptId, digest, and failureDigest', async () => {
    const f = setupDeletableAlignment();
    const failed = await completeSourceAlignmentWithBackup({
      sessionId: f.sessionId,
      backupDir: f.backupDir,
      operationId: 'op-waive-1',
      manuscriptId: f.manuscript.id,
      alignmentId: f.align.id,
      expectedRevision: 0,
      confirmedDigest: f.preview.previewDigest,
      beforePublishHook: () => {
        throw new Error('disk full');
      },
    });
    expect(failed.status).toBe('backup-failed');
    if (failed.status !== 'backup-failed') return;

    // Pending alignment remains intact after failure
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM manuscript_source_alignments').get()).toEqual({
      n: 1,
    });

    // Wrong failureDigest is rejected
    await expect(
      completeSourceAlignmentWithBackup({
        sessionId: f.sessionId,
        backupDir: f.backupDir,
        operationId: 'op-waive-1',
        manuscriptId: f.manuscript.id,
        alignmentId: f.align.id,
        expectedRevision: 0,
        confirmedDigest: f.preview.previewDigest,
        waiver: { attemptId: failed.attemptId, failureDigest: 'wrong-digest' },
      }),
    ).rejects.toThrow('source alignment backup waiver is invalid or expired');

    // Valid waiver completes with backup.state === 'waived'
    const waived = await completeSourceAlignmentWithBackup({
      sessionId: f.sessionId,
      backupDir: f.backupDir,
      operationId: 'op-waive-1',
      manuscriptId: f.manuscript.id,
      alignmentId: f.align.id,
      expectedRevision: 0,
      confirmedDigest: f.preview.previewDigest,
      waiver: { attemptId: failed.attemptId, failureDigest: failed.failureDigest },
    });
    expect(waived.status).toBe('completed');
    if (waived.status !== 'completed') return;
    expect(waived.result.backup).toMatchObject({
      state: 'waived',
      operationId: 'op-waive-1',
      attemptId: failed.attemptId,
      failureDigest: failed.failureDigest,
    });
  });

  it.each([false, true])(
    'preserves a file added during restore (destination initially exists: %s)',
    async (exists) => {
      const f = setupDeletableAlignment();
      const operationId = 'op-restore-race';
      await completeSourceAlignmentWithBackup({
        sessionId: f.sessionId,
        backupDir: f.backupDir,
        operationId,
        manuscriptId: f.manuscript.id,
        alignmentId: f.align.id,
        expectedRevision: 0,
        confirmedDigest: f.preview.previewDigest,
      });
      const parent = makeTempDir('jieyu-align-restore-race-');
      const destination = join(parent, 'restore');
      if (exists) mkdirSync(destination);
      const userFile = join(destination, 'new-user-document.txt');
      const actualFs = await vi.importActual<typeof import('node:fs')>('node:fs');
      vi.mocked(createWriteStream).mockImplementationOnce((path, options) => {
        mkdirSync(destination, { recursive: true });
        writeFileSync(userFile, 'keep these bytes');
        return actualFs.createWriteStream(path, options);
      });

      const outcome = await restoreSourceAlignmentBackup({
        backupDir: f.backupDir,
        projectFolder: f.folder,
        operationId,
        destination,
      }).then(
        () => 'restored',
        (error: unknown) => error,
      );
      expect(existsSync(userFile)).toBe(true);
      expect(readFileSync(userFile, 'utf8')).toBe('keep these bytes');
      expect(outcome).toEqual(new Error('restore destination is not empty'));
      expect(readdirSync(destination)).toEqual(['new-user-document.txt']);
      expect(readdirSync(parent)).toEqual(['restore']);
    },
  );

  it('restores backup to an empty external directory in pending state without overwriting the live project', async () => {
    const f = setupDeletableAlignment();
    await completeSourceAlignmentWithBackup({
      sessionId: f.sessionId,
      backupDir: f.backupDir,
      operationId: 'op-restore-1',
      manuscriptId: f.manuscript.id,
      alignmentId: f.align.id,
      expectedRevision: 0,
      confirmedDigest: f.preview.previewDigest,
    });

    // Rejects restoring into project folder or backup root
    await expect(
      restoreSourceAlignmentBackup({
        backupDir: f.backupDir,
        projectFolder: f.folder,
        operationId: 'op-restore-1',
        destination: join(f.folder, 'nested'),
      }),
    ).rejects.toThrow('restore destination overlaps project or backup directory');

    // Rejects non-empty destination
    const nonEmpty = makeTempDir('jieyu-align-nonempty-');
    writeFileSync(join(nonEmpty, 'existing.txt'), 'keep');
    await expect(
      restoreSourceAlignmentBackup({
        backupDir: f.backupDir,
        projectFolder: f.folder,
        operationId: 'op-restore-1',
        destination: nonEmpty,
      }),
    ).rejects.toThrow('restore destination is not empty');

    // Restores cleanly into an empty external directory
    const restoreDest = join(makeTempDir('jieyu-align-restore-parent-'), 'restored-copy');
    mkdirSync(restoreDest, { recursive: true });
    const restored = await restoreSourceAlignmentBackup({
      backupDir: f.backupDir,
      projectFolder: f.folder,
      operationId: 'op-restore-1',
      destination: restoreDest,
    });
    expect(restored.alignmentId).toBe(f.align.id);

    // Live project is already completed (pending = 0, removed unit gone)
    expect(f.db.prepare('SELECT COUNT(*) AS n FROM manuscript_source_alignments').get()).toEqual({
      n: 0,
    });
    expect(f.db.prepare('SELECT id FROM units WHERE id=?').get(f.removed.id)).toBeUndefined();

    // Restored project opens in pending state with removed unit intact
    const reopened = openProject(restored.folder);
    try {
      expect(
        reopened.db.prepare('SELECT COUNT(*) AS n FROM manuscript_source_alignments').get(),
      ).toEqual({ n: 1 });
      expect(reopened.db.prepare('SELECT id FROM units WHERE id=?').get(f.removed.id)).toEqual({
        id: f.removed.id,
      });
    } finally {
      reopened.close();
    }
  });
});
