import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import { candidate } from './historyCoverage.assets';
import { readEffect } from './historyCoverage.queries';

export const coverageScenarios = {
  'assets.import|file|desktop:call': async (verify) => {
    const f = fixture();
    const candidateId = await candidate(f);
    const { displayName, ...naming } = f.call<
      ReturnType<typeof import('./namingPresetImport').previewFileImport>
    >('naming.previewFile', { candidateId, stem: 'Photo' });
    const input = {
      candidateId,
      naming,
      choice: { kind: 'new', information: { displayName } },
      operationId: 'photo',
    };
    const capture = () =>
      captureCoverage(
        f.db,
        f.db
          .prepare("SELECT display_name FROM project_assets WHERE display_name='Photo.png'")
          .all(),
        f.histories(),
      );
    const saved = verify({
      input,
      db: f.db,
      sessionId: f.sessionId,
      capture,
      expected: {
        value: [{ display_name: 'Photo.png' }],
        kind: 'projectAsset',
        operationId: input.operationId,
        scopes: [f.projectScope],
      },
    });
    expect(saved).toMatchObject({ asset: { display_name: 'Photo.png' } });
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-photo'));
    expect(capture().value).toEqual([]);
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-photo'));
    expect(capture().value).toEqual([{ display_name: 'Photo.png' }]);
  },
  'assets.import|preset|desktop:call': async (verify) => {
    const f = fixture();
    const { id } = f.call<{ id: string }>('naming.edit', {
      action: 'create',
      operationId: 'preset',
      name: 'Image',
      prefix: 'pic',
      nextNumber: 9,
    });
    const candidateId = await candidate(f);
    const { displayName, ...naming } = f.call<
      ReturnType<typeof import('./namingPresetImport').previewPresetImport>
    >('naming.preview', { candidateId, presetId: id, description: '' });
    const input = {
      candidateId,
      operationId: 'take',
      choice: { kind: 'new', information: { displayName } },
      naming,
      association: null,
    };
    const capture = () =>
      captureCoverage(
        f.db,
        f.db.prepare('SELECT used_high,next_number FROM naming_presets WHERE id=?').get(id),
        f.histories(),
      );
    const saved = verify({
      input,
      db: f.db,
      sessionId: f.sessionId,
      capture,
      expected: {
        value: { used_high: 9, next_number: 10 },
        kind: 'projectAsset',
        operationId: input.operationId,
        scopes: [f.projectScope],
      },
    });
    expect(saved).toMatchObject({ asset: { display_name: 'pic0009.png' } });
    const after = capture();
    expect(f.call('assets.import', input)).toEqual(saved);
    expect(capture()).toEqual(after);
  },
  'naming.edit|update|desktop:call': (verify) => {
    const f = fixture();
    const { id } = f.call<{ id: string }>('naming.edit', {
      action: 'create',
      operationId: 'preset',
      name: 'Photo',
      prefix: 'img',
      nextNumber: 7,
    });
    const input = {
      action: 'update',
      id,
      expectedRevision: 1,
      operationId: 'change',
      name: 'Plate',
      prefix: 'PL',
      nextNumber: 9,
    };
    const capture = () =>
      captureCoverage(
        f.db,
        f.db.prepare('SELECT prefix,next_number FROM naming_presets').get(),
        f.histories(),
      );
    const saved = verify({
      input,
      db: f.db,
      sessionId: f.sessionId,
      capture,
      expected: {
        value: { prefix: 'pl', next_number: 9 },
        kind: 'namingPreset',
        operationId: input.operationId,
        scopes: [f.projectScope],
      },
    });
    expect(saved).toMatchObject({ name: 'Plate', revision: 2 });
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-change'));
    expect(capture().value).toEqual({ prefix: 'img', next_number: 7 });
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-change'));
    expect(capture().value).toEqual({ prefix: 'pl', next_number: 9 });
  },
  'naming.edit|delete|desktop:call': (verify) => {
    const f = fixture();
    const { id } = f.call<{ id: string }>('naming.edit', {
      action: 'create',
      operationId: 'preset',
      name: 'Photo',
      prefix: 'img',
      nextNumber: 7,
    });
    const input = { action: 'delete', id, expectedRevision: 1, operationId: 'remove' };
    const capture = () =>
      captureCoverage(f.db, f.db.prepare('SELECT id FROM naming_presets').all(), f.histories());
    expect(
      verify({
        input,
        db: f.db,
        sessionId: f.sessionId,
        capture,
        expected: {
          value: [],
          kind: 'namingPreset',
          operationId: input.operationId,
          scopes: [f.projectScope],
        },
      }),
    ).toBeNull();
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-delete'));
    expect(capture().value).toEqual([{ id }]);
  },
  'naming.list|project|desktop:call': (verify) => {
    const f = fixture();
    const saved = f.call('naming.edit', {
      action: 'create',
      operationId: 'preset',
      name: 'Photo',
      prefix: 'img',
      nextNumber: 7,
    });
    expect(verify(readEffect(f))).toEqual([saved]);
  },
  'naming.previewManuscript|source|desktop:call': (verify) => {
    const f = fixture();
    const asset = f.call<{ id: string; display_name: string }[]>('assets.list')[0]!;
    expect(verify(readEffect(f, { assetId: asset.id }))).toEqual({
      name: 'audio-03',
      sourceName: asset.display_name,
    });
  },
  'naming.previewFile|single|desktop:call': async (verify) => {
    const f = fixture();
    const candidateId = await candidate(f);
    expect(verify(readEffect(f, { candidateId }))).toEqual({
      mode: 'original',
      displayName: 'test.png',
    });
    expect(f.call('assets.candidate', { candidateId })).toMatchObject({ filename: 'test.png' });
  },
  'naming.preview|single|desktop:call': async (verify) => {
    const f = fixture();
    const { id } = f.call<{ id: string }>('naming.edit', {
      action: 'create',
      operationId: 'preset',
      name: 'Photo',
      prefix: 'img',
      nextNumber: 7,
    });
    const input = { candidateId: await candidate(f), presetId: id, description: 'Field Visit' };
    expect(verify(readEffect(f, input))).toMatchObject({
      number: 7,
      displayName: 'img0007_field_visit.png',
    });
  },
  'naming.edit|create|desktop:call': (verify) => {
    const f = fixture();
    const input = {
      action: 'create',
      operationId: 'preset',
      name: 'Photo',
      prefix: 'IMG',
      nextNumber: 7,
    };
    const capture = () =>
      captureCoverage(f.db, f.db.prepare('SELECT prefix FROM naming_presets').all(), f.histories());
    const saved = verify({
      input,
      db: f.db,
      sessionId: f.sessionId,
      capture,
      expected: {
        value: [{ prefix: 'img' }],
        kind: 'namingPreset',
        operationId: input.operationId,
        scopes: [f.projectScope],
      },
    });
    const after = capture();
    expect(f.call('naming.edit', input)).toEqual(saved);
    expect(capture()).toEqual(after);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void | Promise<void>>;
