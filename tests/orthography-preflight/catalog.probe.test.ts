import { describe, expect, it } from 'vitest';
import { fixture } from '../../src/db/desktop/historyCoverage.fixture';
import { assertProjectBusinessIntegrity } from '../../src/db/desktop/projectIntegrity';

describe('a2c rules and host controls', () => {
  it('keeps legacy preselection, blocks NULL bypass and competing activations', () => {
    const f = fixture();
    const scheme = (name: string) =>
      f.call<{ id: string }>('orthographies.create', {
        languageId: 'synthetic-fixture-language',
        name: { und: name },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      }).id;
    const sourceOrthographyId = scheme('Source'),
      targetOrthographyId = scheme('Target');
    const params = {
      sourceOrthographyId,
      targetOrthographyId,
      engine: 'table-map',
      rules: { mappings: [{ from: 'a', to: 'b' }] },
      sourceRevision: 0,
      targetRevision: 0,
    };
    for (const engine of ['manual', 'icu-rule']) {
      expect(() => f.call('bridges.create', { ...params, engine, status: 'active' })).toThrow();
      f.db
        .prepare(
          "INSERT INTO orthography_bridges (id,source_orthography_id,target_orthography_id,engine,rules_json,created_at,updated_at) VALUES (?,?,?,?,'{}','now','now')",
        )
        .run(engine, sourceOrthographyId, targetOrthographyId, engine);
    }
    const id = f.a.unit.layerId;
    const bind = (bridgeId: string) =>
      f.call('layers.metadata.update', {
        id,
        baseline: f.call<{ baseline: string }>('layers.metadata.get', { id }).baseline,
        patch: { orthographyId: sourceOrthographyId, bridgeId },
        operationId: 'preselect-' + bridgeId,
      });
    bind('manual');
    expect(() =>
      f.db.prepare("UPDATE orthography_bridges SET status='deprecated' WHERE id='manual'").run(),
    ).toThrow('layer bridge is in use');
    const active = f.call<{ id: string }>('bridges.create', { ...params, status: 'active' });
    bind(active.id);
    const draft = f.call<{ id: string }>('bridges.create', { ...params, status: 'draft' });
    expect(() =>
      f.call('bridges.update', { ...params, id: draft.id, expectedRevision: 0, status: 'active' }),
    ).toThrow(/UNIQUE/);
    expect(() =>
      f.call('bridges.update', { ...params, id: active.id, expectedRevision: 0, status: 'draft' }),
    ).toThrow('layer bridge is in use');
    expect(() =>
      f.db.prepare('UPDATE orthography_bridges SET status=NULL WHERE id=?').run(active.id),
    ).toThrow('layer bridge is in use');
    assertProjectBusinessIntegrity(f.db);
    f.reopen();
    expect(f.db.prepare('SELECT bridge_id FROM layers WHERE id=?').get(id)).toEqual({
      bridge_id: active.id,
    });
    expect(f.call('bridges.list')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: active.id, status: 'active', referenced: true }),
        expect.objectContaining({ id: draft.id, status: 'draft' }),
        expect.objectContaining({ id: 'manual', status: null }),
        expect.objectContaining({ id: 'icu-rule', status: null }),
      ]),
    );
  });

  it('permits creation without a host when there is no attached text', () => {
    const f = fixture();
    const { id } = f.call<{ id: string }>('layers.create', {
      manuscriptId: f.a.scope.slice('manuscript/'.length),
      key: 'unbound',
      name: { und: 'Unbound' },
      tierType: 'symbolic-association',
      contentType: 'transcription',
      hosts: [],
    });
    f.reopen();
    expect(f.db.prepare('SELECT id FROM layers WHERE id=?').get(id)).toEqual({ id });
    expect(f.db.prepare('SELECT host_layer_id FROM layer_links WHERE layer_id=?').all(id)).toEqual(
      [],
    );
  }, 15_000);

  it.each(['missing', 'nested', 'multiple', 'wrong', 'trashed'])(
    'checks existing text after a %s host edit',
    (kind) => {
      const f = fixture();
      const manuscriptId = f.a.scope.slice('manuscript/'.length);
      const spelling = (key: string) =>
        f.call<{ id: string }>('layers.create', {
          manuscriptId,
          key,
          name: { und: key },
          tierType: 'symbolic-association',
          contentType: 'transcription',
          hosts: [{ hostLayerId: f.a.unit.layerId }],
        }).id;
      const b = spelling('spelling');
      f.call('units.updateText', { unitId: f.a.unit.id, textLayerId: b, text: 'alternate' });
      assertProjectBusinessIntegrity(f.db);
      expect(() =>
        f.db
          .prepare('UPDATE layer_links SET host_layer_id=? WHERE layer_id=?')
          .run(f.b.unit.layerId, b),
      ).toThrow('layer link host is not a transcription layer');
      if (kind === 'missing') f.db.prepare('DELETE FROM layer_links WHERE layer_id=?').run(b);
      if (kind === 'nested')
        f.db
          .prepare('UPDATE layer_links SET host_layer_id=? WHERE layer_id=?')
          .run(spelling('nested'), b);
      if (kind === 'trashed')
        f.db
          .prepare('UPDATE layers SET deleted_at=?,retain_until=? WHERE id=?')
          .run('2026-12-21', '2026-12-31', f.a.unit.layerId);
      if (kind === 'multiple' || kind === 'wrong') {
        const extra = f.call<{ id: string }>('layers.create', {
          manuscriptId,
          key: 'second',
          name: { und: 'Second' },
          tierType: 'time-aligned',
          contentType: 'transcription',
        }).id;
        if (kind === 'wrong')
          f.db.prepare('UPDATE layer_links SET host_layer_id=? WHERE layer_id=?').run(extra, b);
        else
          f.db
            .prepare(
              "INSERT INTO layer_links(id,manuscript_id,layer_id,host_layer_id,link_type,is_preferred,sort_order,created_at) VALUES('extra',?,?,?,'free',0,1,?)",
            )
            .run(manuscriptId, b, extra, new Date().toISOString());
      }
      expect(f.db.pragma('foreign_key_check')).toEqual([]);
      assertProjectBusinessIntegrity(f.db);
      f.reopen();
      expect(
        f.db
          .prepare('SELECT body FROM unit_texts WHERE unit_id=? AND layer_id=?')
          .get(f.a.unit.id, b),
      ).toEqual({ body: 'alternate' });
    },
  );
});
