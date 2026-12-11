import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
  cancelAssetCandidate,
  describeAssetCandidate,
  prepareAssetCandidate,
  requireAssetCandidate,
  resetAssetCandidates,
  type AssetScope,
} from './projectAssetCandidates';
import {
  desktopSessionEpoch,
  openDesktopSession,
  reopenDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { storeAttachmentFile } from './attachments';
import { registerProjectAsset, registerSourceAsset } from './projectAssets';
import { createMedia } from './media';
import { assetBytesHash, publishManagedBytes } from './projectAssetFiles';

const roots: string[] = [];
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-candidate-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const scope: AssetScope = { sessionId, epoch: desktopSessionEpoch(), ownerId: 7, folder };
  const db = requireDesktopSession(sessionId).db;
  const source = join(folder, 'input.txt');
  writeFileSync(source, 'candidate bytes');
  return { folder, scope, db, source };
}
afterEach(() => {
  resetAssetCandidates();
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('does not register files or assets before confirmation, and cancellation removes the private copy', async () => {
  const f = fixture();
  const id = await prepareAssetCandidate(f.scope, f.source, () => true);
  const view = describeAssetCandidate(f.db, f.scope, id);
  expect(view).toMatchObject({
    candidateId: id,
    filename: 'input.txt',
    byteSize: 15,
    kind: 'document',
    mimeType: 'text/plain',
    duplicates: [],
  });
  expect(JSON.stringify(view)).not.toContain(f.folder);
  expect(f.db.prepare('SELECT count(*) AS n FROM attachment_files').get()).toEqual({ n: 0 });
  expect(f.db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 0 });
  expect(readdirSync(join(f.folder, 'attachments/objects'))).toEqual([]);
  expect(cancelAssetCandidate(f.scope, id)).toEqual({ cancelled: true });
  expect(cancelAssetCandidate(f.scope, id)).toEqual({ cancelled: true });
  expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
  expect(() => requireAssetCandidate(f.scope, id)).toThrow('expired');
});

it('requeries duplicate information without merging independently named asset records', async () => {
  const f = fixture();
  const id = await prepareAssetCandidate(f.scope, f.source, () => true);
  const { fileId } = storeAttachmentFile(f.db, f.folder, {
    bytes: Buffer.from('candidate bytes'),
    kind: 'document',
    mimeType: 'text/plain',
    operationId: randomUUID(),
  });
  const a = registerProjectAsset(f.db, { kind: 'attachment', id: fileId }, 'First');
  const b = registerProjectAsset(f.db, { kind: 'attachment', id: fileId }, 'Second');
  expect(
    describeAssetCandidate(f.db, f.scope, id)
      .duplicates.map((row) => row.id)
      .sort(),
  ).toEqual([a, b].sort());
  f.db.prepare('UPDATE project_assets SET display_name=? WHERE id=?').run('Renamed', a);
  expect(
    describeAssetCandidate(f.db, f.scope, id).duplicates.find((row) => row.id === a)?.display_name,
  ).toBe('Renamed');
});

it('refuses cross-window and stale epoch access and only cancels the owning window candidates', async () => {
  const f = fixture();
  const id = await prepareAssetCandidate(f.scope, f.source, () => true);
  for (const scope of [
    { ...f.scope, ownerId: 8 },
    { ...f.scope, epoch: f.scope.epoch + 1 },
    { ...f.scope, sessionId: 'other' },
    { ...f.scope, folder: '/other' },
  ]) {
    expect(() => requireAssetCandidate(scope, id)).toThrow('expired');
    expect(() => cancelAssetCandidate(scope, id)).toThrow('expired');
  }
  resetAssetCandidates(8);
  expect(requireAssetCandidate(f.scope, id).id).toBe(id);
  resetAssetCandidates(7);
  expect(() => requireAssetCandidate(f.scope, id)).toThrow('expired');
  expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
});

it('discards an in-flight copy if the session expires while staging', async () => {
  const f = fixture();
  let checks = 0;
  await expect(prepareAssetCandidate(f.scope, f.source, () => ++checks === 1)).rejects.toThrow(
    'expired',
  );
  expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
  expect(f.db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 0 });
});

