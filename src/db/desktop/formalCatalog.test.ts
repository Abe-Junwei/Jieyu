import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import { formalCatalog } from './formalCatalog';
import { InvalidReadScope } from './formalRead';
import type { ProjectBridge, ProjectLanguage, ProjectOrthography } from './catalog';

const languageId = 'synthetic-fixture-language';
it('matches the reopened desktop catalog and only returns active mappings without private samples', () => {
  const f = fixture();
  const read = () => f.call<ProjectLanguage>('catalog.getLanguage', { id: languageId });
  f.call('catalog.updateLanguage', {
    id: languageId,
    operationId: 'place',
    expectedRevision: read().revision,
    change: {
      action: 'place',
      value: {
        id: '',
        description: 'private-place',
        country_code: null,
        latitude: 12.345,
        longitude: 23.456,
      },
    },
  });
  const create = (scriptTag: string) =>
    f.call<ProjectOrthography>('orthographies.create', {
      languageId,
      name: { und: scriptTag },
      scriptTag,
      sourceType: 'user-custom',
      fields: { normalization: 'NFC', notes: 'private-note', font: '/private/font' },
    });
  const source = create('Latn'),
    target = create('Cyrl');
  const params = {
    sourceOrthographyId: source.id,
    targetOrthographyId: target.id,
    sourceRevision: 0,
    targetRevision: 0,
    engine: 'table-map',
  };
  const rules = {
    mappings: [
      { from: 'x', to: 'ý' },
      { from: 'q', to: '' },
    ],
  };
  const active = f.call<ProjectBridge>('bridges.create', {
    ...params,
    status: 'active',
    rules,
    sampleCases: [{ input: 'private-sample', expectedOutput: 'private-sample' }],
  });
  f.call('bridges.create', {
    ...params,
    sourceOrthographyId: target.id,
    targetOrthographyId: source.id,
    status: 'draft',
    rules: { mappings: [{ from: 'private-draft', to: 'a' }] },
  });
  f.reopen();
  const desktop = f.call<ProjectLanguage[]>('catalog.listLanguages');
  const detail = read();
  const schemes = f.call<ProjectOrthography[]>('orthographies.list', { languageId });
  expect(detail.profile?.places[0]?.description).toBe('private-place');
  expect(schemes[0]?.fields?.notes).toBe('private-note');
  expect(f.call('bridges.list')).toHaveLength(2);
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const rows = formalCatalog(db, 'catalog.listLanguages', {});
    expect(rows).toMatchObject(
      desktop.map(({ id, name, revision, names }) => ({ id, name, revision, names })),
    );
    const language = formalCatalog(db, 'catalog.getLanguage', { languageId });
    expect(language).toMatchObject([
      {
        id: detail.id,
        revision: detail.revision,
        name: detail.name,
        profile: { abbreviation: detail.profile?.abbreviation },
      },
    ]);
    const orthographies = formalCatalog(db, 'orthographies.list', { languageId });
    expect(orthographies).toMatchObject(
      schemes.map(({ id, scriptTag, revision }) => ({
        id,
        scriptTag,
        revision,
        fields: { normalization: 'NFC' },
      })),
    );
    const bridges = formalCatalog(db, 'bridges.list', {});
    expect(bridges).toHaveLength(1);
    expect(bridges).toMatchObject([
      { id: active.id, revision: active.revision, status: 'active', rules },
    ]);
    const json = JSON.stringify([rows, language, orthographies, bridges]);
    expect(json).not.toContain('private-');
    expect(json).not.toMatch(
      /12\.345|23\.456|places|fieldValues|sampleCases|aliases|history|\/private\/font/,
    );
  });
});

it('rejects unknown languages and selectors that would be ignored by the desktop call', () => {
  const { db } = fixture();
  const reject = (command: string, args: Record<string, string>) =>
    expect(() => formalCatalog(db, command, args)).toThrow(InvalidReadScope);
  for (const command of ['catalog.getLanguage', 'orthographies.list']) {
    reject(command, {});
    reject(command, { languageId: ' ' });
    reject(command, { languageId: 'missing' });
    reject(command, { languageId: languageId + '\0extra' });
    reject(command, { languageId, table: 'languages' });
  }
  reject('catalog.listLanguages', { languageId });
  reject('bridges.list', { status: 'draft' });
  reject('bridges.get', { languageId });
});
