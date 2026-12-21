// Preflight only. Replace the negative control and temporary deletion hook with
// conversion.commit acceptance when real generation is implemented.
import { expect, it, vi } from 'vitest';
import { fixture } from '../../src/db/desktop/historyCoverage.fixture';
import * as layers from '../../src/db/desktop/layers';
import * as history from '../../src/db/desktop/layerHistory';
import { assertProjectBusinessIntegrity } from '../../src/db/desktop/projectIntegrity';

function scenario() {
  const f = fixture();
  const host = f.a.unit.layerId;
  const scope = f.a.scope;
  const manuscriptId = scope.slice('manuscript/'.length);
  const next = f.call<{ id: string }>('units.create', {
    layerId: host,
    startMs: 1000,
    endMs: 1900,
    text: 'B',
  });
  const source = () => ({
    units: f.db.prepare('SELECT * FROM units ORDER BY id').all(),
    text: f.db.prepare('SELECT * FROM unit_texts WHERE layer_id=? ORDER BY id').all(host),
    recipients: f.db.prepare('SELECT * FROM unit_recipients ORDER BY unit_id').all(),
  });
  const original = source();
  const state = () => ({
    source: source(),
    history: f.histories(),
    receipts: f.db.prepare('SELECT * FROM edit_receipts ORDER BY operation_id').all(),
    layers: f.db.prepare('SELECT * FROM layers ORDER BY id').all(),
    links: f.db.prepare('SELECT * FROM layer_links ORDER BY id').all(),
    members: f.db.prepare('SELECT * FROM layer_languages ORDER BY layer_id,language_id').all(),
    bodies: f.db.prepare('SELECT * FROM unit_texts ORDER BY id').all(),
    ranges: f.db.prepare('SELECT * FROM unit_text_language_ranges ORDER BY id').all(),
  });
  // Real layers.create, receipt, history capture and transaction. Inject two
  // precomputed spellings in that transaction without adding a product writer.
  const create = layers.createLayer;
  vi.spyOn(layers, 'createLayer').mockImplementationOnce((db, input) => {
    const target = create(db, input);
    for (const [unitId, body] of [
      [f.a.unit.id, 'ʃa'],
      [next.id, 'ŋa'],
    ] as const) {
      db.prepare(
        "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES (?,?,?,'transcription',?,?)",
      ).run('probe-' + unitId, unitId, target.id, body, target.createdAt);
      db.prepare(
        "INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id) VALUES (?,?,?,0,1,'confirmed',?)",
      ).run('range-' + unitId, 'probe-' + unitId, target.id, target.languageId);
    }
    return target;
  });
  const generate = () =>
    f.call<layers.Layer>('layers.create', {
      manuscriptId,
      key: 'probe-ipa',
      name: { und: 'IPA' },
      tierType: 'symbolic-association',
      contentType: 'transcription',
      hosts: [{ hostLayerId: host }],
      operationId: 'probe-create',
    });
  const step = (dir: 'undo' | 'redo', op: string) =>
    f.call('history.' + dir, f.request(scope, dir, op));
  const verify = (id: string) => {
    expect(source()).toEqual(original);
    expect(f.call('units.list', { layerId: id })).toMatchObject([
      { id: f.a.unit.id, text: 'ʃa' },
      { id: next.id, text: 'ŋa' },
    ]);
    expect(f.db.pragma('foreign_key_check')).toEqual([]);
    assertProjectBusinessIntegrity(f.db);
  };
  return { f, generate, step, verify, state };
}

it('reproduces the existing shared-text rollback failure without publishing a history move', () => {
  const { f, generate, step, verify, state } = scenario();
  const { id } = generate();
  verify(id);
  const before = state();
  const replay = vi.spyOn(history, 'replayLayerChange');
  expect(() => step('undo', 'stock-undo')).toThrow();
  expect(replay).toHaveBeenCalledTimes(1);
  const frame = replay.mock.calls[0]![1];
  expect(frame.changes.filter((x) => x.table === 'unit_texts')).toHaveLength(2);
  expect(frame.changes.filter((x) => x.table === 'units')).toHaveLength(0);
  expect(replay.mock.results[0]?.value).toMatchObject({
    cause: { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' },
  });
  expect(state()).toEqual(before);
  f.reopen();
  verify(id);
});

it('isolates the missing delete, retries the same frame and restores stored rows after a failed redo', () => {
  const { f, generate, step, verify, state } = scenario();
  const rows = () => {
    const { layers, links, members, bodies, ranges, source } = state();
    return { layers, links, members, bodies, ranges, source };
  };
  const baseline = rows();
  const { id } = generate();
  verify(id);
  const generated = rows();
  expect(generated.ranges.length).toBe(baseline.ranges.length + 2);
  const before = state();
  expect(() => step('undo', 'retry-undo')).toThrow();
  expect(state()).toEqual(before);
  // Temporary diagnostic only. Limit deletion to the two known fixture rows.
  f.db.exec('CREATE TEMP TABLE probe_generated(id TEXT PRIMARY KEY,layer_id TEXT)');
  f.db
    .prepare(
      "INSERT INTO probe_generated SELECT id,layer_id FROM unit_texts WHERE layer_id=? AND id LIKE 'probe-%'",
    )
    .run(id);
  f.db.exec(`CREATE TEMP TRIGGER probe_order BEFORE DELETE ON main.layers BEGIN
 DELETE FROM unit_texts WHERE layer_id=OLD.id AND id IN (SELECT id FROM probe_generated WHERE layer_id=OLD.id);
 END;`);
  step('undo', 'retry-undo');
  expect(rows()).toEqual(baseline);
  assertProjectBusinessIntegrity(f.db);
  const undone = state();
  f.db.exec(`CREATE TEMP TRIGGER probe_fault BEFORE INSERT ON main.unit_text_language_ranges
 WHEN NEW.text_id IN (SELECT id FROM probe_generated)
 AND EXISTS (SELECT 1 FROM unit_text_language_ranges WHERE layer_id=NEW.layer_id)
 BEGIN SELECT RAISE(ABORT,'probe late failure'); END;`);
  const replay = vi.spyOn(history, 'replayLayerChange');
  expect(() => step('redo', 'retry-redo')).toThrow();
  expect(replay.mock.results[0]?.value).toMatchObject({ cause: { message: 'probe late failure' } });
  expect(state()).toEqual(undone);
  f.db.exec('DROP TRIGGER temp.probe_fault');
  step('redo', 'retry-redo');
  verify(id);
  // Reinserted rows receive fresh monotonic revisions. All other values must match.
  const redone = rows();
  expect(redone).toEqual({
    ...generated,
    bodies: generated.bodies.map((row, i) => {
      const body = row as { layer_id: string; form_revision: number };
      if (body.layer_id !== id) return body;
      const actual = redone.bodies[i] as typeof body;
      expect(actual.form_revision).toBeGreaterThan(body.form_revision);
      return { ...body, form_revision: actual.form_revision };
    }),
  });
  const restored = state();
  expect(generate().id).toBe(id);
  expect(state()).toEqual(restored);
  f.reopen();
  verify(id);
  expect(rows()).toEqual(redone);
  expect(state().receipts).toEqual(restored.receipts);
  expect(
    f.db.prepare("SELECT name FROM sqlite_temp_master WHERE name LIKE 'probe_%'").all(),
  ).toEqual([]);
});
