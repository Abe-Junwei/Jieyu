-- project
short_code TEXT NOT NULL CHECK(length(short_code) BETWEEN 1 AND 16
  AND short_code NOT GLOB '*[^A-Za-z0-9]*' AND instr(short_code,char(0))=0)

-- manuscripts
serial INTEGER NOT NULL UNIQUE CHECK(typeof(serial)='integer' AND serial BETWEEN 1 AND 9007199254740991)

-- project_assets
number_kind TEXT NOT NULL CHECK(number_kind IN ('aud','vid','img','res')),
serial INTEGER NOT NULL CHECK(typeof(serial)='integer' AND serial BETWEEN 1 AND 9007199254740991)
-- LEGACY GUARDS
CREATE UNIQUE INDEX asset_numbers ON project_assets(number_kind,serial);
CREATE TABLE identifier_counters(
  kind TEXT PRIMARY KEY NOT NULL CHECK(kind IN ('doc','aud','vid','img','res')),
  high_water INTEGER NOT NULL CHECK(typeof(high_water)='integer' AND high_water BETWEEN 0 AND 9007199254740991)
);
CREATE TABLE identifier_origins(
  asset_id TEXT REFERENCES project_assets(id) ON DELETE CASCADE,
  manuscript_id TEXT REFERENCES manuscripts(id) ON DELETE CASCADE,
  relation TEXT NOT NULL CHECK(relation IN ('derived','imported')),
  source_project_id TEXT NOT NULL CHECK(length(trim(source_project_id))>0),
  source_domain TEXT NOT NULL CHECK(source_domain IN ('asset','manuscript')),
  source_object_id TEXT NOT NULL CHECK(length(trim(source_object_id))>0),
  source_number TEXT NOT NULL,
  CHECK((asset_id IS NULL)<>(manuscript_id IS NULL)),
  UNIQUE(asset_id,relation,source_project_id,source_domain,source_object_id),
  UNIQUE(manuscript_id,relation,source_project_id,source_domain,source_object_id)
);
CREATE TRIGGER identifier_doc_bound BEFORE INSERT ON manuscripts
WHEN NOT EXISTS(SELECT 1 FROM identifier_counters WHERE kind='doc' AND high_water>=NEW.serial)
BEGIN SELECT RAISE(ABORT,'doc serial exceeds counter'); END;
CREATE TRIGGER identifier_asset_bound BEFORE INSERT ON project_assets
WHEN NOT EXISTS(SELECT 1 FROM identifier_counters WHERE kind=NEW.number_kind AND high_water>=NEW.serial)
BEGIN SELECT RAISE(ABORT,'asset serial exceeds counter'); END;
CREATE TRIGGER identifier_origin_check BEFORE INSERT ON identifier_origins
WHEN NOT EXISTS(SELECT 1 FROM project WHERE
  (NEW.relation='derived' AND id=NEW.source_project_id AND NOT (
    (NEW.source_domain='asset' AND NEW.asset_id IS NEW.source_object_id) OR
    (NEW.source_domain='manuscript' AND NEW.manuscript_id IS NEW.source_object_id)
  )) OR (NEW.relation='imported' AND id<>NEW.source_project_id))
BEGIN SELECT RAISE(ABORT,'invalid identifier origin'); END;
CREATE TRIGGER identifier_origin_fixed BEFORE UPDATE ON identifier_origins
BEGIN SELECT RAISE(ABORT,'immutable identifier origin'); END;
CREATE TRIGGER identifier_project_once BEFORE INSERT ON project
WHEN EXISTS(SELECT 1 FROM project)
BEGIN SELECT RAISE(ABORT,'project already initialized'); END;
CREATE TRIGGER identifier_project_keep BEFORE DELETE ON project
BEGIN SELECT RAISE(ABORT,'project identity required'); END;
CREATE TRIGGER identifier_lock BEFORE UPDATE OF short_code ON project
WHEN NEW.short_code<>OLD.short_code AND EXISTS(SELECT 1 FROM identifier_counters WHERE high_water>0)
BEGIN SELECT RAISE(ABORT,'short code locked'); END;
CREATE TRIGGER identifier_counter_once BEFORE INSERT ON identifier_counters
WHEN EXISTS(SELECT 1 FROM identifier_counters WHERE kind=NEW.kind)
BEGIN SELECT RAISE(ABORT,'counter exists'); END;
CREATE TRIGGER identifier_counter_guard BEFORE UPDATE ON identifier_counters
WHEN NEW.kind<>OLD.kind OR NEW.high_water<OLD.high_water
BEGIN SELECT RAISE(ABORT,'counter regression'); END;
CREATE TRIGGER identifier_counter_keep BEFORE DELETE ON identifier_counters
BEGIN SELECT RAISE(ABORT,'counter deletion'); END;
CREATE TRIGGER identifier_doc_guard BEFORE UPDATE OF serial ON manuscripts
WHEN NEW.serial<>OLD.serial BEGIN SELECT RAISE(ABORT,'serial change'); END;
CREATE TRIGGER identifier_asset_guard BEFORE UPDATE OF serial,number_kind ON project_assets
WHEN NEW.serial<>OLD.serial OR NEW.number_kind<>OLD.number_kind
BEGIN SELECT RAISE(ABORT,'asset number change'); END;
