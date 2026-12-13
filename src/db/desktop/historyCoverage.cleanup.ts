import { expect, vi } from 'vitest';
import { realpathSync, existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './historyCoverage.fixture';
import { image, png } from './historyCoverage.assets';
import { assetBytesHash } from './projectAssetFiles';
import { storeAttachmentFile } from './attachments';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { MediaTrash } from './mediaCleanup';
import type { AssetSnapshot } from './projectAssets';
import type { Unit } from './units';

type Fixture = ReturnType<typeof fixture>;
function cleanup(f: Fixture, input: unknown, path: string, row: () => unknown) {
  const trash = vi.fn<MediaTrash>(async (file) => {
    if (realpathSync(file) !== realpathSync(path)) throw new Error('unexpected trash path');
    unlinkSync(file);
    return 'moved';
  });
  const read = () => [existsSync(path), row() !== undefined];
  expect(read()).toEqual([true, true]);
  const value = [false, false];
  return {
    effect: {
      db: f.db,
      sessionId: f.sessionId,
      input,
      trash,
      capture: () => captureCoverage(f.db, read(), f.snapshot().histories),
      expected: { value, scopes: [], kind: 'cleanup', operationId: '' },
    },
    check() {
      expect(trash).toHaveBeenCalledTimes(1);
      for (const direction of ['redo', 'undo'] as const) {
        f.call('history.' + direction, f.request(f.b.scope, direction, 'after-' + direction));
        expect(f.call<Unit>('units.get', { id: f.b.unit.id }).skipProcessing).toBe(
          direction === 'redo',
        );
      }
      f.reopen();
      expect(read()).toEqual(value);
    },
  };
}
export const coverageScenarios = {
  'assets.purge|manual|desktop:call': async (verify) => {
    const f = fixture(),
      remaining = f.snapshot().histories;
    const assetId = await image(f);
    const request = (operationId: string) => {
      const asset = f.call<AssetSnapshot>('assets.get', { assetId }).asset;
      return {
        assetId,
        operationId,
        assetExpectedRevision: asset.metadata_revision,
        assetExpectedGeneration: asset.lifecycle_generation,
      };
    };
    f.call('assets.delete', request('delete'));
    const state = f.state(f.projectScope);
    expect(state.undo.length).toBe(remaining[f.projectScope]!.undo.length + 2);
    remaining[f.projectScope]!.revision = state.revision + 1;
    const c = cleanup(
      f,
      request('purge'),
      join(f.folder, 'attachments/objects', assetBytesHash(png)),
      () => f.db.prepare('SELECT id FROM project_assets WHERE id=?').get(assetId),
    );
    expect(await verify({ ...c.effect, remaining })).toEqual({
      assetId,
      state: 'purged',
      fileRemoved: true,
    });
    c.check();
    expect(f.call<Unit>('units.get', { id: f.b.unit.id }).skipProcessing).toBe(false);
  },
  'attachments.finishCleanup|queued|desktop:call': async (verify) => {
    const f = fixture();
    const { fileId, sha256 } = storeAttachmentFile(f.db, f.folder, {
      kind: 'audio',
      mimeType: 'audio/wav',
      bytes: Buffer.from('clip'),
      operationId: 'clip',
    });
    f.db.prepare("UPDATE attachment_files SET state='cleanup_pending' WHERE id=?").run(fileId);
    const c = cleanup(f, { fileId }, join(f.folder, 'attachments/objects', sha256), () =>
      f.db.prepare('SELECT id FROM attachment_files WHERE id=?').get(fileId),
    );
    expect(await verify(c.effect)).toEqual({ fileId, state: 'removed' });
    c.check();
    expect(f.call<Unit>('units.get', { id: f.b.unit.id }).skipProcessing).toBe(false);
  },
  'media.finishCleanup|expired|desktop:call': async (verify) => {
    const f = fixture(),
      bytes = Buffer.from('expired'),
      path = join(f.folder, 'gone.wav');
    writeFileSync(path, bytes);
    const past = '2020-01-01T00:00:00.000Z';
    f.db
      .prepare(
        "INSERT INTO media(id,relpath,sha256,filename,duration,created_at,deleted_at,retain_until,reminder_shown_at) VALUES ('gone','gone.wav',?,'gone.wav',1,?,?,?,?)",
      )
      .run(assetBytesHash(bytes), past, past, past, past);
    const input = { id: 'gone', operationId: 'op-clean' };
    const c = cleanup(f, input, path, () =>
      f.db.prepare('SELECT id FROM media WHERE id=?').get(input.id),
    );
    expect(await verify(c.effect)).toMatchObject({ id: input.operationId, state: 'confirmed' });
    c.check();
    expect(f.call<Unit>('units.get', { id: f.b.unit.id }).skipProcessing).toBe(false);
    expect(
      f.db.prepare('SELECT state FROM media_cleanups WHERE id=?').get(input.operationId),
    ).toEqual({ state: 'confirmed' });
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => Promise<void>>;
