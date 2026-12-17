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
  code TEXT NOT NULL UNIQUE CHECK (length(trim(code))>0 AND code=trim(code)),
  name TEXT CHECK (name IS NULL OR length(trim(name))>0),`,
  )
    .replace(
      "role TEXT CHECK (role IS NULL OR role IN ('speaker', 'translator', 'annotator', 'researcher'))",
      'role TEXT CHECK (role IS NULL)',
    )
    .replace(
      'addressee TEXT CHECK (addressee IS NULL OR length(trim(addressee)) > 0),',
      `addressee TEXT CHECK(addressee IS NULL),
    audience TEXT CHECK(audience IN ('everyone','unknown')),`,
    ) +
  `
CREATE TABLE person_roles (
  person_id TEXT NOT NULL REFERENCES speakers(id), role TEXT NOT NULL,
  PRIMARY KEY(person_id,role)
);
CREATE TABLE unit_recipients (
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES speakers(id),
  PRIMARY KEY(unit_id,person_id)
);
CREATE INDEX recipients_person ON unit_recipients(person_id,unit_id);
` +
  ['INSERT', 'UPDATE']
    .map(
      (event) => `
CREATE TRIGGER reject_scope_${event} BEFORE ${event === 'INSERT' ? event : 'UPDATE OF id,speaker_id,audience'} ON units
WHEN EXISTS(SELECT 1 FROM unit_recipients WHERE unit_id=NEW.id AND
  (NEW.audience IS NOT NULL OR person_id=NEW.speaker_id))
BEGIN SELECT RAISE(ABORT,'identity conflict'); END;
CREATE TRIGGER reject_recipient_${event} BEFORE ${event} ON unit_recipients
WHEN EXISTS(SELECT 1 FROM units WHERE id=NEW.unit_id AND
 (audience IS NOT NULL OR speaker_id=NEW.person_id))
BEGIN SELECT RAISE(ABORT,'identity conflict'); END;`,
    )
    .join('\n');

export const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export const time = '2026-12-17T00:00:00.000Z';
export function seed(p: ReturnType<typeof oldFixture>, dir: string) {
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
