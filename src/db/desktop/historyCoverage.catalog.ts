import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import { readEffect } from './historyCoverage.queries';
import type { ProjectLanguage, ProjectOrthography, ProjectBridge } from './catalog';

const languageId = 'synthetic-fixture-language';
function paired() {
  const f = fixture();
  const create = (scriptTag: string) =>
    f.call<ProjectOrthography>('orthographies.create', {
      languageId,
      name: { und: scriptTag },
      scriptTag,
      sourceType: 'user-custom',
    });
  const source = create('Latn'),
    target = create('Cyrl');
  const params = {
    sourceOrthographyId: source.id,
    targetOrthographyId: target.id,
    engine: 'table-map',
    sourceRevision: 0,
    targetRevision: 0,
    status: 'draft',
    rules: { mappings: [{ from: 'a', to: 'b' }] },
  };
  return { f, source, target, params };
}
function edit<T>(f: ReturnType<typeof fixture>, args: object, read: () => T, value: T) {
  const operationId = 'catalog-edit',
    input = { ...args, operationId };
  const before = read(),
    capture = () => captureCoverage(f.db, read(), f.histories());
  expect(before).not.toEqual(value);
  return {
    effect: {
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture,
      expected: { kind: 'catalog', operationId, scopes: [f.projectScope], value },
    },
    check: (retry: () => unknown) => {
      const after = capture();
      retry();
      expect(capture()).toEqual(after);
      f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-catalog'));
      expect(read()).toEqual(before);
      f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-catalog'));
      expect(read()).toEqual(value);
      f.reopen();
      expect(read()).toEqual(value);
    },
  };
}
export const coverageScenarios = {
  'materialTerms.remove|unused|desktop:call': (verify) => {
    const f = fixture();
    f.db
      .prepare(
        "INSERT INTO participant_terms(id,kind,label,name_key) VALUES ('unused','genre','Unused','unused')",
      )
      .run();
    const read = () =>
      f.db.prepare("SELECT label FROM participant_terms WHERE id='unused'").get() ?? null;
    const c = edit(f, { id: 'unused', expectedRevision: 0 }, read, null);
    expect(verify(c.effect)).toEqual({ id: 'unused' });
    c.check(() => f.call('materialTerms.remove', c.effect.input));
  },
  'catalog.ensureProjectDefinition|new|desktop:call': (verify) => {
    const f = fixture(),
      params = {
        id: 'new-language',
        name: { und: 'Example' },
        sourceType: 'user-custom',
        aliases: [{ alias: 'X', aliasType: 'search' }],
      };
    const read = () => f.call<ProjectLanguage | null>('catalog.getLanguage', { id: params.id });
    const c = edit(f, params, () => read()?.id, params.id);
    const created = verify(c.effect);
    expect(created).toMatchObject({ id: params.id, history: ['create'] });
    const before = f.histories();
    expect(f.call('catalog.ensureProjectDefinition', params)).toEqual(created);
    expect(f.histories()).toEqual(before);
    c.check(() => f.call('catalog.ensureProjectDefinition', c.effect.input));
    expect(read()).toEqual(created);
  },
  'catalog.updateLanguage|bound|desktop:call': (verify) => {
    const f = fixture(),
      params = { id: languageId, locale: 'und', value: 'Renamed' };
    const c = edit(
      f,
      params,
      () => f.call<ProjectLanguage>('catalog.getLanguage', { id: languageId }).name.und,
      'Renamed',
    );
    expect(verify(c.effect)).toMatchObject({ name: { und: 'Renamed' } });
    c.check(() => f.call('catalog.updateLanguage', c.effect.input));
  },
  'catalog.updateLanguage|extensions|desktop:call': (verify) => {
    const f = fixture();
    const field = f.call<{ id: string; revision: number }>('customFields.createDefinition', {
      targetType: 'language',
      name: { und: 'Field label' },
      fieldType: 'text',
      required: false,
    });
    const ref = f.call<{ id: string }>('customFields.createDefinition', {
      targetType: 'manuscript',
      name: { und: 'Language' },
      fieldType: 'ref',
      targetTypes: ['language'],
      cardinality: 'one',
    });
    const read = () => f.call<ProjectLanguage>('catalog.getLanguage', { id: languageId });
    const patch = (searchAliasChanges: { id: string | null; alias: string | null }[]) => ({
      id: languageId,
      expectedRevision: read().revision,
      change: { action: 'profile', fields: {}, searchAliasChanges },
    });
    f.call(
      'catalog.updateLanguage',
      patch(['First', 'Second'].map((alias) => ({ id: null, alias }))),
    );
    const row = (alias: string) => read().aliases.find((item) => item.alias === alias)!.id;
    const args = patch([
      { id: row('First'), alias: 'Revised' },
      { id: row('Second'), alias: null },
      { id: null, alias: 'New' },
    ]);
    const c = edit(
      f,
      {
        ...args,
        change: {
          ...args.change,
          fieldChanges: [
            { definitionId: field.id, expectedRevision: field.revision, value: 'Survey' },
          ],
        },
      },
      () => {
        const data = read();
        const matches = f.call<import('./customFieldReferences').CustomReferencePage>(
          'customFields.searchReferences',
          {
            definitionId: ref.id,
            query: 'Revised',
            offset: 0,
          },
        );
        return {
          value: data.profile!.fieldValues[field.id],
          aliases: data.aliases
            .filter((item) => item.sourceType === 'user-custom' && item.aliasType === 'search')
            .map((item) => item.alias)
            .sort(),
          ids: matches.entries.map((item) => item.ref.targetId),
        };
      },
      { value: 'Survey', aliases: ['New', 'Revised'], ids: [languageId] },
    );
    expect(verify(c.effect)).toMatchObject({ id: languageId });
    c.check(() => f.call('catalog.updateLanguage', c.effect.input));
  },
  'catalog.updateLanguage|place|desktop:call': (verify) => {
    const f = fixture();
    const read = () => f.call<ProjectLanguage>('catalog.getLanguage', { id: languageId });
    const change = {
      action: 'place',
      value: { id: '', description: 'Valley', country_code: null, latitude: 0, longitude: 0 },
    };
    const c = edit(
      f,
      { id: languageId, expectedRevision: read().revision, change },
      () => read().profile!.places.map((p) => p.latitude),
      [0],
    );
    expect(verify(c.effect)).toMatchObject({ id: languageId });
    c.check(() => f.call('catalog.updateLanguage', c.effect.input));
  },
  'catalog.updateLanguage|observation|desktop:call': (verify) => {
    const f = fixture();
    const read = () => f.call<ProjectLanguage>('catalog.getLanguage', { id: languageId });
    const params = (source: string) => ({
      id: languageId,
      expectedRevision: read().revision,
      change: {
        action: 'observation',
        value: {
          id: '',
          kind: 'population',
          year: 2025,
          source,
          is_preferred: 1,
          values: { speaker_count_l1: 0 },
        },
      },
    });
    f.call('catalog.updateLanguage', { ...params('A'), operationId: 'first-source' });
    const c = edit(
      f,
      params('B'),
      () =>
        read()
          .profile!.observations.filter((r) => r.is_preferred === 1)
          .map((r) => r.source),
      ['B'],
    );
    expect(verify(c.effect)).toMatchObject({ id: languageId });
    c.check(() => f.call('catalog.updateLanguage', c.effect.input));
  },
  'orthographies.create|new|desktop:call': (verify) => {
    const f = fixture(),
      params = { languageId, name: { und: 'Latin' }, scriptTag: 'Latn', sourceType: 'user-custom' };
    const list = () => f.call<ProjectOrthography[]>('orthographies.list', { languageId });
    const c = edit(f, params, () => list().length, list().length + 1);
    const created = verify(c.effect);
    expect(created).toMatchObject({ scriptTag: 'Latn' });
    expect(list()).toContainEqual(created);
    c.check(() => f.call('orthographies.create', c.effect.input));
    expect(list()).toContainEqual({ ...(created as ProjectOrthography), revision: 1 });
  },
  'orthographies.update|script|desktop:call': (verify) => {
    const { f, source, params } = paired();
    const bridge = f.call<ProjectBridge>('bridges.create', params);
    const c = edit(
      f,
      { id: source.id, scriptTag: 'Arab' },
      () =>
        f
          .call<ProjectOrthography[]>('orthographies.list', { languageId })
          .find((o) => o.id === source.id)!.scriptTag,
      'Arab',
    );
    expect(verify(c.effect)).toMatchObject({ scriptTag: 'Arab' });
    c.check(() => f.call('orthographies.update', c.effect.input));
    expect(f.call('bridges.get', { id: bridge.id })).toEqual(bridge);
  },
  'bridges.create|new|desktop:call': (verify) => {
    const { f, params: input } = paired();
    const { sourceRevision: _s, targetRevision: _t, ...params } = input;
    const list = () => f.call<ProjectBridge[]>('bridges.list');
    const c = edit(f, input, () => list().length, 1);
    const created = verify(c.effect);
    expect(created).toMatchObject(params);
    expect(list()).toEqual([created]);
    c.check(() => f.call('bridges.create', c.effect.input));
    expect(list()).toEqual([{ ...(created as ProjectBridge), revision: 1 }]);
  },
  'bridges.update|rules|desktop:call': (verify) => {
    const { f, params } = paired(),
      { id } = f.call<ProjectBridge>('bridges.create', params),
      rules = { mappings: [] };
    const c = edit(
      f,
      { ...params, id, expectedRevision: 0, rules },
      () => f.call<ProjectBridge>('bridges.get', { id }).rules,
      rules,
    );
    expect(verify(c.effect)).toMatchObject({ id, rules });
    c.check(() => f.call('bridges.update', c.effect.input));
  },

  'catalog.getLanguage|tile|desktop:distribution-tile': (verify) => {
    const f = fixture();
    expect(f.call('catalog.getLanguage', { id: 'missing' })).toBeNull();
    expect(verify(readEffect(f, { id: languageId }))).toMatchObject({ id: languageId });
  },
  'catalog.getLanguage|search|desktop:distribution-search': (verify) => {
    const f = fixture();
    expect(f.call('catalog.getLanguage', { id: languageId })).toMatchObject({ id: languageId });
    expect(verify(readEffect(f, { id: 'missing' }))).toBeNull();
  },
  'catalog.getLanguage|reverse|desktop:distribution-reverse': (verify) => {
    const f = fixture();
    expect(f.call('catalog.getLanguage', { id: 'missing' })).toBeNull();
    expect(verify(readEffect(f, { id: languageId }))).toMatchObject({ id: languageId });
  },
  'catalog.getLanguage|existing|desktop:call': (verify) => {
    const f = fixture();
    expect(verify(readEffect(f, { id: languageId }))).toMatchObject({ id: languageId });
    expect(f.call('catalog.getLanguage', { id: 'missing' })).toBeNull();
  },
  'catalog.listLanguages|project|desktop:call': (verify) => {
    const f = fixture();
    expect(verify(readEffect(f))).toContainEqual(expect.objectContaining({ id: languageId }));
    expect(f.call('catalog.getLanguage', { id: languageId })).toMatchObject({ id: languageId });
  },
  'orthographies.list|language|desktop:call': (verify) => {
    const { f, source, target } = paired();
    expect(verify(readEffect(f, { languageId }))).toEqual(expect.arrayContaining([source, target]));
    expect(() => f.call('orthographies.list', { languageId: 'missing' })).toThrow(
      'language is missing',
    );
  },
  'bridges.get|existing|desktop:call': (verify) => {
    const { f, params } = paired(),
      bridge = f.call<ProjectBridge>('bridges.create', params);
    expect(verify(readEffect(f, { id: bridge.id }))).toEqual(bridge);
    expect(f.call('bridges.get', { id: 'missing' })).toBeNull();
  },
  'bridges.list|project|desktop:call': (verify) => {
    const { f, params: input } = paired(),
      bridge = f.call<ProjectBridge>('bridges.create', input);
    const { sourceRevision: _s, targetRevision: _t, ...params } = input;
    expect(verify(readEffect(f))).toEqual([bridge]);
    expect(f.call('bridges.get', { id: bridge.id })).toMatchObject(params);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;

it('replays language and dependent orthography in binding order', () => {
  const f = fixture(),
    id = 'held-language';
  f.call('catalog.ensureProjectDefinition', {
    id,
    name: { und: 'Bound' },
    sourceType: 'user-custom',
  });
  f.db
    .prepare(
      "INSERT INTO project_languages(project_id,role,language_id,sort_order) SELECT id,'working',?,99 FROM project",
    )
    .run(id);
  const initial = f.call<ProjectOrthography>('orthographies.create', {
    languageId: id,
    name: { und: 'Test' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  f.db.prepare('DELETE FROM project_languages WHERE language_id=?').run(id);
  f.call('history.undo', f.request(f.projectScope, 'undo', 'remove-script'));
  f.call('history.undo', f.request(f.projectScope, 'undo', 'remove-language'));
  expect(f.call('catalog.getLanguage', { id })).toBeNull();
  f.call('history.redo', f.request(f.projectScope, 'redo', 'restore-language'));
  f.call('history.redo', f.request(f.projectScope, 'redo', 'restore-script'));
  expect(initial.revision).toBe(0);
  const added = { ...initial, revision: 1 };
  expect(f.call('orthographies.list', { languageId: id })).toEqual([added]);
});
