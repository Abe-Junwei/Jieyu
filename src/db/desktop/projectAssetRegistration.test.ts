import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { registrationProject } from './projectAssetRegistration.fixture';
import { hashAssetFileSync } from './projectAssetFiles';
import {
  describeAssetCandidate,
  requireAssetCandidate,
  prepareAssetCandidate,
  resetAssetCandidates,
} from './projectAssetCandidates';
import { replaySessionHistory } from './historyCommands';
import { bindSessionEdit, expireSessionEdit } from './sessionEdit';
import {
  importProjectAsset,
  requalifyUnavailableAssets,
  type AssetImport,
} from './projectAssetImport';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import { historyState, withHistoryTransaction } from './sessionHistory';

afterEach(() => {
  resetAssetCandidates();
  expireSessionEdit();
});

const ready = async () => ({ status: 'ready' as const, durationSec: 1 });
function wav() {
  const bytes = Buffer.alloc(16044);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24);
  bytes.writeUInt32LE(16000, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(16000, 40);
  return bytes;
}
function fixture(text = false) {
  const f = registrationProject();
  const scope = { sessionId: randomUUID(), folder: f.folder, ownerId: 1, epoch: 1 };
  bindSessionEdit(scope.sessionId);
  const source = join(f.folder, text ? 'notes.txt' : 'take.wav');
  const bytes = text ? Buffer.from('Synthetic notes') : wav();
  writeFileSync(source, bytes);
  const digest = hashAssetFileSync(source);
  const media = join(f.folder, 'media', digest + '.wav');
  const attachment = join(f.folder, 'attachments', 'objects', digest);
  const prepare = async (available: boolean, assetId?: string): Promise<AssetImport> => ({
    candidateId: await prepareAssetCandidate(
      scope,
      source,
      () => true,
      available ? ready : async () => ({ status: 'unavailable' }),
    ),
    operationId: randomUUID(),
    choice:
      assetId !== undefined
        ? { kind: 'reuse', assetId, assetExpectedRevision: 0 }
        : {
            kind: 'new',
            information: {
              displayName: 'Title.png',
              description: null,
              sourceText: null,
              licenseText: null,
              accessText: null,
            },
          },
    association: null,
  });
  const save = (input: AssetImport) => importProjectAsset(f.db, scope, input);
  return { f, scope, prepare, save, bytes, media, attachment, source };
}

it('shares WAV bytes across separate assets and restores object identity on history replay', async () => {
  const { f, prepare, save, scope } = fixture();
  const first = save(await prepare(true));
  const input = await prepare(true);
  const second = save(input);
  expect(first.asset.display_name).toBe('Title.png');
  expect(second.asset).toMatchObject({
    media_id: first.asset.media_id,
  });
  expect(first.asset.media_id).not.toBeNull();
  expect(first.asset.id).not.toBe(second.asset.id);
  const { scopeId } = f;
  for (const direction of ['undo', 'redo'] as const) {
    const state = historyState(scope.sessionId, scopeId);
    const frameId = state[direction].at(-1)!.frameId;
    withHistoryTransaction(f.db, () =>
      replaySessionHistory(
        f.db,
        scope.sessionId,
        {
          scopeId,
          frameId,
          revisions: { [scopeId]: state.revision },
          operationId: randomUUID(),
        },
        direction,
      ),
    );
    expect(f.db.prepare('SELECT id FROM project_assets WHERE id=?').get(second.asset.id)).toEqual(
      direction === 'redo' ? { id: second.asset.id } : undefined,
    );
  }
  f.reopen();
  expect(save(input)).toEqual(second);
});

it.each(['media', 'attachment'] as const)(
  'rolls back a failed %s receipt, then registers one asset on retry',
  async (kind) => {
    const { f, prepare, save, source, media, attachment, bytes } = fixture(kind === 'attachment');
    const input = await prepare(kind === 'media');
    f.db.exec(
      "CREATE TEMP TRIGGER failed_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt refused'); END;",
    );
    expect(() => save(input)).toThrow('receipt refused');
    expect(existsSync(media)).toBe(false);
    expect(existsSync(attachment)).toBe(false);
    expect(readFileSync(source).equals(bytes)).toBe(true);
    expect(f.db.prepare('SELECT * FROM media').all()).toEqual([]);
    expect(f.db.prepare('SELECT * FROM attachment_files').all()).toEqual([]);
    expect(f.db.prepare('SELECT * FROM project_assets').all()).toEqual([]);
    f.db.exec('DROP TRIGGER failed_receipt');
    const saved = save(input).asset;
    expect(f.reopen().prepare('SELECT * FROM project_assets').all()).toEqual([saved]);
    expect(readFileSync(kind === 'media' ? media : attachment).equals(bytes)).toBe(true);
  },
);

