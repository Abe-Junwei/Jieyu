import Database from 'better-sqlite3';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { DESKTOP_PROJECT_SCHEMA_SQL } from '../db/desktop/schema';
import { initializeIdentifierCounters } from '../db/desktop/projectIdentifiers';

// Only synthetic databases use the candidate DDL until creation/import activate together.
const spec = readFileSync('docs/execution/specs/desktop-fieldwork-identifiers/design.md', 'utf8');
const [columns, guards] = Array.from(spec.matchAll(/^```sql\n([\s\S]*?)^```/gm), (m) =>
  m[1]!.trim(),
);
let ddl = DESKTOP_PROJECT_SCHEMA_SQL;
for (const block of columns!.split('\n\n')) {
  const [name, ...fields] = block.split('\n');
  const marker = 'CREATE TABLE ' + name!.slice(3) + ' (';
  ddl = ddl.replace(marker, marker + fields.join('\n') + ',');
}
export type Db = InstanceType<typeof Database>;
export const dbs = new Set<Db>();
export const roots: string[] = [];
afterEach(() => {
  for (const d of dbs) d.close();
  dbs.clear();
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
});
export function open(file = ':memory:', existing = false) {
  const d = new Database(file, { fileMustExist: existing });
  dbs.add(d);
  d.pragma('foreign_keys=ON');
  if (!existing) d.exec(ddl + guards);
  return d;
}
export function project(d: Db) {
  d.transaction(() => {
    d.exec(`INSERT INTO project(id,title_json,short_code,created_at,updated_at) VALUES('p','{"und":"Field notes"}','Fn','t','t');
    INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES
      ('a','{"und":"A"}','user-custom','t','t'),('b','{"und":"B"}','user-custom','t','t');
    INSERT INTO project_languages VALUES ('p','object','a',NULL,0),('p','working','b',NULL,0);`);
    initializeIdentifierCounters(d, 'Fn');
  })();
}

export function numberedProject() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-numbered-'));
  roots.push(folder);
  const file = join(folder, 'project.sqlite');
  let db = open(file);
  project(db);
  return {
    folder,
    get db() {
      return db;
    },
    reopen() {
      db.close();
      dbs.delete(db);
      db = open(file, true);
      return db;
    },
  };
}
