import { namingKey, normalizePresetName } from './namingRules';
import type Database from 'better-sqlite3';

// ADR-0206. Restore owners first. During an import the prefix is written first,
// and the owner's aggregates are advanced before committing the transaction.
export const NAMING_PRESET_SQL = `
CREATE TABLE naming_presets (
 id TEXT NOT NULL PRIMARY KEY CHECK(length(trim(id))>0 AND instr(id,char(0))=0),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 40 AND trim(name)=name AND instr(name,char(0))=0),
 name_key TEXT NOT NULL UNIQUE CHECK(length(name_key)>0 AND instr(name_key,char(0))=0),
 prefix TEXT NOT NULL UNIQUE CHECK(length(prefix) BETWEEN 1 AND 16 AND prefix NOT GLOB '*[^a-z0-9]*' AND instr(prefix,char(0))=0),
 next_number INTEGER NOT NULL CHECK(next_number BETWEEN 1 AND 1000000000 AND next_number>used_high
   AND (next_number<=999999999 OR used_high=999999999)),
 used_high INTEGER NOT NULL DEFAULT 0 CHECK(used_high BETWEEN 0 AND 999999999),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 9007199254740991),
 owned_count INTEGER NOT NULL DEFAULT 0 CHECK(owned_count BETWEEN 0 AND used_high AND (owned_count=0)=(used_high=0))
) STRICT, WITHOUT ROWID;
CREATE TABLE naming_prefixes (
 prefix TEXT NOT NULL PRIMARY KEY CHECK(length(prefix) BETWEEN 1 AND 16 AND prefix NOT GLOB '*[^a-z0-9]*' AND instr(prefix,char(0))=0),
 preset_id TEXT NOT NULL REFERENCES naming_presets(id),
 used_high INTEGER NOT NULL CHECK(used_high BETWEEN 1 AND 999999999)
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX naming_prefix_owner ON naming_prefixes(preset_id,used_high);

CREATE TRIGGER naming_preset_insert BEFORE INSERT ON naming_presets
WHEN EXISTS(SELECT 1 FROM naming_presets WHERE id=NEW.id OR name_key=NEW.name_key OR prefix=NEW.prefix)
 OR EXISTS(SELECT 1 FROM naming_prefixes WHERE prefix=NEW.prefix AND preset_id<>NEW.id)
BEGIN SELECT RAISE(ABORT,'naming preset conflict'); END;
CREATE TRIGGER naming_preset_update BEFORE UPDATE ON naming_presets
WHEN NEW.id<>OLD.id OR NEW.revision<=OLD.revision OR NEW.used_high<OLD.used_high OR NEW.owned_count<OLD.owned_count
 OR NEW.owned_count<>(SELECT count(*) FROM naming_prefixes WHERE preset_id=NEW.id)
 OR NEW.used_high<>COALESCE((SELECT max(used_high) FROM naming_prefixes WHERE preset_id=NEW.id),0)
 OR EXISTS(SELECT 1 FROM naming_presets WHERE id<>NEW.id AND (name_key=NEW.name_key OR prefix=NEW.prefix))
 OR EXISTS(SELECT 1 FROM naming_prefixes WHERE prefix=NEW.prefix AND preset_id<>NEW.id)
BEGIN SELECT RAISE(ABORT,'naming preset conflict'); END;
CREATE TRIGGER naming_preset_delete BEFORE DELETE ON naming_presets
WHEN OLD.used_high<>0 OR EXISTS(SELECT 1 FROM naming_prefixes WHERE preset_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'used naming preset'); END;

CREATE TRIGGER naming_prefix_insert BEFORE INSERT ON naming_prefixes
WHEN EXISTS(SELECT 1 FROM naming_presets WHERE prefix=NEW.prefix AND id<>NEW.preset_id)
 OR EXISTS(SELECT 1 FROM naming_prefixes WHERE prefix=NEW.prefix AND (preset_id<>NEW.preset_id OR used_high>=NEW.used_high))
 OR EXISTS(SELECT 1 FROM naming_prefixes WHERE preset_id=NEW.preset_id AND used_high=NEW.used_high)
 OR NOT EXISTS(SELECT 1 FROM naming_presets WHERE id=NEW.preset_id AND
   ((prefix=NEW.prefix AND active=1 AND NEW.used_high>=next_number)
    OR (NEW.used_high<=used_high AND owned_count>(SELECT count(*) FROM naming_prefixes WHERE preset_id=NEW.preset_id))))
BEGIN SELECT RAISE(ABORT,'naming prefix conflict'); END;
CREATE TRIGGER naming_prefix_update BEFORE UPDATE ON naming_prefixes
WHEN OLD.prefix<>NEW.prefix OR OLD.preset_id<>NEW.preset_id OR NEW.used_high<=OLD.used_high
 OR NOT EXISTS(SELECT 1 FROM naming_presets WHERE id=NEW.preset_id AND active=1 AND prefix=NEW.prefix AND NEW.used_high>=next_number)
 OR EXISTS(SELECT 1 FROM naming_prefixes WHERE preset_id=NEW.preset_id AND used_high=NEW.used_high)
BEGIN SELECT RAISE(ABORT,'naming prefix conflict'); END;
CREATE TRIGGER naming_prefix_delete BEFORE DELETE ON naming_prefixes
BEGIN SELECT RAISE(ABORT,'used naming prefix'); END;
`;

export function assertNamingIntegrity(db: InstanceType<typeof Database>): void {
  for (const table of ['naming_presets', 'naming_prefixes']) {
    if (db.pragma(`quick_check(${table})`, { simple: true }) !== 'ok')
      throw Error('invalid naming preset constraints');
  }
  const invalid = db
    .prepare(
      `
    SELECT 1 FROM naming_presets p WHERE
      p.owned_count<>(SELECT count(*) FROM naming_prefixes f WHERE f.preset_id=p.id)
      OR p.used_high<>COALESCE((SELECT max(used_high) FROM naming_prefixes f WHERE f.preset_id=p.id),0)
      OR EXISTS(SELECT 1 FROM naming_prefixes f WHERE f.prefix=p.prefix AND f.preset_id<>p.id)
    UNION ALL
    SELECT 1 FROM naming_prefixes f WHERE NOT EXISTS(SELECT 1 FROM naming_presets p WHERE p.id=f.preset_id)
    LIMIT 1`,
    )
    .get();
  if (invalid !== undefined) throw Error('invalid naming prefix ownership');
  const rows = db.prepare('SELECT name,name_key FROM naming_presets').iterate() as Iterable<{
    name: string;
    name_key: string;
  }>;
  for (const { name, name_key } of rows) {
    if (name !== normalizePresetName(name) || name_key !== namingKey(name))
      throw Error('invalid naming preset name');
  }
}
