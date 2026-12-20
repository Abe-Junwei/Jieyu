import { expect, vi } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { layers } from './historyCoverage.layerQueries';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { Layer } from './layers';

type Fixture = ReturnType<typeof fixture>;
export function change<T>(f: Fixture, params: object, read: () => T, value: T, kind = 'layer') {
  const scope = kind === 'speaker' || kind === 'projectAsset' ? f.projectScope : f.a.scope,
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
      expected: { value, kind, scopes: [scope], operationId },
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
function deletion(mode: 'soft' | 'migrate') {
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
  return {
    f,
    id,
    c,
    finish() {
      expect(f.state(f.a.scope).undo).toHaveLength(before.undo.length + 1);
      expect(read()).toEqual(c.effect.expected.value);
    },
  };
}
function locked() {
  const f = fixture(),
    layerId = f.a.unit.layerId;
  const locks = ['Ada', 'Bo'].map((name, laneIndex) => ({
    speakerId: f.call<{ id: string }>('speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name,
    }).id,
    laneIndex,
  }));
  const read = () => f.call('layers.listLaneLocks', { manuscriptId: f.a.scope.slice(11) });
  f.call('layers.replaceLaneLocks', { layerId, locks });
  return { f, layerId, locks, read };
}
export const coverageScenarios = {
  'layers.replaceLaneLocks|swap|desktop:call': (verify) => {
    const { f, layerId, locks, read } = locked();
    const swapped = [...locks]
      .reverse()
      .map(({ speakerId }, laneIndex) => ({ speakerId, laneIndex }));
    const expected = swapped.map((row) => ({ layerId, ...row }));
    const c = change(f, { layerId, locks: swapped }, read, expected);
    const before = c.effect.capture().histories;
    expect(() =>
      f.call('layers.replaceLaneLocks', {
        layerId,
        locks: locks.map((row) => ({ ...row, laneIndex: 0 })),
      }),
    ).toThrow('lane index repeats');
    expect(f.histories()).toEqual(before);
    expect(verify(c.effect)).toEqual(expected);
    c.replay(() => f.call('layers.replaceLaneLocks', c.effect.input));
  },
  'layers.clearLaneLocks|partial|desktop:call': (verify) => {
    const { f, layerId, locks, read } = locked();
    const expected = [{ layerId, ...locks[1] }];
    const params = { layerId, speakerIds: [locks[0]!.speakerId] };
    const c = change(f, params, read, expected);
    expect(verify(c.effect)).toEqual(expected);
    const saved = f.histories();
    f.call('layers.clearLaneLocks', params);
    expect(f.histories()).toEqual(saved);
    c.replay(() => f.call('layers.clearLaneLocks', c.effect.input));
  },

  'layers.delete|soft|desktop:call': (verify) => {
    const { f, id, c, finish } = deletion('soft');
    expect(verify(c.effect)).toEqual({ id });
    finish();
    c.replay(() => f.call('layers.delete', c.effect.input));
  },
  'layers.delete|migrate|desktop:call': (verify) => {
    const { f, id, c, finish } = deletion('migrate');
    expect(verify(c.effect)).toEqual({ id });
    finish();
    c.replay(() => f.call('layers.delete', c.effect.input));
  },

  'layers.delete|purge|desktop:call': (verify) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const f = fixture(),
      id = f.a.unit.layerId;
    f.call('layers.delete', { id, mode: 'soft', operationId: 'remove' });
    const input = { id, mode: 'purge', operationId: 'expired-layer' };
    expect(() => f.call('layers.delete', input)).toThrow('retention window');
    vi.setSystemTime(new Date('2026-06-01T00:00:00Z'));
    expect(() => f.call('layers.delete', input)).toThrow('held by manuscript history');
    f.reopen();
    const unitId = f.b.unit.id;
    f.call('units.setSkipProcessing', { unitId, skip: true, operationId: 'other' });
    f.call('history.undo', f.request(f.b.scope, 'undo', 'other-undo'));
    const read = () =>
      f.db
        .prepare(
          'SELECT id FROM layers WHERE id=? UNION ALL SELECT id FROM units WHERE id=? UNION ALL SELECT id FROM unit_texts WHERE unit_id=?',
        )
        .all(id, f.a.unit.id, f.a.unit.id);
    const capture = () => captureCoverage(f.db, read(), f.histories());
    expect(read()).toHaveLength(3);
    expect(
      verify({
        db: f.db,
        sessionId: f.sessionId,
        input,
        capture,
        expected: { value: [], scopes: [], kind: 'preserve', operationId: input.operationId },
      }),
    ).toEqual({ id });
    const saved = capture();
    expect(f.call('layers.delete', input)).toEqual({ id });
    expect(capture()).toEqual(saved);
    f.call('history.redo', f.request(f.b.scope, 'redo', 'other-redo'));
    f.reopen();
    expect(f.call('units.get', { id: unitId })).toMatchObject({ skipProcessing: true });
    expect(read()).toEqual([]);
  },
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
