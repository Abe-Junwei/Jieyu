import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { numberedProject, type Db } from '../../test/projectIdentifierFixture';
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

function ledger(db: Db) {
  assertProjectBusinessIntegrity(db);
  return db
    .prepare('SELECT kind,high_water FROM identifier_counters WHERE high_water>0 ORDER BY kind')
    .all();
}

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
  const f = numberedProject();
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

it('allocates per new asset over shared WAV bytes and restores the same serial on history replay', async () => {
  const { f, prepare, save, scope } = fixture();
  const first = save(await prepare(true));
  const input = await prepare(true);
  const second = save(input);
  expect(first.asset).toMatchObject({ number_kind: 'aud', serial: 1 });
  expect(second.asset).toMatchObject({
    number_kind: 'aud',
    serial: 2,
    media_id: first.asset.media_id,
  });
  expect(first.asset.media_id).not.toBeNull();
  expect(first.asset.id).not.toBe(second.asset.id);
  const scopeId = 'project/p';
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
    expect(
      f.db.prepare('SELECT id,serial FROM project_assets WHERE id=?').get(second.asset.id),
    ).toEqual(direction === 'redo' ? { id: second.asset.id, serial: 2 } : undefined);
    expect(ledger(f.db)).toEqual([{ kind: 'aud', high_water: 2 }]);
  }
  f.reopen();
  expect(save(input)).toEqual(second);
  expect(ledger(f.db)).toEqual([{ kind: 'aud', high_water: 2 }]);
});

it.each(['media', 'attachment'] as const)(
  'rolls back a failed %s receipt, then allocates the first serial once on retry',
  async (kind) => {
    const { f, prepare, save, source, media, attachment, bytes } = fixture(kind === 'attachment');
    const pool = kind === 'media' ? 'aud' : 'res';
    const input = await prepare(kind === 'media');
    f.db.exec(
      "CREATE TEMP TRIGGER failed_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt refused'); END;",
    );
    expect(() => save(input)).toThrow('receipt refused');
    expect(ledger(f.db)).toEqual([]);
    expect(existsSync(media)).toBe(false);
    expect(existsSync(attachment)).toBe(false);
    expect(readFileSync(source).equals(bytes)).toBe(true);
    expect(f.db.prepare('SELECT * FROM media').all()).toEqual([]);
    expect(f.db.prepare('SELECT * FROM attachment_files').all()).toEqual([]);
    expect(f.db.prepare('SELECT * FROM project_assets').all()).toEqual([]);
    f.db.exec('DROP TRIGGER failed_receipt');
    expect(save(input).asset).toMatchObject({ number_kind: pool, serial: 1 });
    expect(ledger(f.reopen())).toEqual([{ kind: pool, high_water: 1 }]);
    expect(readFileSync(kind === 'media' ? media : attachment).equals(bytes)).toBe(true);
  },
);

for (const route of ['reuse', 'requalify'] as const) {
  it.each(['new', 'preexisting file', 'registered media'] as const)(
    route + ' preserves the number with no temporary asset, including rollback (%s)',
    async (mode) => {
      const existing = mode === 'registered media';
      const { f, prepare, save, media, attachment, bytes, source } = fixture();
      const original = save(await prepare(false)).asset;
      expect(original).toMatchObject({
        serial: 1,
        number_kind: 'aud',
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
      const counters = [{ kind: 'aud', high_water: existing ? 2 : 1 }];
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
      expect(ledger(f.db)).toEqual(counters);
      f.db.exec('DROP TRIGGER abort_promotion');
      await promote();
      const db = f.reopen();
      expect(ledger(db)).toEqual(counters);
      expect(db.prepare('SELECT * FROM project_assets').all()).toHaveLength(existing ? 2 : 1);
      const [registered] = db.prepare('SELECT id FROM media').all() as { id: string }[];
      expect(registered?.id).toBeTruthy();
      if (other) expect(registered?.id).toBe(other.media_id);
      expect(db.prepare('SELECT * FROM project_assets WHERE id=?').get(original.id)).toMatchObject({
        number_kind: 'aud',
        serial: 1,
        file_id: null,
        media_id: registered?.id,
        media_qualification_status: 'ready',
      });
      expect(readFileSync(media).equals(bytes)).toBe(true);
    },
  );
}

it('compares the private preview with the confirmed original and rolls back a changed type', async () => {
  const { f, scope, prepare, save, media } = fixture();
  const input = await prepare(true);
  const preview = () => describeAssetCandidate(f.db, scope, input.candidateId);
  expect(preview().numberKind).toBe('aud');
  expect(ledger(f.db)).toEqual([]);
  requireAssetCandidate(scope, input.candidateId).previewNumberKind = 'vid';
  expect(() => save(input)).toThrow('number kind changed');
  expect(ledger(f.db)).toEqual([]);
  expect(existsSync(media)).toBe(false);
  expect(preview().numberKind).toBe('aud');
  expect(save(input).asset).toMatchObject({ number_kind: 'aud', serial: 1 });
});
