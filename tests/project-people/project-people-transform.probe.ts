// Isolated structural operations on timed, text-free roots. Never drop annotations to fit the trial.
import { projectColumnNames } from '../../src/db/desktop/projectExchangePayload';
import { randomUUID } from 'node:crypto';
import type { Db, Step, Transform } from './project-people-command.probe';
import { selectedRoots } from './project-people-interlocutors.probe';

type Segment = {
  id: string;
  layer_id: string;
  sort_order: number;
  start_ms: number;
  end_ms: number;
  speaker_id: string | null;
  audience: string | null;
  interlocutor_revision: number;
  created_at: string;
  updated_at: string;
};
type Snapshot = { row: Segment; people: string[] };
function snapshot(db: Db, id: string): Snapshot {
  const row = db
    .prepare(
      `SELECT ${projectColumnNames(db, 'units').join(',')} FROM units WHERE id=@id AND parent_unit_id IS NULL
 AND start_ms IS NOT NULL AND analysis_graph_json IS NULL AND analysis_generation=0
 AND skip_processing=0 AND confidence IS NULL AND source_range_review_required=0
 AND NOT EXISTS (SELECT 1 FROM units WHERE parent_unit_id=@id)
 AND NOT EXISTS (SELECT 1 FROM unit_texts WHERE unit_id=@id)
 AND NOT EXISTS (SELECT 1 FROM notes WHERE unit_id=@id)
 AND NOT EXISTS (SELECT 1 FROM unit_span_maps WHERE old_id=@id OR new_id=@id)
 AND NOT EXISTS (SELECT 1 FROM custom_field_definitions d,json_tree(d.default_value_json) j WHERE j.atom=@id)
 AND NOT EXISTS (SELECT 1 FROM languages l,json_tree(l.custom_fields_json) j WHERE j.atom=@id)
 AND NOT EXISTS (SELECT 1 FROM units u,json_tree(u.analysis_graph_json) j WHERE j.atom=@id)
 AND NOT EXISTS (SELECT 1 FROM custom_field_values WHERE target_id=@id OR EXISTS(SELECT 1 FROM json_tree(value_json) WHERE atom=@id))`,
    )
    .get({ id }) as Segment | undefined;
  if (!row) throw Error('unsupported segment content');
  const people = (
    db
      .prepare('SELECT person_id FROM unit_recipients WHERE unit_id=? ORDER BY person_id')
      .all(id) as { person_id: string }[]
  ).map((r) => r.person_id);
  return { row, people };
}
function shift(db: Db, layer: string, from: number, delta: number) {
  if (!delta) return;
  const later = db
    .prepare(
      `SELECT id FROM units WHERE layer_id=? AND sort_order>=? ORDER BY sort_order ${delta > 0 ? 'DESC' : 'ASC'}`,
    )
    .all(layer, from) as { id: string }[];
  for (const { id } of later)
    db.prepare('UPDATE units SET sort_order=sort_order+? WHERE id=?').run(delta, id);
}
function exchange(db: Db, source: Snapshot[], desired: Snapshot[]): Step {
  const current = source.map((s) => snapshot(db, s.row.id));
  const { layer_id, sort_order } = (current[0] ?? desired[0])!.row;
  const all = [...current, ...desired];
  const updated_at = new Date(
    Math.max(Date.now(), ...all.map((s) => Date.parse(s.row.updated_at) + 1)),
  ).toISOString();
  const revision = Math.max(...all.map((s) => s.row.interlocutor_revision)) + 1;
  for (const { row } of current) {
    db.prepare('DELETE FROM unit_recipients WHERE unit_id=?').run(row.id);
    db.prepare('DELETE FROM units WHERE id=?').run(row.id);
  }
  shift(db, layer_id, sort_order + current.length, desired.length - current.length);
  const after = desired.map(({ row, people }) => {
    const values = { ...row, interlocutor_revision: revision, updated_at };
    const columns = Object.keys(values);
    db.prepare(
      `INSERT INTO units(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`,
    ).run(...Object.values(values));
    for (const id of people) db.prepare('INSERT INTO unit_recipients VALUES (?,?)').run(row.id, id);
    const saved = snapshot(db, row.id);
    if (
      JSON.stringify(saved.row) !== JSON.stringify(values) ||
      JSON.stringify(saved.people) !== JSON.stringify(people)
    )
      throw Error('transform readback failed');
    return saved;
  });
  const ids = [...new Set(all.map((s) => s.row.id))];
  return {
    ids,
    units: ids,
    fullLayer: true,
    holds: all.flatMap((s) => (s.row.speaker_id ? [...s.people, s.row.speaker_id] : s.people)),
    reverse: () => exchange(db, after, current),
  };
}
export function transform(db: Db, command: Transform, visible: ReadonlySet<string> | null) {
  // Reordering can affect later rows outside a filter. Require the whole layer in this trial.
  if (visible) throw Error('filtered transform');
  selectedRoots(db, command, visible);
  const source = command.roots.map((id) => snapshot(db, id));
  const left = source[0]!;
  const op = command.operation;
  if (op.kind === 'remove') return exchange(db, source, []);
  if (op.kind === 'split') {
    if (op.at <= left.row.start_ms || op.at >= left.row.end_ms) throw Error('invalid split point');
    const right = {
      ...left.row,
      start_ms: op.at,
      id: randomUUID(),
      sort_order: left.row.sort_order + 1,
      created_at: new Date().toISOString(),
    };
    return exchange(db, source, [
      {
        row: { ...left.row, end_ms: op.at, audience: op.to === 'right' ? null : left.row.audience },
        people: op.to === 'right' ? [] : left.people,
      },
      {
        row: { ...right, audience: op.to === 'left' ? null : right.audience },
        people: op.to === 'left' ? [] : left.people,
      },
    ]);
  }
  const right = source[1]!;
  if (
    left.row.sort_order + 1 !== right.row.sort_order ||
    left.row.end_ms !== right.row.start_ms ||
    left.row.speaker_id !== right.row.speaker_id
  )
    throw Error('incompatible segments');
  if (
    op.use === 'same' &&
    (left.row.audience !== right.row.audience ||
      JSON.stringify(left.people) !== JSON.stringify(right.people))
  )
    throw Error('recipient choice required');
  const selected = op.use === 'right' ? right : left;
  return exchange(db, source, [
    {
      row: { ...left.row, end_ms: right.row.end_ms, audience: selected.row.audience },
      people: selected.people,
    },
  ]);
}
