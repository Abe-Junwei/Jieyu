import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { change } from './historyCoverage.layers';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { ConversionPreview, ConversionResult } from '../../types/orthographyConversion';

export function conversionFixture() {
  const f = fixture(),
    inputLayerId = f.a.unit.layerId,
    manuscriptId = f.a.scope.slice(11),
    languageId = 'synthetic-fixture-language';
  const scheme = (name: string) =>
    f.call<{ id: string }>('orthographies.create', {
      languageId,
      name: { und: name },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    }).id;
  const sourceId = scheme('Alpha'),
    targetId = scheme('Beta');
  const bridge = (
    from: string,
    to: string,
    sourceOrthographyId: string,
    targetOrthographyId: string,
  ) =>
    f.call<{ id: string }>('bridges.create', {
      sourceOrthographyId,
      targetOrthographyId,
      sourceRevision: 0,
      targetRevision: 0,
      status: 'active',
      engine: 'table-map',
      rules: { mappings: [{ from, to }] },
      operationId: 'bridge-' + from,
    }).id;
  const bridgeId = bridge('A', 'Aʃ', sourceId, targetId);
  f.db
    .prepare('UPDATE layer_languages SET orthography_id=? WHERE layer_id=?')
    .run(sourceId, inputLayerId);
  f.db.prepare('UPDATE layers SET bridge_id=? WHERE id=?').run(bridgeId, inputLayerId);
  const input = {
    manuscriptId,
    inputLayerId,
    name: 'Converted',
    targets: [{ languageId, targetId }],
    fieldValues: {},
  };
  const preview = (draft = input) =>
    f.call<ConversionPreview>('layers.previewConversion', { ...draft, page: 0 });
  const commit = (operationId: string, draft = input) => ({
    ...draft,
    operationId,
    baseline: preview(draft).baseline,
  });
  return { f, input, preview, commit, bridge, scheme, sourceId, targetId, bridgeId };
}
export const coverageScenarios = {
  'layers.conversionOptions|source|desktop:call': (verify) => {
    const { f, input, targetId } = conversionFixture();
    expect(verify(readEffect(f, { inputLayerId: input.inputLayerId }))).toMatchObject({
      directions: [{ targetId, preferred: true }],
    });
    expect(f.call('layers.listLanguageMembers', { id: input.inputLayerId })).toHaveLength(1);
    expect(f.call('layers.conversionOptions', { inputLayerId: input.inputLayerId })).toMatchObject({
      members: [{ sourceName: { und: 'Alpha' } }],
    });
  },
  'layers.previewConversion|page|desktop:call': (verify) => {
    const { f, input } = conversionFixture();
    expect(verify(readEffect(f, { ...input, page: 0 }))).toMatchObject({
      hits: 1,
      blocked: null,
      rows: [{ after: 'Aʃ' }],
    });
    expect(f.call('units.list', { layerId: input.inputLayerId })).toMatchObject([{ text: 'A' }]);
  },
  'layers.convert|shared|desktop:call': (verify) => {
    const { f, commit, input } = conversionFixture();
    const c = change(
      f,
      commit('edit-layer'),
      () => f.call<{ key: string }[]>('layers.list', { manuscriptId: input.manuscriptId }).length,
      2,
    );
    const result = verify(c.effect) as ConversionResult;
    expect(result.undone).toBe(false);
    c.replay(() => f.call('layers.convert', c.effect.input));
    expect(f.call('units.list', { layerId: result.layerId })).toMatchObject([
      { id: f.a.unit.id, text: 'Aʃ' },
    ]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
