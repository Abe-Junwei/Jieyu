import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { numberedProject } from '../../test/projectIdentifierFixture';
import { storeAttachmentFile } from './attachments';
import { assetBytesHash } from './projectAssetFiles';
import { createMedia, storeMediaRow } from './media';
import {
  registerMediaAsset,
  registerProjectAsset,
  registerSourceAsset,
  getProjectAsset,
} from './projectAssets';
import { assetChange, replayAssetChange } from './projectAssetHistory';
import { assertIdentifierIntegrity, readNumberState } from './projectIdentifiers';

it('numbers each permanent registration once, without treating storage or a repeated source as a new object', () => {
  const f = numberedProject();
  const { db, folder } = f;
  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  const { fileId } = storeAttachmentFile(db, folder, {
    kind: 'image',
    mimeType: 'image/png',
    bytes,
    operationId: 'image',
  });
  expect(readNumberState(db).locked).toBe(false);
  const wav = Buffer.from('RIFF0000WAVEfmt ');
  writeFileSync(join(folder, 'speech.wav'), wav);
  const input = {
    relpath: 'speech.wav',
    sha256: assetBytesHash(wav),
    filename: 'label.jpg',
    duration: 1,
  };
  expect(() => storeMediaRow(db, folder, input)).toThrow('transaction');
  const media = createMedia(db, folder, input);
  const sourceBytes = Buffer.from('<ANNOTATION_DOCUMENT/>');
  const sha256 = assetBytesHash(sourceBytes);
  const source = { relpath: 'sources/' + sha256 + '.eaf', format: 'eaf', sha256 };
  mkdirSync(join(folder, 'sources'), { recursive: true });
  writeFileSync(join(folder, source.relpath), sourceBytes);
  db.transaction(() => {
    registerMediaAsset(db, media.id, 'duplicate');
    registerProjectAsset(db, { kind: 'attachment', id: fileId }, 'wrong.mp3');
    expect(registerSourceAsset(db, source, 'file.png', sourceBytes.length)).toBeTruthy();
    expect(registerSourceAsset(db, source, 'alias', sourceBytes.length)).toBeUndefined();
  })();
  const reopened = f.reopen();
  assertIdentifierIntegrity(reopened);
  expect(
    reopened.prepare('SELECT number_kind,serial FROM project_assets ORDER BY number_kind').all(),
  ).toEqual(['aud', 'img', 'res'].map((number_kind) => ({ number_kind, serial: 1 })));
  expect(reopened.prepare('SELECT SUM(high_water) AS n FROM identifier_counters').get()).toEqual({
    n: 3,
  });
});
it('restores multiple private origins and rejects undo after another origin arrives', () => {
  const f = numberedProject();
  const { db, folder } = f;
  const { fileId } = storeAttachmentFile(db, folder, {
    kind: 'document',
    mimeType: 'text/plain',
    bytes: Buffer.from('abc'),
    operationId: 'text',
  });
  const id = db.transaction(() =>
    registerProjectAsset(db, { kind: 'attachment', id: fileId }, 'notes'),
  )();
  const add = (source: string) =>
    db
      .prepare(
        "INSERT INTO identifier_origins(asset_id,relation,source_project_id,source_domain,source_object_id,source_number) VALUES(?,'imported',?,'asset','original','Ex_res_0010')",
      )
      .run(id, source);
  add('source-b');
  add('source-a');
  const frame = assetChange(db, null, id);
  expect(JSON.stringify(getProjectAsset(db, id))).not.toContain('source-a');
  const replay = db.transaction((forward: boolean) => replayAssetChange(db, frame, forward));
  replay(false);
  expect(db.prepare('SELECT * FROM identifier_origins').all()).toEqual([]);
  replay(true);
  const origins = () =>
    db.prepare('SELECT source_project_id FROM identifier_origins ORDER BY source_project_id').all();
  expect(origins()).toEqual([{ source_project_id: 'source-a' }, { source_project_id: 'source-b' }]);
  add('later');
  expect(() => replay(false)).toThrow('stale');
  expect(origins()).toHaveLength(3);
  const reopened = f.reopen();
  assertIdentifierIntegrity(reopened);
  expect(getProjectAsset(reopened, id).asset).toMatchObject({ serial: 1, number_kind: 'res' });
  expect(reopened.prepare('SELECT COUNT(*) AS n FROM identifier_origins').get()).toEqual({ n: 3 });
});
