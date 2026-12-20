// Trial begins after decoding an external annotation file. Only explicit source keys bind people.
import { inlineReference } from './project-people-references.probe';
import { randomUUID } from 'node:crypto';
import { createManuscript } from '../../src/db/desktop/manuscripts';
import { insertManuscriptLanguages } from '../../src/db/desktop/projectLanguages';
import { assertProjectBusinessIntegrity } from '../../src/db/desktop/projectIntegrity';
import { createLayer } from '../../src/db/desktop/layers';
import { writeRequiredFieldValues } from '../../src/db/desktop/customFields';
import { projectColumnNames } from '../../src/db/desktop/projectExchangePayload';
import { editDigest } from '../../src/db/desktop/editReceipts';
import { applyProfile } from './project-people-profile.probe';
import type { Db, Step } from './project-people-command.probe';

export type ImportRows = {
  action: 'importRows';
  assetId: string;
  languageId: string;
  people: ({ source: string; existing: string } | { source: string; create: { name: string } })[];
  rows: { start: number; end: number; text: string; speaker: string; recipients: string[] }[];
};
type Row = Record<string, unknown>;
type Part = { table: string; rows: Row[] };

export function importBasis(db: Db, input: ImportRows) {
  const asset = db
    .prepare(
      `SELECT a.id,a.metadata_revision,a.lifecycle_generation,m.id AS media,m.duration,m.sha256
 FROM project_assets a JOIN media m ON m.id=a.media_id WHERE a.id=? AND a.deleted_at IS NULL AND m.deleted_at IS NULL`,
    )
    .get(input.assetId) as { duration: number } | undefined;
  const language = db
    .prepare('SELECT id,catalog_revision FROM languages WHERE id=?')
    .get(input.languageId);
  if (!asset || !language || input.rows.some((row) => row.end > asset.duration * 1000))
    throw Error('invalid import source');
  const profiles = input.people.flatMap((binding) => {
    if (!('existing' in binding)) return [];
    const row = db
      .prepare(
        'SELECT id,profile_revision,evidence_revision,field_revisions_json,updated_at FROM speakers WHERE id=?',
      )
      .get(binding.existing);
    if (!row) throw Error('missing person');
    return [row];
  });
  return editDigest('probe.import', {
    asset,
    language,
    profiles,
    project: db.prepare('SELECT id,roster_revision FROM project').get(),
  });
}

