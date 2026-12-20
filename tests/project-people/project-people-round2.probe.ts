// Shared isolated experiments, not application commands.
import type Database from 'better-sqlite3';
import { withEditReceipt } from '../../src/db/desktop/editReceipts';
import { person } from './project-people.probe';
import { checkSerials, reserveCode } from './project-people-serials.probe';
import {
  counters,
  validCounter,
  invalidRevisions,
  validYears,
} from './project-people-round2.schema';

type Db = InstanceType<typeof Database>;
export function checkCandidate(db: Db) {
  checkSerials(db);
  for (const [table, columns] of Object.entries(counters))
    if (
      db
        .prepare(
          `SELECT 1 FROM ${table} WHERE NOT (${columns.map(validCounter).join(' AND ')}) LIMIT 1`,
        )
        .get()
    )
      throw Error('invalid candidate counter');
  if (
    db
      .prepare(
        `SELECT 1 FROM speakers WHERE NOT ${validYears('school_years')} OR NOT ${validYears('residence_years')} LIMIT 1`,
      )
      .get()
  )
    throw Error('invalid profile years');
  if (db.prepare(`SELECT 1 FROM speakers s WHERE ${invalidRevisions('s')} LIMIT 1`).get())
    throw Error('invalid profile revisions');
  const invalid = db
    .prepare(
      `SELECT 1 FROM speaker_consent_evidence e
 JOIN project_assets a ON a.id=e.asset_id
 LEFT JOIN media m ON m.id=a.media_id LEFT JOIN attachment_files f ON f.id=a.file_id
 LEFT JOIN project_source_files s ON s.id=a.source_file_id
 WHERE a.deleted_at IS NOT NULL OR m.deleted_at IS NOT NULL OR f.state<>'ready' OR s.state<>'ready'
 OR EXISTS(SELECT 1 FROM media_cleanups c WHERE c.media_id=m.id AND c.state IN ('intent','unknown'))
 OR coalesce(m.sha256,f.sha256,s.sha256) IS NOT e.original_sha256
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
  if (!operationId.trim()) throw Error('missing operation');
  return withEditReceipt(
    db,
    {
      operationId,
      kind: 'probe.create',
      payload: { id, manual: manual ?? null },
      manuscriptId: () => null,
    },
    () => {
      const code = reserveCode(db, manual);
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
    const roles = db
      .prepare(
        `SELECT t.id,t.revision FROM participant_terms t
      JOIN project_roles r ON r.role=t.id WHERE r.person_id=?`,
      )
      .all(id) as { id: string; revision: number }[];
    db.prepare('DELETE FROM speakers WHERE id=?').run(id);
    return (canRead: boolean) =>
      db.transaction(() => {
        if (!canRead) throw Error('forbidden');
        const matches = db.prepare(
          "SELECT 1 FROM participant_terms WHERE id=? AND kind='role' AND revision=?",
        );
        for (const term of roles)
          if (!matches.get(term.id, term.revision)) throw Error('stale role');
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

function profileBasis(db: Db, id: string) {
  const row = db
    .prepare('SELECT id,profile_revision,evidence_revision FROM speakers WHERE id=?')
    .get(id) as { id: string; profile_revision: number; evidence_revision: number } | undefined;
  if (!row) throw Error('stale');
  return row;
}

export function basis(db: Db, id: string, selected: string) {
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
  const ids = new Set([
    selected,
    ...people,
    ...rows.map((row) => row.speaker_id).filter((v): v is string => v !== null),
  ]);
  const profiles = [...ids].sort().map((personId) => profileBasis(db, personId));
  return { id, rows, people, roster, selected, profiles };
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
    !operationId.trim() ||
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
        const current = basis(db, previous.id, speaker);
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
    const current = basis(db, expected.id, expected.selected);
    if (
      JSON.stringify(current) !== JSON.stringify(expected) ||
      target.id !== current.id ||
      target.selected !== expected.selected ||
      target.profiles.some(
        (row) => JSON.stringify(profileBasis(db, row.id)) !== JSON.stringify(row),
      )
    )
      throw Error('stale');
    db.prepare('DELETE FROM unit_recipients WHERE unit_id=?').run(current.id);
    for (const row of target.rows)
      db.prepare(
        'UPDATE units SET speaker_id=?,audience=?,interlocutor_revision=interlocutor_revision+1 WHERE id=?',
      ).run(row.speaker_id, row.audience, row.id);
    for (const id of target.people)
      db.prepare('INSERT INTO unit_recipients VALUES (?,?)').run(current.id, id);
    checkCandidate(db);
    return basis(db, current.id, expected.selected);
  })();
}
