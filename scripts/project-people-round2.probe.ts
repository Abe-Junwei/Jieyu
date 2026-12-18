// Second-round experiments, not application commands.
import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { withEditReceipt } from '../src/db/desktop/editReceipts';
import { codeKey, person, time, verifyCodes } from './project-people.probe';

type Db = InstanceType<typeof Database>;
export function checkCandidate(db: Db) {
  verifyCodes(db);
  const invalid = db
    .prepare(
      `SELECT 1 FROM speaker_consent_evidence e
 JOIN project_assets a ON a.id=e.asset_id
 LEFT JOIN media m ON m.id=a.media_id LEFT JOIN attachment_files f ON f.id=a.file_id
 LEFT JOIN project_source_files s ON s.id=a.source_file_id
 WHERE a.deleted_at IS NOT NULL OR coalesce(m.sha256,f.sha256,s.sha256) IS NOT e.original_sha256
 OR (e.end_ms IS NOT NULL AND (m.duration IS NULL OR e.end_ms>m.duration*1000))
 UNION ALL SELECT 1 FROM units u JOIN unit_recipients r ON r.unit_id=u.id
 WHERE u.parent_unit_id IS NOT NULL OR u.audience IS NOT NULL OR r.person_id=u.speaker_id
 UNION ALL SELECT 1 FROM manuscripts x JOIN manuscript_source_alignments a ON a.manuscript_id=x.id WHERE x.direct_text=1
 UNION ALL SELECT 1 FROM units u JOIN units p ON u.parent_unit_id=p.id WHERE u.speaker_id IS NOT p.speaker_id OR u.audience IS NOT NULL
 LIMIT 1`,
    )
    .get();
  if (invalid) throw Error('invalid candidate relationships');
}

export function create(db: Db, operationId: string, id: string, manual?: string) {
  if (!operationId) throw Error('missing operation');
  return withEditReceipt(
    db,
    {
      operationId,
      kind: 'probe.create',
      payload: { id, manual: manual ?? null },
      manuscriptId: () => null,
    },
    () => {
      let code = manual;
      if (code === undefined) {
        const row = db.prepare('SELECT person_high_water AS n FROM project').get() as { n: number };
        let next = row.n;
        do {
          next++;
          if (!Number.isSafeInteger(next)) throw Error('serial exhausted');
          code = 'P' + String(next).padStart(3, '0');
        } while (db.prepare('SELECT 1 FROM speakers WHERE code_key=?').get(codeKey(code)));
      }
      // Manually issued canonical serials must also stay out of future automatic allocation.
      const serial = /^P([0-9]+)$/.exec(codeKey(code));
      if (serial && Number.isSafeInteger(Number(serial[1])))
        db.prepare('UPDATE project SET person_high_water=max(person_high_water,?)').run(
          Number(serial[1]),
        );
      person(db, id, code);
      return { id };
    },
  );
}

// The undo frame is private to the simulated session. Reinsert exactly, without reallocation.
export function removeProfile(db: Db, id: string) {
  return db.transaction(() => {
    const read = (table: string, column: string) =>
      db.prepare(`SELECT * FROM ${table} WHERE ${column}=?`).all(id) as Record<string, unknown>[];
    const rows = {
      speakers: read('speakers', 'id'),
      project_members: read('project_members', 'person_id'),
      project_roles: read('project_roles', 'person_id'),
      person_languages: read('person_languages', 'person_id'),
    };
    if (!rows.speakers.length) throw Error('missing person');
    db.prepare('DELETE FROM speakers WHERE id=?').run(id);
    return (canRead: boolean) =>
      db.transaction(() => {
        if (!canRead) throw Error('forbidden');
        for (const [table, items] of Object.entries(rows))
          for (const row of items) {
            const columns = Object.keys(row);
            db.prepare(
              `INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`,
            ).run(...Object.values(row));
          }
        checkCandidate(db);
      })();
  })();
}

export function basis(db: Db, id: string) {
  const rows = db
    .prepare(
      `WITH RECURSIVE tree(id,depth) AS (SELECT id,0 FROM units WHERE id=? AND parent_unit_id IS NULL
 UNION ALL SELECT u.id,t.depth+1 FROM units u JOIN tree t ON t.id=u.parent_unit_id)
 SELECT u.id,u.layer_id,u.parent_unit_id,u.speaker_id,u.audience,u.interlocutor_revision FROM units u JOIN tree t ON u.id=t.id ORDER BY t.depth,u.id`,
    )
    .all(id) as {
    id: string;
    speaker_id: string | null;
    audience: string | null;
    layer_id: string;
  }[];
  if (!rows.length) throw Error('root required');
  const people = (
    db
      .prepare('SELECT person_id FROM unit_recipients WHERE unit_id=? ORDER BY person_id')
      .all(id) as { person_id: string }[]
  ).map((r) => r.person_id);
  const roster = db.prepare('SELECT roster_revision FROM project').get();
  return { id, rows, people, roster };
}

