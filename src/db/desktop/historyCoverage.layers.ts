import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { layers } from './historyCoverage.layerQueries';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { Layer } from './layers';

type Fixture = ReturnType<typeof fixture>;
function change<T>(f: Fixture, params: object, read: () => T, value: T) {
  const scope = f.a.scope,
    operationId = 'edit-layer',
    input = { ...params, operationId };
  const capture = () => captureCoverage(f.db, read(), f.histories());
  const before = read();
  expect(before).not.toEqual(value);
  return {
    effect: {
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture,
      expected: { value, kind: 'layer', scopes: [scope], operationId },
    },
    replay(retry: () => unknown) {
      const saved = capture();
      retry();
      expect(capture()).toEqual(saved);
      for (const direction of ['undo', 'redo'] as const) {
        f.call('history.' + direction, f.request(scope, direction, direction + '-layer'));
        expect(read()).toEqual(direction === 'undo' ? before : value);
      }
      f.reopen();
      expect(read()).toEqual(value);
    },
  };
}
function roots(f: Fixture) {
  const manuscriptId = f.a.scope.slice(11);
  const params = {
    manuscriptId,
    key: 'other',
    sortOrder: 1,
    name: { und: 'Other' },
    tierType: 'time-aligned',
    contentType: 'transcription',
    languageId: 'synthetic-fixture-language',
  };
  const list = () => f.call<Layer[]>('layers.list', { manuscriptId });
  return {
    params,
    list,
    create: () => f.call<Layer>('layers.create', params).id,
    ids: () => list().map((l) => l.id),
  };
}
it.each(['soft', 'migrate'] as const)(
  'replays layer deletion %s with original unit identity',
  (mode) => {
    const f = fixture(),
      id = f.a.unit.layerId,
      { ids, create } = roots(f),
      targetLayerId = create();
    const params = mode === 'soft' ? { id, mode } : { id, mode, targetLayerId };
    const read = () => ({
      active: ids(),
      deleted: f.call<{ id: string }[]>('layers.listDeleted').map((l) => l.id),
      units: f.db
        .prepare(
          'SELECT u.id,u.layer_id AS layer,t.layer_id AS textLayer,t.body FROM units u JOIN unit_texts t ON t.unit_id=u.id WHERE u.id=?',
        )
        .all(f.a.unit.id),
    });
    const layer = mode === 'soft' ? id : targetLayerId;
    const c = change(f, params, read, {
      active: [targetLayerId],
      deleted: [id],
      units: [{ id: f.a.unit.id, layer, textLayer: layer, body: 'A' }],
    });
    const before = f.state(f.a.scope);
    expect(f.call('layers.delete', c.effect.input)).toEqual({ id });
    expect(f.state(f.a.scope).undo).toHaveLength(before.undo.length + 1);
    expect(read()).toEqual(c.effect.expected.value);
    c.replay(() => f.call('layers.delete', c.effect.input));
  },
);

