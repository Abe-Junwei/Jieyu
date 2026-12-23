import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { registrationProject } from './projectAssetRegistration.fixture';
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

it('registers media and source assets once and keeps file storage separate', () => {
  const f = registrationProject();
  const { db, folder } = f;
  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  const { fileId } = storeAttachmentFile(db, folder, {
    kind: 'image',
    mimeType: 'image/png',
    bytes,
    operationId: 'image',
  });
  expect(db.prepare('SELECT id FROM project_assets').all()).toEqual([]);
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
  expect(
    reopened.prepare('SELECT display_name FROM project_assets ORDER BY display_name').all(),
  ).toEqual(['file.png', 'label.jpg', 'wrong.mp3'].map((display_name) => ({ display_name })));
  expect(
    reopened
      .prepare(
        'SELECT relpath FROM project_source_files JOIN project_assets ON project_assets.source_file_id=project_source_files.id',
      )
      .get(),
  ).toEqual({ relpath: source.relpath });
});
it('restores explicit source information on redo and rejects stale history after an edit', () => {
  const f = registrationProject();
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
  db.prepare('UPDATE project_assets SET source_text=? WHERE id=?').run('Field source', id);
  const frame = assetChange(db, null, id);
  const replay = db.transaction((forward: boolean) => replayAssetChange(db, frame, forward));
  replay(false);
  expect(db.prepare('SELECT id FROM project_assets WHERE id=?').get(id)).toBeUndefined();
  replay(true);
  expect(getProjectAsset(db, id).asset).toMatchObject({
    id,
    source_text: 'Field source',
    file_id: fileId,
  });
  db.prepare('UPDATE project_assets SET source_text=? WHERE id=?').run('Later source', id);
  expect(() => replay(false)).toThrow('stale');
  expect(getProjectAsset(f.reopen(), id).asset).toMatchObject({
    id,
    source_text: 'Later source',
    file_id: fileId,
  });
});