export function assign(
  db: Db,
  operationId: string,
  expected: ReturnType<typeof basis>[],
  speaker: string,
  allowed = true,
  confirmSwap = false,
) {
  if (!allowed) throw Error('forbidden');
  if (
    !operationId ||
    !expected.length ||
    new Set(expected.map((e) => e.id)).size !== expected.length
  )
    throw Error('invalid request');
  return withEditReceipt(
    db,
    {
      operationId,
      kind: 'probe.assign',
      payload: { expected, speaker, confirmSwap },
      manuscriptId: () => null,
    },
    () => {
      const changed: string[] = [];
      const hosts = new Set(
        expected.map((root) => root.rows.find((r) => r.id === root.id)?.layer_id),
      );
      if (hosts.size !== 1) throw Error('different layers');
      for (const previous of expected) {
        const current = basis(db, previous.id);
        if (JSON.stringify(current) !== JSON.stringify(previous)) throw Error('stale');
        if (current.people.includes(speaker)) {
          if (expected.length !== 1 || !confirmSwap) throw Error('conflict');
          db.prepare('DELETE FROM unit_recipients WHERE unit_id=? AND person_id=?').run(
            current.id,
            speaker,
          );
        }
        if (current.rows.every((row) => row.speaker_id === speaker)) continue;
        for (const row of current.rows)
          db.prepare(
            'UPDATE units SET speaker_id=?,interlocutor_revision=interlocutor_revision+1 WHERE id=?',
          ).run(speaker, row.id);
        changed.push(current.id);
      }
      checkCandidate(db);
      return { changed };
    },
  );
}

// A later edit invalidates the whole frame, including inherited children.
export function replaySwap(
  db: Db,
  expected: ReturnType<typeof basis>,
  target: ReturnType<typeof basis>,
) {
  return db.transaction(() => {
    const current = basis(db, expected.id);
    if (JSON.stringify(current) !== JSON.stringify(expected) || target.id !== current.id)
      throw Error('stale');
    db.prepare('DELETE FROM unit_recipients WHERE unit_id=?').run(current.id);
    for (const row of target.rows)
      db.prepare(
        'UPDATE units SET speaker_id=?,audience=?,interlocutor_revision=interlocutor_revision+1 WHERE id=?',
      ).run(row.speaker_id, row.audience, row.id);
    for (const id of target.people)
      db.prepare('INSERT INTO unit_recipients VALUES (?,?)').run(current.id, id);
    checkCandidate(db);
    return basis(db, current.id);
  })();
}

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
// Only the synthetic, reference-free text fixture is supported here.
export function projectPeople(t: Tables, projectCatalog: (t: Tables) => unknown) {
  if (
    t.custom_field_values!.length ||
    t.custom_field_definitions!.length ||
    t.units!.some((r) => r.analysis_graph_json !== null)
  )
    throw Error('unreviewed custom content');
  const profiles = t.speakers!;
  const selected = new Set(t.manuscripts!.map((r) => r.id));
  const assets = new Set(t.project_assets!.map((r) => r.id));
  if (
    t.asset_sensitivity!.some((r) => assets.has(r.asset_id)) ||
    t.speaker_consent_evidence!.some((r) => assets.has(r.asset_id))
  )
    throw Error('restricted original');
  for (const table of [
    'project_members',
    'project_roles',
    'person_languages',
    'speaker_consent_evidence',
    'asset_sensitivity',
    'edit_receipts',
  ])
    t[table] = [];
  for (const host of ['manuscript', 'asset']) {
    const ids = host === 'asset' ? assets : selected;
    for (const suffix of ['people', 'roles', 'terms']) {
      const name = host + '_' + suffix;
      t[name] = t[name]!.filter((row) => ids.has(row.owner_id));
    }
  }
  const terms = new Set([...t.asset_roles!, ...t.manuscript_roles!].map((r) => r.role));
  for (const r of [...t.asset_terms!, ...t.manuscript_terms!]) terms.add(r.term_id);
  t.participant_terms = t.participant_terms!.filter((r) => terms.has(r.id));
  for (const r of t.manuscripts!) {
    r.direct_text = 0;
    r.cloud_processing = 'unknown';
  }
  for (const r of t.project_assets!) {
    r.sharing_allowed = 0;
    r.cloud_processing = 'unknown';
  }
  const result = projectCatalog(t);
  const people = new Map<unknown, string>();
  const reference = (row: Row, column: string) => {
    const old = row[column];
    if (old === null) return;
    if (!people.has(old)) people.set(old, randomUUID());
    row[column] = people.get(old);
  };
  for (const r of [...t.units!, ...t.layer_lane_locks!]) reference(r, 'speaker_id');
  for (const r of [
    ...t.asset_people!,
    ...t.asset_roles!,
    ...t.manuscript_people!,
    ...t.manuscript_roles!,
    ...t.unit_recipients!,
  ])
    reference(r, 'person_id');
  t.speakers = Array.from(people, ([old, id], i) => {
    const row = profiles.find((r) => r.id === old);
    if (!row) throw Error('missing person');
    const code = 'P' + String(i + 1).padStart(3, '0');
    const empty = Object.fromEntries(Object.keys(row).map((k) => [k, null]));
    return {
      ...empty,
      id,
      code,
      code_key: codeKey(code),
      profile_revision: 0,
      evidence_revision: 0,
      created_at: time,
      updated_at: time,
      field_revisions_json: '{}',
    };
  });
  t.project![0]!.person_high_water = people.size;
  t.project![0]!.roster_revision = 0;
  return result;
}
