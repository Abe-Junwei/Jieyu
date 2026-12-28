import { expect, it } from 'vitest';
import { candidate } from './historyCoverage.assets';
import { fixture } from './historyCoverage.fixture';
import { formalNaming } from './formalNaming';
import { InvalidReadScope } from './formalRead';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import type { PresetImportIntent } from './namingPresetImport';

function setup() {
  const f = fixture();
  const { id: presetId } = f.call<{ id: string }>('naming.edit', {
    action: 'create',
    operationId: 'preset',
    name: 'Photo',
    prefix: 'img',
    nextNumber: 7,
  });
  const [{ id: assetId }] = f.call<[{ id: string }]>('assets.list');
  return { f, presetId, assetId };
}

it('reopens naming presets and matches desktop previews without consuming a number', async () => {
  const { f, presetId, assetId } = setup();
  f.reopen();
  const list = f.call('naming.list');
  const description = 'Field Visit';
  const preview = f.call<PresetImportIntent & { displayName: string }>('naming.preview', {
    candidateId: await candidate(f),
    presetId,
    description,
  });
  const manuscript = f.call('naming.previewManuscript', { assetId });
  expect(preview.displayName).toBe('img0007_field_visit.png');
  expect(manuscript).toMatchObject({ name: 'audio-03' });
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const args = { presetId, filename: 'Test.PNG', description };
    const { number, expectedRevision, displayName } = preview;
    expect(formalNaming(db, 'naming.preview', args)).toEqual([
      { presetId, number, expectedRevision, displayName },
    ]);
    expect(formalNaming(db, 'naming.previewManuscript', { assetId })).toEqual([manuscript]);
    expect(formalNaming(db, 'naming.previewManuscript', { name: 'Cafe\u0301' })).toEqual([
      { name: 'Café', sourceName: null },
    ]);
    expect(formalNaming(db, 'naming.list', {})).toEqual(list);
  });
});

it('rejects paths, ephemeral candidates, invalid scopes, protected sources and disabled presets', () => {
  const { f, presetId, assetId } = setup();
  const reject = (command: string, args: Record<string, string>) => {
    expect(() => formalNaming(f.db, command, args)).toThrow(InvalidReadScope);
  };
  reject('naming.previewManuscript', {});
  reject('naming.previewManuscript', { assetId: 'missing' });
  reject('naming.previewManuscript', { name: 'audio-03/child' });
  reject('naming.list', { assetId });
  reject('naming.preview', { presetId, filename: 'x.png', candidateId: 'temporary' });
  for (const filename of ['../private.png', 'C:\\private.png', 'file:secret', '.', '..', ''])
    reject('naming.preview', { presetId, filename });
  f.call('naming.edit', {
    action: 'disable',
    operationId: 'disable',
    id: presetId,
    expectedRevision: 1,
  });
  reject('naming.preview', { presetId, filename: 'x.png' });
  f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(assetId);
  reject('naming.previewManuscript', { assetId });
  reject('naming.previewManuscript', { assetId, name: 'Manual' });
});