export const coverageScenarios = {
  'layers.restore|soft|desktop:call': (verify) => {
    const { f, layerId, manuscriptId, id } = layers();
    f.call('layers.delete', { id: layerId, mode: 'soft', operationId: 'remove' });
    const read = () => ({ ids: roots(f).ids(), deleted: f.call('layers.listDeleted') });
    const c = change(f, { id: layerId }, read, { ids: [id, layerId], deleted: [] });
    expect(verify(c.effect)).toMatchObject({ id: layerId });
    c.replay(() => f.call('layers.restore', c.effect.input));
    expect(f.call('layers.listLinks', { manuscriptId })).toMatchObject([
      { layerId, hostLayerId: id },
    ]);
  },

  'layers.metadata.update|participantLabel|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.unit.layerId;
    const get = () =>
      f.call<{ baseline: string; metadata: { participantLabel: string | null } }>(
        'layers.metadata.get',
        {
          id,
        },
      );
    const patch = { participantLabel: 'Ada' };
    const c = change(
      f,
      { id, baseline: get().baseline, patch },
      () => get().metadata.participantLabel,
      'Ada',
    );
    expect(verify(c.effect)).toMatchObject({ metadata: { id, ...patch } });
    c.replay(() => f.call('layers.metadata.update', c.effect.input));
  },
  'layers.create|root|desktop:call': (verify) => {
    const f = fixture(),
      { params, list } = roots(f);
    const c = change(f, params, () => list().map((l) => l.key), ['tx', 'other']);
    const result = verify(c.effect) as Layer;
    expect(result).toMatchObject(params);
    c.replay(() => f.call('layers.create', c.effect.input));
    expect(f.call('layers.listLanguageMembers', { id: result.id })).toMatchObject([
      { languageId: params.languageId },
    ]);
  },
  'layers.setHosts|replace|desktop:call': (verify) => {
    const { f, layerId, manuscriptId } = layers(),
      host = roots(f).create();
    const read = () =>
      f
        .call<{ hostLayerId: string }[]>('layers.listLinks', { manuscriptId })
        .map((l) => l.hostLayerId);
    const c = change(
      f,
      { layerId, hostLayerIds: [host], preferredHostLayerId: host, linkType: 'free' },
      read,
      [host],
    );
    expect(verify(c.effect)).toMatchObject([{ layerId, hostLayerId: host, isPreferred: true }]);
    c.replay(() => f.call('layers.setHosts', c.effect.input));
  },
  'layers.clearHosts|legacy|desktop:call': (verify) => {
    const f = fixture(),
      { params, create } = roots(f),
      layerId = create();
    f.db
      .prepare(
        "INSERT INTO layer_links (id,manuscript_id,layer_id,host_layer_id,link_type,is_preferred,sort_order,created_at) VALUES ('legacy',?,?,?,'direct',1,0,?)",
      )
      .run(params.manuscriptId, layerId, f.a.unit.layerId, new Date().toISOString());
    const c = change(
      f,
      { layerId, sortOrder: 1 },
      () => f.call('layers.listLinks', { manuscriptId: params.manuscriptId }),
      [],
    );
    expect(verify(c.effect)).toEqual({ layerId });
    c.replay(() => f.call('layers.clearHosts', c.effect.input));
  },
  'layers.place|first|desktop:call': (verify) => {
    const f = fixture(),
      { create, ids } = roots(f),
      layerId = create(),
      beforeId = f.a.unit.layerId;
    const c = change(f, { layerId, beforeId }, ids, [layerId, beforeId]);
    expect(verify(c.effect)).toEqual({ layerId });
    c.replay(() => f.call('layers.place', c.effect.input));
  },
  'layers.rename|title|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.unit.layerId,
      name = { und: 'Edited' };
    const c = change(f, { id, name }, () => roots(f).list()[0]!.name, name);
    expect(verify(c.effect)).toMatchObject({ id, name });
    c.replay(() => f.call('layers.rename', c.effect.input));
  },
  'layers.setHeight|taller|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.unit.layerId,
      laneHeight = 80;
    const c = change(f, { id, laneHeight }, () => roots(f).list()[0]!.laneHeight, laneHeight);
    expect(verify(c.effect)).toMatchObject({ id, laneHeight });
    c.replay(() => f.call('layers.setHeight', c.effect.input));
  },
  'layers.setStyle|font|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.unit.layerId;
    const style = {
      orthographyId: null,
      displayFont: 'Arial',
      displayFontSize: 18,
      displayBold: true,
      displayItalic: true,
    };
    const c = change(
      f,
      { id, ...style },
      () => {
        const { orthographyId, displayFont, displayFontSize, displayBold, displayItalic } =
          roots(f).list()[0]!;
        return { orthographyId, displayFont, displayFontSize, displayBold, displayItalic };
      },
      style,
    );
    expect(verify(c.effect)).toMatchObject({ id, ...style });
    c.replay(() => f.call('layers.setStyle', c.effect.input));
  },
  'layers.move|up|desktop:call': (verify) => {
    const f = fixture(),
      { ids, create } = roots(f),
      id = create();
    const c = change(f, { id, direction: 'up' }, ids, [id, f.a.unit.layerId]);
    expect(verify(c.effect)).toMatchObject({ id });
    c.replay(() => f.call('layers.move', c.effect.input));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
