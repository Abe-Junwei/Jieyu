// Minimal candidate behavior for the isolated fixtures only.
import { validate } from './probe-1d6a2a-contract.mjs';
export function restrict(t, s) {
  t.fieldwork_metadata = t.fieldwork_metadata.filter(
    (r) => s.assetIds.has(r.asset_id) || s.wanted.has(r.manuscript_id),
  );
  t.fieldwork_asset_languages = t.fieldwork_asset_languages.filter((r) =>
    s.assetIds.has(r.asset_id),
  );
  const people = new Set([...t.units, ...t.layer_lane_locks].map((r) => r.speaker_id));
  t.speakers = t.speakers.filter((r) => people.has(r.id));
  const members = [...t.manuscript_languages, ...t.layer_languages, ...t.fieldwork_asset_languages];
  const ids = new Set(members.map((r) => r.language_id));
  for (const p of t.speakers) for (const id of JSON.parse(p.language_ids_json || '[]')) ids.add(id);
  const byId = new Map(t.languages.map((r) => [r.id, r]));
  for (const id of ids) {
    const parent = byId.get(id).parent_id;
    if (parent) ids.add(parent);
  }
  t.languages = t.languages.filter((r) => ids.has(r.id));
  for (const name of [
    'project_languages',
    'language_aliases',
    'language_display_names',
    'language_catalog_history',
  ])
    t[name] = t[name].filter((r) => ids.has(r.language_id));
  const bridges = new Set(t.layers.map((l) => l.bridge_id));
  t.orthography_bridges = t.orthography_bridges.filter((r) => bridges.has(r.id));
  const schemes = new Set([...members, ...t.project_languages].map((r) => r.orthography_id));
  for (const r of t.orthography_bridges) {
    schemes.add(r.source_orthography_id);
    schemes.add(r.target_orthography_id);
  }
  t.orthographies = t.orthographies.filter((r) => schemes.has(r.id));
  t.custom_field_values = t.custom_field_values.filter((r) => {
    if (r.target_type === 'speaker') return people.has(r.target_id);
    if (r.target_type === 'orthography') return schemes.has(r.target_id);
    if (r.target_type === 'orthography-bridge') return bridges.has(r.target_id);
    return true;
  });
  return t;
}
export function replayNode(db, { undo: edit }, redo) {
  const result = db
    .prepare(
      'UPDATE languages SET parent_id=?,catalog_revision=catalog_revision+1 WHERE id=? AND catalog_revision=? AND parent_id IS ?',
    )
    .run(redo ? edit.after : edit.before, edit.id, edit.revision, redo ? edit.before : edit.after);
  if (!result.changes) throw Error('node is stale');
  validate(db);
  edit.revision++;
  return [];
}
