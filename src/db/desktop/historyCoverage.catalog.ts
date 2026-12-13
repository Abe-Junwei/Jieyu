import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import { readEffect } from './historyCoverage.queries';
import type { ProjectOrthography, ProjectBridge } from './catalog';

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
    rules: { mappings: [{ from: 'a', to: 'b' }] },
  };
  return { f, source, target, params };
}
export const coverageScenarios = {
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
    const { f, params } = paired(),
      bridge = f.call<ProjectBridge>('bridges.create', params);
    expect(verify(readEffect(f))).toEqual([bridge]);
    expect(f.call('bridges.get', { id: bridge.id })).toMatchObject(params);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
