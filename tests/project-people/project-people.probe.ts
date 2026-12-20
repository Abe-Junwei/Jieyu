import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { openConfiguredFixture as oldFixture } from '../../src/test/desktopConfiguredFixture';
import * as baseline from '../../src/db/desktop/schema';
export const sentinel = 0x50524f42;
export const ddl = baseline.DESKTOP_PROJECT_SCHEMA_SQL;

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
    "INSERT INTO participant_terms(id,kind,label,name_key) VALUES('speaker','role','发音人','发音人'),('consultant','role','语言顾问','语言顾问'),('topic','keyword','主题','主题')",
  );
  db.prepare('INSERT INTO project_members VALUES(?)').run(id);
  db.prepare("INSERT INTO project_roles(person_id,role) VALUES(?,'speaker'),(?,'consultant')").run(
    id,
    id,
  );
}
