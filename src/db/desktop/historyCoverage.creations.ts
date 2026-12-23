import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { Manuscript } from './manuscripts';
import { manuscriptScope } from './sessionHistory';

function creation(f: ReturnType<typeof fixture>, params: object) {
  const title = { und: 'New manuscript' };
  const operationId = 'new-manuscript',
    input = { ...params, title, operationId };
  const find = () =>
    f.call<Manuscript[]>('manuscripts.list').find((row) => row.title.und === title.und);
  const capture = () => {
    const created = find();
    const histories = f.histories();
    if (created) {
      const scope = manuscriptScope(created.id);
      histories[scope] = f.state(scope);
    }
    return captureCoverage(f.db, created?.title, histories);
  };
  expect(find()).toBeUndefined();
  return {
    effect: {
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture,
      expected: { kind: 'manuscriptCreate', operationId, value: title, scopes: [] },
    },
    replay(result: Manuscript, retry: () => Manuscript) {
      const scope = manuscriptScope(result.id);
      const saved = capture();
      expect(retry()).toEqual(result);
      expect(capture()).toEqual(saved);
      expect(find()).toMatchObject({ id: result.id, assetId: result.assetId });
      f.call('history.undo', f.request(scope, 'undo', 'undo-create'));
      expect(find()).toBeUndefined();
      expect(f.call('manuscripts.listDeleted')).toMatchObject([{ id: result.id }]);
      f.call('history.redo', f.request(scope, 'redo', 'redo-create'));
      expect(find()).toMatchObject({ id: result.id, assetId: result.assetId });
      f.reopen();
      expect(find()).toMatchObject({ id: result.id, assetId: result.assetId });
    },
  };
}
export const coverageScenarios = {
  'manuscripts.createConfigured|named|desktop:call': (verify) => {
    const f = fixture(),
      roles = [{ languageId: 'synthetic-fixture-language', orthographyId: null }];
    const asset = f.call<{ id: string; display_name: string }[]>('assets.list')[0]!;
    const c = creation(f, {
      mode: 'recording',
      assetId: asset.id,
      naming: { mode: 'manual', sourceName: asset.display_name },
      objectLanguages: roles,
      workingLanguages: roles,
      newLanguages: [],
      fieldValues: {},
    });
    const result = verify(c.effect) as { manuscript: Manuscript };
    expect(result.manuscript.assetId).toBe(asset.id);
    c.replay(
      result.manuscript,
      () => f.call<typeof result>('manuscripts.createConfigured', c.effect.input).manuscript,
    );
  },
  'manuscripts.createConfigured|roles|desktop:call': (verify) => {
    const f = fixture(),
      roles = [{ languageId: 'synthetic-fixture-language', orthographyId: null }];
    const c = creation(f, {
      mode: 'text',
      assetId: null,
      objectLanguages: roles,
      workingLanguages: roles,
      newLanguages: [],
      fieldValues: {},
    });
    const result = verify(c.effect) as { manuscript: Manuscript };
    expect(result).toMatchObject({ mode: 'text', objectLanguages: roles, workingLanguages: roles });
    c.replay(
      result.manuscript,
      () => f.call<typeof result>('manuscripts.createConfigured', c.effect.input).manuscript,
    );
    expect(f.call('manuscripts.metadata.get', { id: result.manuscript.id })).toMatchObject({
      objectLanguages: roles,
      workingLanguages: roles,
    });
  },
  'manuscripts.createText|empty|desktop:call': (verify) => {
    const f = fixture(),
      c = creation(f, {});
    const result = verify(c.effect) as Manuscript;
    expect(result).toMatchObject({ mediaId: null, assetId: null });
    expect(f.call('manuscripts.list')).toContainEqual(
      expect.objectContaining({ id: result.id, textOrigin: true }),
    );
    c.replay(result, () => f.call('manuscripts.createText', c.effect.input));
  },
  'manuscripts.create|media|desktop:call': (verify) => {
    const f = fixture(),
      c = creation(f, { mediaId: f.media.id });
    const result = verify(c.effect) as Manuscript;
    expect(result).toMatchObject({ mediaId: f.media.id, assetId: expect.any(String) });
    c.replay(result, () => f.call('manuscripts.create', c.effect.input));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