it('expires candidates and removes their temporary files on real project reopen', async () => {
  const f = fixture();
  const id = await prepareAssetCandidate(f.scope, f.source, () => true);
  reopenDesktopSession(f.scope.sessionId);
  expect(() => requireAssetCandidate(f.scope, id)).toThrow('expired');
  expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
  const db = requireDesktopSession(f.scope.sessionId).db;
  expect(db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 0 });
});

it('finds the same content already registered through recording and annotation source stores', async () => {
  const f = fixture(),
    bytes = Buffer.from('candidate bytes'),
    digest = assetBytesHash(bytes);
  publishManagedBytes(f.folder, `media/${digest}.wav`, bytes);
  createMedia(f.db, f.folder, {
    relpath: `media/${digest}.wav`,
    sha256: digest,
    filename: 'Recording',
    duration: 1,
    fieldValues: {},
  });
  publishManagedBytes(f.folder, `sources/${digest}.eaf`, bytes);
  registerSourceAsset(
    f.db,
    { relpath: `sources/${digest}.eaf`, sha256: digest, format: 'eaf' },
    'Annotation',
    bytes.length,
  );
  const id = await prepareAssetCandidate(f.scope, f.source, () => true);
  const duplicates = describeAssetCandidate(f.db, f.scope, id).duplicates;
  expect(duplicates.map((row) => row.display_name).sort()).toEqual(['Annotation', 'Recording']);
  expect(duplicates.filter((row) => row.media_id !== null)).toHaveLength(1);
  expect(duplicates.filter((row) => row.source_file_id !== null)).toHaveLength(1);
  expect(f.db.prepare('SELECT count(*) AS n FROM attachment_files').get()).toEqual({ n: 0 });
});

it('probes a verified private copy and exposes qualification without exposing its path', async () => {
  const f = fixture();
  const source = join(f.folder, 'clip.mp4');
  writeFileSync(source, 'video bytes');
  const id = await prepareAssetCandidate(
    f.scope,
    source,
    () => true,
    async (file) => {
      expect(file).not.toBe(source);
      expect(file).toContain(join(f.folder, 'attachments/tmp'));
      return { status: 'ready', durationSec: 1 };
    },
  );
  expect(describeAssetCandidate(f.db, f.scope, id)).toMatchObject({
    mimeType: 'video/mp4',
    mediaQualification: { status: 'ready', durationSec: 1 },
  });
  expect(JSON.stringify(describeAssetCandidate(f.db, f.scope, id))).not.toContain(f.folder);
  expect(f.db.prepare('SELECT count(*) AS n FROM media').get()).toEqual({ n: 0 });
  cancelAssetCandidate(f.scope, id);
  expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
});

it('discards a late probe result after the owning window cancels pending candidates', async () => {
  const f = fixture();
  const source = join(f.folder, 'clip.wav');
  writeFileSync(source, 'audio bytes');
  const entered = Promise.withResolvers<void>();
  const result = Promise.withResolvers<{ status: 'ready'; durationSec: number }>();
  let signal: AbortSignal | undefined;
  const job = prepareAssetCandidate(
    f.scope,
    source,
    () => true,
    async (_file, currentSignal) => {
      signal = currentSignal;
      entered.resolve();
      return result.promise;
    },
  );
  const rejected = expect(job).rejects.toMatchObject({ name: 'AbortError' });
  await entered.promise;
  resetAssetCandidates(f.scope.ownerId);
  expect(signal?.aborted).toBe(true);
  result.resolve({ status: 'ready', durationSec: 1 });
  await rejected;
  expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
  expect(f.db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 0 });
});

it.each(['braw', 'r3d'])(
  'keeps %s unqualified when the decoder rejects the bytes',
  async (extension) => {
    const f = fixture();
    const source = join(f.folder, `damaged.${extension}`);
    writeFileSync(source, 'not a valid RAW clip');
    const id = await prepareAssetCandidate(
      f.scope,
      source,
      () => true,
      async () => ({ status: 'unsupported-or-damaged' }),
    );
    expect(describeAssetCandidate(f.db, f.scope, id)).toMatchObject({
      mediaQualification: { status: 'unsupported-or-damaged' },
    });
    expect(f.db.prepare('SELECT count(*) AS n FROM media').get()).toEqual({ n: 0 });
    cancelAssetCandidate(f.scope, id);
  },
);
