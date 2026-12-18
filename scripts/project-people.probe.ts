import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { openConfiguredFixture as oldFixture } from '../src/test/desktopConfiguredFixture';
import * as baseline from '../src/db/desktop/schema';
export const sentinel = 0x50524f42;
export const ddl =
  baseline.DESKTOP_PROJECT_SCHEMA_SQL.replace(
    'CREATE TABLE speakers (\n  id TEXT PRIMARY KEY,\n  name TEXT NOT NULL CHECK (length(name) > 0),',
    `CREATE TABLE speakers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL CHECK(length(trim(code))>0 AND instr(code,char(0))=0),
  code_key TEXT NOT NULL UNIQUE CHECK(length(trim(code_key))>0),
  name TEXT CHECK (name IS NULL OR length(trim(name))>0),`,
  )
    .replace(
      "role TEXT CHECK (role IS NULL OR role IN ('speaker', 'translator', 'annotator', 'researcher'))",
      'role TEXT CHECK (role IS NULL)',
    )
    .replace(
      'parent_unit_id TEXT,',
      `parent_unit_id TEXT,
       speaker_key TEXT GENERATED ALWAYS AS (coalesce('id:' || speaker_id,'unset')) VIRTUAL,`,
    )
    // Permit transient differences while speakerAssign walks the tree, never at commit.
    .replace(
      'UNIQUE (layer_id, sort_order)\n);\n\nCREATE TRIGGER units_parent_same_manuscript_insert',
      `UNIQUE (layer_id, sort_order),
  UNIQUE (id,speaker_key),
  FOREIGN KEY(parent_unit_id,speaker_key) REFERENCES units(id,speaker_key) DEFERRABLE INITIALLY DEFERRED
);

CREATE TRIGGER units_parent_same_manuscript_insert`,
    )
    .replace(
      'addressee TEXT CHECK (addressee IS NULL OR length(trim(addressee)) > 0),',
      `addressee TEXT CHECK(addressee IS NULL),
    audience TEXT CHECK(audience IN ('everyone','unknown')),`,
    ) +
  `
CREATE TABLE participant_terms (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  kind TEXT NOT NULL CHECK(kind IN ('role','keyword')),
  label TEXT NOT NULL CHECK(length(trim(label))>0),
  UNIQUE(id,kind)
);
CREATE TABLE project_members (
  person_id TEXT PRIMARY KEY NOT NULL REFERENCES speakers(id) ON DELETE CASCADE
);
CREATE TABLE project_roles (
  person_id TEXT NOT NULL REFERENCES project_members(person_id) ON DELETE CASCADE,
  role TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'role' CHECK(kind='role'),
  FOREIGN KEY(role,kind) REFERENCES participant_terms(id,kind) ON DELETE RESTRICT,
  PRIMARY KEY(person_id,role)
);
` +
  ['asset', 'manuscript']
    .map(
      (scope) => `
CREATE TABLE ${scope}_people (
  owner_id TEXT NOT NULL REFERENCES ${scope === 'asset' ? 'project_assets' : 'manuscripts'}(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE RESTRICT,
  PRIMARY KEY(owner_id,person_id)
);
CREATE TABLE ${scope}_roles (
  owner_id TEXT NOT NULL, person_id TEXT NOT NULL, role TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'role' CHECK(kind='role'),
  FOREIGN KEY(owner_id,person_id) REFERENCES ${scope}_people(owner_id,person_id) ON DELETE CASCADE,
  FOREIGN KEY(role,kind) REFERENCES participant_terms(id,kind) ON DELETE RESTRICT,
  PRIMARY KEY(owner_id,person_id,role)
);`,
    )
    .join('\n') +
  `
CREATE TABLE unit_recipients (
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE RESTRICT,
  PRIMARY KEY(unit_id,person_id)
);
CREATE INDEX recipients_person ON unit_recipients(person_id,unit_id);
` +
  ['INSERT', 'UPDATE']
    .map(
      (event) => `
CREATE TRIGGER reject_scope_${event} BEFORE ${event === 'INSERT' ? event : 'UPDATE OF id,layer_id,parent_unit_id,speaker_id,audience'} ON units
BEGIN
 SELECT RAISE(ABORT,'missing parent') WHERE NEW.parent_unit_id IS NULL AND
   EXISTS(SELECT 1 FROM layers WHERE id=NEW.layer_id AND tier_type='time-subdivision');
 SELECT RAISE(ABORT,'child cannot own recipients') WHERE NEW.parent_unit_id IS NOT NULL
   AND (NEW.audience IS NOT NULL OR EXISTS(SELECT 1 FROM unit_recipients WHERE unit_id=NEW.id));
 SELECT RAISE(ABORT,'identity conflict') WHERE EXISTS(SELECT 1 FROM unit_recipients WHERE unit_id=NEW.id
   AND (NEW.audience IS NOT NULL OR person_id=NEW.speaker_id));
 SELECT RAISE(ABORT,'invalid inheritance') WHERE NEW.parent_unit_id IS NOT NULL AND
   (NEW.speaker_id IS NOT (SELECT speaker_id FROM units WHERE id=NEW.parent_unit_id)
    OR NEW.id IN (WITH RECURSIVE ancestors(id) AS (
      SELECT NEW.parent_unit_id UNION SELECT parent_unit_id FROM units JOIN ancestors ON units.id=ancestors.id
    ) SELECT id FROM ancestors));
END;
CREATE TRIGGER reject_recipient_${event} BEFORE ${event} ON unit_recipients
WHEN EXISTS(SELECT 1 FROM units WHERE id=NEW.unit_id AND
 (parent_unit_id IS NOT NULL OR audience IS NOT NULL OR speaker_id=NEW.person_id))
BEGIN SELECT RAISE(ABORT,'identity conflict'); END;`,
    )
    .join('\n');