function capture(db: Db, mid: string): Part[] {
  const layer = 'SELECT id FROM layers WHERE manuscript_id=?';
  const units = `SELECT id FROM units WHERE layer_id IN (${layer})`;
  const byUnit = `unit_id IN (${units})`;
  const take = (table: string, condition: string): Part => ({
    table,
    rows: db
      .prepare(
        `SELECT ${projectColumnNames(db, table).join(',')} FROM ${table} WHERE ${condition} ORDER BY ${table === 'units' ? 'sort_order' : table === 'unit_texts' ? 'id' : '1,2'}`,
      )
      .all(mid) as Row[],
  });
  return [
    take('manuscripts', 'id=?'),
    take('manuscript_languages', 'manuscript_id=?'),
    take('layers', 'manuscript_id=?'),
    take('layer_languages', `layer_id IN (${layer})`),
    take('units', `id IN (${units})`),
    take('unit_texts', byUnit),
    take('unit_recipients', byUnit),
  ];
}
function comparable(parts: Part[]) {
  return JSON.stringify(
    parts.map((part) =>
      part.table === 'units'
        ? part.rows.map((row) => ({ ...row, updated_at: null, interlocutor_revision: null }))
        : part.rows,
    ),
  );
}
function remove(db: Db, mid: string, parts: Part[]) {
  const current = capture(db, mid);
  if (comparable(current) !== comparable(parts)) throw Error('import changed');
  const refs =
    db.prepare(`SELECT 1 FROM notes WHERE manuscript_id=@id OR layer_id=@id OR unit_id=@id OR unit_text_id=@id
 UNION ALL SELECT 1 FROM manuscript_people WHERE owner_id=@id
 UNION ALL SELECT 1 FROM manuscript_terms WHERE owner_id=@id
 UNION ALL SELECT 1 FROM unit_text_language_ranges WHERE text_id=@id
 UNION ALL SELECT 1 FROM unit_text_audios WHERE unit_text_id=@id
 UNION ALL SELECT 1 FROM custom_field_values WHERE target_id=@id OR EXISTS(SELECT 1 FROM json_tree(value_json) WHERE atom=@id)
 UNION ALL ${inlineReference}
 UNION ALL SELECT 1 FROM custom_field_definitions d,json_tree(d.default_value_json) j WHERE j.atom=@id
 UNION ALL SELECT 1 FROM units u,json_tree(u.analysis_graph_json) j WHERE j.atom=@id
 UNION ALL SELECT 1 FROM unit_span_maps WHERE old_id=@id OR new_id=@id LIMIT 1`);
  for (const { rows } of parts)
    for (const row of rows) if (row.id && refs.get({ id: row.id })) throw Error('import in use');
  const layer = 'SELECT id FROM layers WHERE manuscript_id=?';
  const units = `SELECT id FROM units WHERE layer_id IN (${layer})`;
  for (const table of ['unit_recipients', 'unit_texts'])
    db.prepare(`DELETE FROM ${table} WHERE unit_id IN (${units})`).run(mid);
  db.prepare(`DELETE FROM units WHERE id IN (${units})`).run(mid);
  db.prepare(`DELETE FROM layer_languages WHERE layer_id IN (${layer})`).run(mid);
  db.prepare('DELETE FROM layers WHERE manuscript_id=?').run(mid);
  db.prepare('DELETE FROM manuscript_languages WHERE manuscript_id=?').run(mid);
  db.prepare('DELETE FROM manuscripts WHERE id=?').run(mid);
  if (db.prepare('SELECT 1 FROM manuscripts WHERE id=?').get(mid))
    throw Error('import removal failed');
  return current;
}
function restore(db: Db, parts: Part[]) {
  for (const { table, rows } of parts)
    for (const row of rows) {
      const keys = Object.keys(row);
      db.prepare(
        `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
      ).run(...Object.values(row));
    }
}

function history(
  db: Db,
  mid: string,
  parts: Part[],
  actions: Step[],
  holds: string[],
  present: boolean,
): Step {
  assertProjectBusinessIntegrity(db);
  const units = parts.find((p) => p.table === 'units')!.rows.map((r) => String(r.id));
  return {
    ids: [mid, ...units],
    units,
    fullLayer: true,
    holds,
    reverse: () => {
      if (present) {
        const attached = db.prepare(
          'SELECT 1 FROM project_members WHERE person_id=? UNION ALL SELECT 1 FROM person_languages WHERE person_id=? LIMIT 1',
        );
        for (const action of actions)
          if (attached.get(action.ids[0], action.ids[0])) throw Error('import in use');
      }
      const removed = present ? remove(db, mid, parts) : null;
      const inverse = actions.map((a) => a.reverse()).reverse();
      if (removed) return history(db, mid, removed, inverse, holds, false);
      restore(db, parts);
      const restored = capture(db, mid);
      // SQLite issues a fresh text revision on INSERT. All other stored data must match.
      const snapshot = (rows: Part[]) =>
        JSON.stringify(rows, (key, value) => (key === 'form_revision' ? undefined : value));
      if (snapshot(restored) !== snapshot(parts)) throw Error('import restore failed');
      return history(db, mid, restored, inverse, holds, true);
    },
  };
}

export function applyImport(db: Db, input: ImportRows) {
  const actions: Step[] = [];
  const ids = new Map<string, string>();
  for (const binding of input.people) {
    if ('existing' in binding) ids.set(binding.source, binding.existing);
    else {
      const step = applyProfile(db, { action: 'create', fields: binding.create });
      if (!step) throw Error('missing creation');
      actions.push(step);
      ids.set(binding.source, step.ids[0]!);
    }
  }
  const manuscript = createManuscript(db, { title: { und: 'Import' }, assetId: input.assetId });
  const layer = createLayer(db, {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Transcript' },
    tierType: 'time-aligned',
    contentType: 'transcription',
    languageId: input.languageId,
  });
  const members = [{ languageId: input.languageId, orthographyId: null }];
  insertManuscriptLanguages(db, manuscript.id, {
    objectLanguages: members,
    workingLanguages: members,
  });
  const now = new Date().toISOString();
  const expected: Row[] = [];
  for (const [index, row] of input.rows.entries()) {
    const unit = randomUUID(),
      textId = randomUUID(),
      speaker = ids.get(row.speaker)!;
    db.prepare(
      'INSERT INTO units(id,layer_id,speaker_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
    ).run(unit, layer.id, speaker, row.start, row.end, index, now, now);
    writeRequiredFieldValues(db, 'unit', unit, undefined);
    db.prepare(
      "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES (?,?,?,'transcription',?,?)",
    ).run(textId, unit, layer.id, row.text, now);
    for (const source of row.recipients)
      db.prepare('INSERT INTO unit_recipients VALUES(?,?)').run(unit, ids.get(source));
    expected.push({
      unit,
      layer: layer.id,
      position: index,
      start: row.start,
      end: row.end,
      speaker,
      textId,
      body: row.text,
      recipients: row.recipients.map((k) => ids.get(k)!).sort(),
    });
  }
  const actual = db
    .prepare(
      `SELECT u.id AS unit,u.layer_id AS layer,u.sort_order AS position,u.start_ms AS start,u.end_ms AS end,
    u.speaker_id AS speaker,t.id AS textId,t.body,
    (SELECT json_group_array(person_id) FROM unit_recipients WHERE unit_id=u.id) AS recipients
    FROM units u LEFT JOIN unit_texts t ON t.unit_id=u.id AND t.role='transcription' AND t.layer_id=u.layer_id
    WHERE u.layer_id=? ORDER BY u.sort_order`,
    )
    .all(layer.id) as Row[];
  for (const row of actual)
    row.recipients = (JSON.parse(String(row.recipients)) as string[]).sort();
  if (editDigest('import.rows', { rows: expected }) !== editDigest('import.rows', { rows: actual }))
    throw Error('import readback failed');
  return history(
    db,
    manuscript.id,
    capture(db, manuscript.id),
    actions.reverse(),
    [...ids.values()],
    true,
  );
}
