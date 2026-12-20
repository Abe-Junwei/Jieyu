import { inlineReference } from './project-people-references.probe';
import { randomUUID } from 'node:crypto';
import { writeRequiredFieldValues } from '../../src/db/desktop/customFields';
import { person, codeKey } from './project-people.probe';
import { reserveCode } from './project-people-serials.probe';
import type { Db, ProfileCommand, ProfileFields, Step } from './project-people-command.probe';

type Row = Record<string, unknown>;
type Profile = { row: Row; roles: string[] | null; languages: Row[] };
const columns = {
  code: 'code',
  name: 'name',
  pseudonym: 'pseudonym',
  phone: 'phone',
  birthYear: 'birth_year',
  schoolYears: 'school_years',
  residenceYears: 'residence_years',
} as const;
const keys = Object.keys(columns) as (keyof typeof columns)[];

function read(db: Db, id: string): Profile | null {
  const row = db.prepare('SELECT * FROM speakers WHERE id=?').get(id) as Row | undefined;
  if (!row) return null;
  const roles = db.prepare('SELECT 1 FROM project_members WHERE person_id=?').get(id)
    ? (
        db.prepare('SELECT role FROM project_roles WHERE person_id=? ORDER BY role').all(id) as {
          role: string;
        }[]
      )
        .map((r) => r.role)
        .sort()
    : null;
  return {
    row,
    roles,
    languages: db
      .prepare('SELECT * FROM person_languages WHERE person_id=? ORDER BY id')
      .all(id) as Row[],
  };
}

// Existing language rows retain their stable IDs, proficiency and other details.
// This slice only edits catalog membership. External descriptions are carried through.
function patch(id: string, old: Profile, fields: ProfileFields): Profile {
  const row = { ...old.row };
  for (const key of keys) {
    const value = fields[key];
    if (value !== undefined)
      row[columns[key]] =
        typeof value === 'string' && key !== 'code' ? value.trim() || null : value;
  }
  const roles =
    fields.projectRoles === undefined
      ? old.roles
      : fields.projectRoles === null
        ? null
        : [...fields.projectRoles].sort();
  let languages = old.languages;
  if (fields.catalogLanguages) {
    const wanted = new Set(fields.catalogLanguages);
    languages = old.languages.filter(
      (r) => r.language_id === null || wanted.delete(String(r.language_id)),
    );
    for (const language_id of wanted)
      languages.push({ id: randomUUID(), person_id: id, language_id });
  }
  return { row, roles, languages };
}

// Column names originate exclusively in a prior SQLite read or the fixed row above.
function insert(db: Db, table: 'speakers' | 'person_languages', row: Row) {
  const names = Object.keys(row);
  db.prepare(
    `INSERT INTO ${table}(${names.join(',')}) VALUES (${names.map(() => '?').join(',')})`,
  ).run(...Object.values(row));
}
function erase(db: Db, id: string) {
  // Foreign keys cover units, locks, rosters outside the project and consent evidence.
  const referenced = db
    .prepare(
      `SELECT 1 FROM custom_field_values WHERE
 (target_type='speaker' AND target_id=@id) OR EXISTS(SELECT 1 FROM json_tree(value_json) WHERE atom=@id)
 UNION ALL ${inlineReference}
 UNION ALL SELECT 1 FROM custom_field_definitions WHERE EXISTS(SELECT 1 FROM json_tree(default_value_json) WHERE atom=@id)
 UNION ALL SELECT 1 FROM units WHERE EXISTS(SELECT 1 FROM json_tree(analysis_graph_json) WHERE atom=@id)
 LIMIT 1`,
    )
    .get({ id });
  if (referenced) throw Error('person in use');
  db.prepare('DELETE FROM speakers WHERE id=?').run(id);
}

function write(db: Db, id: string, current: Profile | null, target: Profile | null): void {
  const roles = target?.roles ?? null;
  const rosterChanged = JSON.stringify(current?.roles ?? null) !== JSON.stringify(roles);
  if (!target) erase(db, id);
  else {
    const code = String(target.row.code);
    if (!current) {
      // A restore must never allocate a replacement number.
      insert(db, 'speakers', {
        ...target.row,
        profile_revision: Number(target.row.profile_revision) + 1,
        updated_at: new Date().toISOString(),
      });
      writeRequiredFieldValues(db, 'speaker', id, undefined);
    } else {
      const revisions = JSON.parse(String(current.row.field_revisions_json)) as Record<
        string,
        number
      >;
      const modified = keys.filter((k) => current.row[columns[k]] !== target.row[columns[k]]);
      for (const key of modified) revisions[key] = (revisions[key] ?? 0) + 1;
      if (modified.includes('code')) reserveCode(db, code);
      const values = modified.map((k) => target.row[columns[k]]);
      const updates = modified.map((k) => columns[k] + '=?');
      updates.push(
        'code_key=?',
        'profile_revision=profile_revision+1',
        'field_revisions_json=?',
        'updated_at=?',
      );
      db.prepare(`UPDATE speakers SET ${updates.join(',')} WHERE id=?`).run(
        ...values,
        codeKey(code),
        JSON.stringify(revisions),
        new Date().toISOString(),
        id,
      );
    }
    if (rosterChanged) {
      db.prepare('DELETE FROM project_members WHERE person_id=?').run(id);
      if (roles !== null) {
        db.prepare('INSERT INTO project_members VALUES(?)').run(id);
        for (const role of roles)
          db.prepare('INSERT INTO project_roles(person_id,role) VALUES(?,?)').run(id, role);
      }
    }
    for (const row of current?.languages ?? [])
      if (!target.languages.some((l) => l.id === row.id))
        db.prepare('DELETE FROM person_languages WHERE person_id=? AND id=?').run(id, row.id);
    for (const row of target.languages)
      if (!current?.languages.some((l) => l.id === row.id)) insert(db, 'person_languages', row);
  }
  if (rosterChanged) db.exec('UPDATE project SET roster_revision=roster_revision+1');
  const stored = read(db, id);
  if (!stored || !target) {
    if (stored !== target) throw Error('profile readback failed');
    return;
  }
  if (
    keys.some((k) => stored.row[columns[k]] !== target.row[columns[k]]) ||
    JSON.stringify(stored.roles) !== JSON.stringify(target.roles) ||
    stored.languages.length !== target.languages.length ||
    target.languages.some(
      (row) => !stored.languages.some((r) => r.id === row.id && r.language_id === row.language_id),
    )
  )
    throw Error('profile readback failed');
}

function inverse(db: Db, id: string, target: Profile | null): Step {
  return {
    ids: [id],
    holds: [],
    reverse: () => {
      const current = read(db, id);
      write(db, id, current, target);
      return inverse(db, id, current);
    },
  };
}

export function applyProfile(db: Db, input: ProfileCommand): Step | null {
  const id = input.action === 'create' ? randomUUID() : input.id;
  if (input.action === 'create') {
    person(db, id, reserveCode(db, input.fields.code));
    writeRequiredFieldValues(db, 'speaker', id, undefined);
  }
  const current = read(db, id);
  if (!current) throw Error('missing person');
  const target = input.action === 'delete' ? null : patch(id, current, input.fields);
  if (JSON.stringify(target) !== JSON.stringify(current)) write(db, id, current, target);
  else if (input.action !== 'create') return null;
  return inverse(db, id, input.action === 'create' ? null : current);
}