export const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export const time = '2026-12-17T00:00:00.000Z';
export function seedLayer(p: ReturnType<typeof oldFixture>, dir: string) {
  const bytes = Buffer.from('synthetic');
  writeFileSync(join(dir, 'a.wav'), bytes);
  p.db
    .prepare(
      "INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES('m','a.wav',?,'a.wav',4,?)",
    )
    .run(hash(bytes), time);
  const manuscript = p.manuscripts.create({ title: { und: 'Probe' }, mediaId: 'm' });
  const layer = p.layers.create({
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'TX' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  return { layer, manuscript };
}

export function seed(p: ReturnType<typeof oldFixture>, dir: string) {
  const { layer } = seedLayer(p, dir);
  return [0, 1, 2, 3].map(
    (i) =>
      p.units.create({
        layerId: layer.id,
        startMs: i * 1000,
        endMs: (i + 1) * 1000,
        text: 'synthetic',
      }).id,
  );
}

type Db = InstanceType<typeof Database>;
// Probe key, not a locale collator. Preserve dotless i, fold expansions and final sigma.
export function codeKey(value: string) {
  const code = value.trim().normalize('NFKC').trim();
  if (!code || code.includes('\0')) throw Error('invalid code');
  return Array.from(code, (c) => (c === 'ı' ? c : c.toLowerCase().toUpperCase()))
    .join('')
    .normalize('NFKC');
}
export function person(db: Db, id: string, code = id, name: string | null = null) {
  db.prepare(
    'INSERT INTO speakers(id,code,code_key,name,created_at,updated_at) VALUES(?,?,?,?,?,?)',
  ).run(id, code, codeKey(code), name, time, time);
}
export function verifyCodes(db: Db) {
  const rows = db.prepare('SELECT code,code_key FROM speakers').all() as {
    code: string;
    code_key: string;
  }[];
  for (const r of rows) if (codeKey(r.code) !== r.code_key) throw Error('invalid code key');
}
export function roles(db: Db, id: string) {
  db.exec(
    "INSERT INTO participant_terms VALUES('speaker','role','发音人'),('consultant','role','语言顾问'),('topic','keyword','主题')",
  );
  db.prepare('INSERT INTO project_members VALUES(?)').run(id);
  db.prepare("INSERT INTO project_roles(person_id,role) VALUES(?,'speaker'),(?,'consultant')").run(
    id,
    id,
  );
}
