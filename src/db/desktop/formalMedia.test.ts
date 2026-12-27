import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { formalMedia } from './formalMedia';
import { InvalidReadScope } from './formalRead';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import type { Media } from './media';
import { assetBytesHash } from './projectAssetFiles';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';

function add(f: ReturnType<typeof fixture>, label: string, body = label) {
  const relpath = 'private-' + label + '.wav';
  writeFileSync(join(f.folder, relpath), body);
  return f.call<Media>('media.create', {
    filename: label,
    relpath,
    sha256: assetBytesHash(Buffer.from(body)),
    duration: 3,
  });
}

it('preserves active desktop order and display aliases after reopening without file identifiers', () => {
  const f = fixture();
  const visible = add(f, 'Field recording');
  const retired = add(f, 'Retired');
  f.call('media.delete', { id: retired.id });
  f.reopen();
  const desktop = f.call<Media[]>('media.list');
  expect(desktop.map((row) => row.id).sort()).toEqual([f.media.id, visible.id].sort());
  const expected = desktop.map(({ id, filename, duration, createdAt }) => ({
    id,
    displayName: filename,
    duration,
    createdAt,
  }));
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const rows = formalMedia(db, 'media.list', {});
    expect(rows).toEqual(expected);
    expect(rows).toContainEqual(
      expect.objectContaining({ id: visible.id, displayName: 'Field recording' }),
    );
    expect(JSON.stringify(rows)).not.toContain('private-');
    expect(JSON.stringify(rows)).not.toContain(visible.sha256);
  });
});

it('omits protected originals across file stores, unqualified media and path labels', () => {
  const f = fixture();
  const { assetId } = linkSharedAsset(f);
  const alias = add(f, 'Other name', 'coverage bytes');
  f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(assetId);
  const unavailable = add(f, 'Unsupported');
  f.db
    .prepare("UPDATE project_assets SET media_qualification_status='unavailable' WHERE media_id=?")
    .run(unavailable.id);
  const path = add(f, 'Invalid label');
  f.db
    .prepare('UPDATE project_assets SET display_name=? WHERE media_id=?')
    .run('C:\\private\\test.wav', path.id);
  expect(f.call('media.list')).toContainEqual(
    expect.objectContaining({ id: alias.id, filename: '' }),
  );
  const ids = formalMedia(f.db, 'media.list', {}).map((row) => row.id);
  expect(ids).toEqual([f.media.id]);
  expect(() => formalMedia(f.db, 'media.listDeleted', {})).toThrow(InvalidReadScope);
  expect(() => formalMedia(f.db, 'media.list', { deleted: 'true' })).toThrow(InvalidReadScope);
});
