import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { parseConversionSource } from './conversionSource';
import { getLayer } from './layers';
import { readExistingProjectIdentity } from './openProject';
import { assertProjectBusinessIntegrity } from './projectIntegrity';

const item = {
  languageId: 'L',
  sourceId: 'S',
  targetId: 'T',
  bridgeId: 'R',
  sourceRevision: 0,
  targetRevision: 1,
  bridgeRevision: 2,
  rulesDigest: 'b'.repeat(64),
  configDigest: 'c'.repeat(64),
};
const valid = {
  version: 1,
  inputLayerId: 'former',
  generatedAt: '2026-12-21T00:00:00.000Z',
  inputDigest: 'a'.repeat(64),
  directions: [item],
};
it('accepts strict historical v1 facts without live references', () => {
  expect(parseConversionSource(JSON.stringify(valid))).toEqual(valid);
  for (const patch of [
    { version: 2 },
    { inputLayerId: '' },
    { generatedAt: '2026' },
    { inputDigest: 'bad' },
    { accessRights: 'open' },
    { directions: [] },
    { directions: [item, item] },
    ...[
      { sourceId: 'T' },
      { targetRevision: -1 },
      { sourceRevision: 2 ** 53 },
      { bridgeRevision: 1.1 },
      { rulesDigest: '' },
      { extra: 0 },
    ].map((value) => ({ directions: [{ ...item, ...value }] })),
  ]) {
    expect(() => parseConversionSource(JSON.stringify({ ...valid, ...patch }))).toThrow(
      'invalid layer conversion source',
    );
  }
});
it('checks the live host on public open and integrity checks without requiring a historical input', () => {
  const f = fixture();
  const { id } = f.call<{ id: string }>('layers.create', {
    manuscriptId: f.a.scope.slice('manuscript/'.length),
    key: 'spelling',
    name: { und: 'spelling' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.a.unit.layerId }],
  });
  const set = (source: object) =>
    f.db
      .prepare('UPDATE layers SET conversion_source_json=? WHERE id=?')
      .run(JSON.stringify(source), id);
  set(valid);
  f.reopen();
  expect(getLayer(f.db, id)?.conversionSource).toEqual(valid);
  const rejected = (message: string) => {
    expect(() => assertProjectBusinessIntegrity(f.db)).toThrow(message);
    expect(() => readExistingProjectIdentity(f.folder)).toThrow(message);
  };
  set({ ...valid, inputLayerId: id });
  rejected('invalid layer conversion source');
  set(valid);
  f.db.prepare('DELETE FROM layer_links WHERE layer_id=?').run(id);
  rejected('invalid layer conversion host');
});
