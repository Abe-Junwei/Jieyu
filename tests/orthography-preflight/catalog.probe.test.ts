import { describe, expect, it } from 'vitest';
import { fixture } from '../../src/db/desktop/historyCoverage.fixture';
import { assertProjectBusinessIntegrity } from '../../src/db/desktop/projectIntegrity';

// Record what the candidate accepts today. Replace the permissive observations with
// rejection checks when the reviewed format lands. All mutations use disposable projects.
describe('a2c candidate 51 preflight', () => {
  it('round-trips nullable legacy engines and admits duplicate enabled directions', () => {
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
    const bridge = (engine: string) =>
      f.call<{ id: string }>('bridges.create', {
        sourceOrthographyId,
        targetOrthographyId,
        engine,
        rules: engine === 'table-map' ? { mappings: [{ from: 'a', to: 'b' }] } : {},
      }).id;
    const bridgeId = bridge('manual');
    bridge('icu-rule');
    bridge('table-map');
    bridge('table-map');
    const id = f.a.unit.layerId;
    f.call('layers.metadata.update', {
      id,
      baseline: f.call<{ baseline: string }>('layers.metadata.get', { id }).baseline,
      patch: { orthographyId: sourceOrthographyId, bridgeId },
      operationId: 'preselect',
    });
    expect(() =>
      f.db.prepare("UPDATE orthography_bridges SET status='deprecated' WHERE id=?").run(bridgeId),
    ).toThrow('layer bridge is in use');
    // The same trigger treats NULL as active, even after an explicit activation.
    const changeStatus = f.db.prepare('UPDATE orthography_bridges SET status=? WHERE id=?');
    changeStatus.run('active', bridgeId);
    changeStatus.run(null, bridgeId);
    f.db.prepare("UPDATE orthography_bridges SET status='active' WHERE engine='table-map'").run();
    assertProjectBusinessIntegrity(f.db);
    f.reopen();
    expect(f.db.prepare('SELECT bridge_id FROM layers WHERE id=?').get(id)).toEqual({
      bridge_id: bridgeId,
    });
    expect(
      f.db
        .prepare(
          'SELECT engine,status,count(*) AS n FROM orthography_bridges GROUP BY engine,status ORDER BY engine',
        )
        .all(),
    ).toEqual([
      { engine: 'icu-rule', status: null, n: 1 },
      { engine: 'manual', status: null, n: 1 },
      { engine: 'table-map', status: 'active', n: 2 },
    ]);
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
  });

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