for (const route of ['reuse', 'requalify'] as const) {
  it.each(['new', 'preexisting file', 'registered media'] as const)(
    route + ' preserves the object ID with no temporary asset, including rollback (%s)',
    async (mode) => {
      const existing = mode === 'registered media';
      const { f, prepare, save, media, attachment, bytes, source } = fixture();
      const original = save(await prepare(false)).asset;
      expect(original).toMatchObject({
        media_id: null,
        media_qualification_status: 'unavailable',
      });
      const other = existing ? save(await prepare(true)).asset : null;
      if (mode === 'preexisting file') {
        mkdirSync(join(f.folder, 'media'), { recursive: true });
        writeFileSync(media, bytes, { flag: 'wx' });
      }
      const inode = mode === 'new' ? null : statSync(media).ino;
      const input = route === 'reuse' ? await prepare(true, original.id) : null;
      const promote = async () =>
        input ? save(input) : requalifyUnavailableAssets(f.db, f.folder, ready);
      f.db.exec(`
 CREATE TEMP TRIGGER no_temporary_asset BEFORE INSERT ON project_assets BEGIN SELECT RAISE(ABORT,'temporary asset'); END;
 CREATE TEMP TRIGGER abort_promotion BEFORE UPDATE OF media_id ON project_assets BEGIN SELECT RAISE(ABORT,'promotion failed'); END;`);
      if (input) await expect(promote()).rejects.toThrow('promotion failed');
      else await promote();
      expect(f.db.prepare('SELECT * FROM project_assets WHERE id=?').get(original.id)).toEqual(
        original,
      );
      expect(f.db.prepare('SELECT id FROM media').all()).toEqual(
        other ? [{ id: other.media_id }] : [],
      );
      if (inode === null) expect(existsSync(media)).toBe(false);
      else {
        expect(statSync(media).ino).toBe(inode);
        expect(readFileSync(media).equals(bytes)).toBe(true);
      }
      expect(readFileSync(source).equals(bytes)).toBe(true);
      expect(readFileSync(attachment).equals(bytes)).toBe(true);
      f.db.exec('DROP TRIGGER abort_promotion');
      await promote();
      const db = f.reopen();
      assertProjectBusinessIntegrity(db);
      expect(db.prepare('SELECT * FROM project_assets').all()).toHaveLength(existing ? 2 : 1);
      const [registered] = db.prepare('SELECT id FROM media').all() as { id: string }[];
      expect(registered?.id).toBeTruthy();
      if (other) expect(registered?.id).toBe(other.media_id);
      expect(db.prepare('SELECT * FROM project_assets WHERE id=?').get(original.id)).toMatchObject({
        file_id: null,
        media_id: registered?.id,
        media_qualification_status: 'ready',
      });
      expect(readFileSync(media).equals(bytes)).toBe(true);
    },
  );
}

it('only publishes verified staged bytes and rejects a changed candidate', async () => {
  const { f, scope, prepare, save, media } = fixture();
  const input = await prepare(true);
  expect(describeAssetCandidate(f.db, scope, input.candidateId).filename).toBe('take.wav');
  writeFileSync(requireAssetCandidate(scope, input.candidateId).staged.readPath(), 'bad');
  expect(() => save(input)).toThrow();
  expect(existsSync(media)).toBe(false);
  expect(f.db.prepare('SELECT id FROM project_assets').all()).toEqual([]);
});

it('does not remove an existing unregistered attachment on receipt failure or replace it on retry', async () => {
  const { f, prepare, save, attachment, bytes, source } = fixture(true);
  const input = await prepare(false);
  writeFileSync(attachment, bytes, { flag: 'wx' });
  const inode = statSync(attachment).ino;
  f.db.exec(
    "CREATE TEMP TRIGGER fail_existing BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt refused'); END",
  );
  expect(() => save(input)).toThrow('receipt refused');
  expect(statSync(attachment).ino).toBe(inode);
  expect(readFileSync(attachment)).toEqual(bytes);
  expect(readFileSync(source)).toEqual(bytes);
  expect(f.db.prepare('SELECT id FROM attachment_files').all()).toEqual([]);
  f.db.exec('DROP TRIGGER fail_existing');
  const { asset } = save(input);
  expect(f.reopen().prepare('SELECT file_id FROM project_assets').all()).toEqual([
    { file_id: asset.file_id },
  ]);
  expect(statSync(attachment).ino).toBe(inode);
});

it('does not quarantine a conflicting media target on registration and can retry the same candidate', async () => {
  const { f, prepare, save, media, bytes } = fixture();
  const input = await prepare(true);
  const dir = join(f.folder, 'media');
  mkdirSync(dir, { recursive: true });
  writeFileSync(media, 'other bytes', { flag: 'wx' });
  const ino = statSync(media).ino;
  const before = readdirSync(dir);
  expect(() => save(input)).toThrow('hash does not match');
  expect(readdirSync(dir)).toEqual(before);
  expect(readFileSync(media, 'utf8')).toBe('other bytes');
  expect(statSync(media).ino).toBe(ino);
  expect(f.db.prepare('SELECT id FROM media').all()).toEqual([]);
  expect(f.db.prepare('SELECT id FROM project_assets').all()).toEqual([]);
  renameSync(media, join(f.folder, 'other.wav'));
  const result = save(input);
  expect(readFileSync(media)).toEqual(bytes);
  expect(f.reopen().prepare('SELECT id FROM project_assets').get()).toEqual({
    id: result.asset.id,
  });
});
