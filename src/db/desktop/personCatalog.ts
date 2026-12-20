import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

type Db = InstanceType<typeof Database>;
type Language = Record<string, string | number | null> & { language_id: string; id: string };
type Term = { id: string; revision: number };

export function readCatalog(db: Db, id: string) {
  const member = db.prepare('SELECT 1 FROM project_members WHERE person_id=?').get(id);
  const projectRoles =
    member !== undefined
      ? (
          db.prepare('SELECT role AS id FROM project_roles WHERE person_id=?').all(id) as {
            id: string;
          }[]
        )
          .map((row) => row.id)
          .sort()
      : null;
  const languages = (
    db
      .prepare(
        'SELECT language_id AS id FROM person_languages WHERE person_id=? AND language_id IS NOT NULL',
      )
      .all(id) as { id: string }[]
  )
    .map((row) => row.id)
    .sort();
  return { projectRoles, catalogLanguages: languages.length !== 0 ? languages : null };
}

export function languageDetails(db: Db, id: string) {
  return db
    .prepare(
      'SELECT * FROM person_languages WHERE person_id=? AND language_id IS NOT NULL ORDER BY id',
    )
    .all(id) as Language[];
}

export function roleBasis(db: Db, ids: string[]) {
  const find = db.prepare("SELECT id,revision FROM participant_terms WHERE id=? AND kind='role'");
  return [...new Set(ids)].map((id) => {
    const row = find.get(id) as Term | undefined;
    if (!row) throw Error('speaker role is missing');
    return row;
  });
}

export function writeRoles(db: Db, id: string, ids: string[] | null) {
  const before = (
    db.prepare('SELECT roster_revision FROM project').get() as
      { roster_revision: number } | undefined
  )?.roster_revision;
  if (typeof before !== 'number') throw Error('project is missing');
  db.prepare('DELETE FROM project_members WHERE person_id=?').run(id);
  if (ids !== null) {
    db.prepare('INSERT INTO project_members(person_id) VALUES(?)').run(id);
    for (const term of ids) {
      if (['speaker', 'translator', 'annotator', 'researcher'].includes(term)) {
        db.prepare(
          "INSERT INTO participant_terms(id,kind,label,name_key,is_builtin) VALUES(?,'role',?,?,1) ON CONFLICT(id) DO NOTHING",
        ).run(term, term, term.toUpperCase());
        if (
          db
            .prepare("SELECT 1 FROM participant_terms WHERE id=? AND kind='role' AND is_builtin=1")
            .get(term) === undefined
        )
          throw Error('speaker role conflict');
      }
      db.prepare('INSERT INTO project_roles(person_id,role) VALUES(?,?)').run(id, term);
    }
  }
  const after = (
    db
      .prepare('UPDATE project SET roster_revision=roster_revision+1 RETURNING roster_revision')
      .get() as { roster_revision: number } | undefined
  )?.roster_revision;
  if (after !== before + 1) throw Error('roster revision conflict');
}

// Existing detailed records and external languages are not a projection we can regenerate.
export function writeLanguages(db: Db, id: string, ids: string[], restore?: Language[]) {
  const current = languageDetails(db, id);
  const kept = new Set(ids);
  for (const row of current) {
    if (!kept.delete(row.language_id))
      db.prepare('DELETE FROM person_languages WHERE person_id=? AND id=?').run(id, row.id);
  }
  for (const language_id of kept) {
    const row = restore?.find((r) => r.language_id === language_id);
    if (row) {
      const keys = Object.keys(row);
      db.prepare(
        `INSERT INTO person_languages(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`,
      ).run(...Object.values(row));
    } else
      db.prepare('INSERT INTO person_languages(person_id,id,language_id) VALUES(?,?,?)').run(
        id,
        randomUUID(),
        language_id,
      );
  }
  if (restore && JSON.stringify(restore) !== JSON.stringify(languageDetails(db, id)))
    throw Error('language restore failed');
}

export function directoryRoles(db: Db, id: string) {
  return db
    .prepare(
      `SELECT t.id,t.label,t.is_builtin AS builtin FROM participant_terms t
 WHERE t.kind='role' AND t.id IN (
 SELECT role FROM project_roles WHERE person_id=@id
 UNION SELECT role FROM asset_roles WHERE person_id=@id
 UNION SELECT role FROM manuscript_roles WHERE person_id=@id) ORDER BY t.id`,
    )
    .all({ id }) as { id: string; label: string; builtin: 0 | 1 }[];
}
