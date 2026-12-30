import { NAMING_PRESET_SQL } from './namingPresetSchema';

/** ADR-0085 初始表集。foreign_keys 与 journal_mode 按连接设置，不在这里。 */

export const DESKTOP_PROJECT_APPLICATION_ID = 0x4a59504a;

/** Development candidate only. ADR-0209. No migration or release approval. */
export const DESKTOP_PROJECT_USER_VERSION = 56;

function personDate(column: 'birth_date' | 'consent_date') {
  return `${column} TEXT CHECK(${column} IS NULL OR (
    typeof(${column})='text' AND instr(${column},char(0))=0
    AND substr(${column},1,4) BETWEEN '0001' AND '9999'
    AND (${column} GLOB '[0-9][0-9][0-9][0-9]'
      OR (${column} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]' AND substr(${column},6,2) BETWEEN '01' AND '12')
      OR (length(${column})=10 AND date(${column},'+0 days') IS ${column}))
  ))`;
}

export const DESKTOP_PROJECT_SCHEMA_SQL = `
CREATE TABLE project (
  person_serials_sha256 TEXT NOT NULL DEFAULT 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  person_high_water INTEGER NOT NULL DEFAULT 0 CHECK(typeof(person_high_water)='integer' AND person_high_water BETWEEN 0 AND 9007199254740991),
  roster_revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(roster_revision)='integer' AND roster_revision BETWEEN 0 AND 9007199254740991),
  form_revision INTEGER NOT NULL DEFAULT 0 CHECK (typeof(form_revision)='integer' AND form_revision BETWEEN 0 AND 9007199254740991),
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  title_json TEXT NOT NULL CHECK (json_valid(title_json) AND json_type(title_json) = 'object'),
  description TEXT CHECK (description IS NULL OR (typeof(description)='text' AND length(trim(description))>0 AND instr(description,char(0))=0)),
  settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json) AND json_type(settings_json) = 'object'),
  metadata_revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(metadata_revision) = 'integer' AND metadata_revision BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  relpath TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL,
  filename TEXT NOT NULL,
  duration REAL NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT CHECK (deleted_at IS NULL OR length(deleted_at) > 0),
  retain_until TEXT CHECK (retain_until IS NULL OR length(retain_until) > 0),
  reminder_shown_at TEXT CHECK (reminder_shown_at IS NULL OR length(reminder_shown_at) > 0),
  CHECK ((retain_until IS NULL) = (deleted_at IS NULL)),
  CHECK (reminder_shown_at IS NULL OR deleted_at IS NOT NULL)
);

CREATE TABLE media_cleanups (
  id TEXT PRIMARY KEY,
  media_id TEXT NOT NULL CHECK (length(media_id) > 0),
  relpath TEXT NOT NULL CHECK (length(relpath) > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) > 0),
  state TEXT NOT NULL CHECK (state IN ('intent', 'confirmed', 'failed', 'unknown'))
);

CREATE TABLE speakers (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  profile_revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(profile_revision)='integer' AND profile_revision BETWEEN 0 AND 9007199254740991),
  evidence_revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(evidence_revision)='integer' AND evidence_revision BETWEEN 0 AND 9007199254740991),
  code TEXT NOT NULL CHECK(length(trim(code))>0 AND instr(code,char(0))=0),
  code_key TEXT NOT NULL UNIQUE CHECK(length(trim(code_key))>0),
  name TEXT CHECK (name IS NULL OR length(trim(name))>0),
  pseudonym TEXT CHECK (pseudonym IS NULL OR length(pseudonym) > 0),
  gender TEXT CHECK (gender IS NULL OR length(gender) > 0),

  ${personDate('birth_date')}, dialect TEXT,accent TEXT,
  origin TEXT,birthplace TEXT,raised_in TEXT,residence TEXT,residence_years REAL CHECK(residence_years IS NULL OR
  (typeof(residence_years)='real' AND residence_years BETWEEN 0 AND 9007199254740991)),
  ethnicity TEXT,occupation TEXT,education TEXT CHECK(education IN ('none','preschool','primary','lowerSecondary','upperSecondary','vocational','associate','bachelor','master','doctorate','other','unknown')),
  education_other TEXT CHECK(education_other IS NULL OR (education IS 'other' AND length(trim(education_other))>0)),
  school_years REAL CHECK(school_years IS NULL OR
  (typeof(school_years)='real' AND school_years BETWEEN 0 AND 9007199254740991)),
  community_role TEXT,background_note TEXT,
  institution TEXT,department TEXT,position TEXT,phone TEXT,email TEXT,other_contact TEXT,
  consent_status TEXT CHECK(consent_status IN ('granted','refused','withdrawn')),
  ${personDate('consent_date')},consent_method TEXT CHECK(length(trim(consent_method))>0),
  consent_note TEXT,consent_conditions TEXT,
  access_rights TEXT CHECK (
    access_rights IS NULL OR access_rights IN ('open', 'restricted', 'confidential')
  ),
  address TEXT CHECK (address IS NULL OR length(address) > 0),
  notes_json TEXT CHECK (
    notes_json IS NULL OR (json_valid(notes_json) AND json_type(notes_json) = 'object')
  ),
  field_revisions_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(field_revisions_json) AND json_type(field_revisions_json) = 'object'
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE manuscripts (
  import_retracted INTEGER NOT NULL DEFAULT 0 CHECK(import_retracted IN (0,1) AND (import_retracted=0 OR deleted_at IS NOT NULL)),
  direct_text INTEGER NOT NULL DEFAULT 0 CHECK(direct_text IN (0,1) AND (direct_text=0 OR (asset_id IS NULL))),
  cloud_processing TEXT NOT NULL DEFAULT 'unknown' CHECK(cloud_processing IN ('unknown','allow','deny')) CHECK(direct_text=1 OR cloud_processing='unknown'),
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  title_json TEXT NOT NULL,
  description TEXT CHECK (description IS NULL OR (typeof(description)='text' AND length(trim(description))>0 AND instr(description,char(0))=0)),
  asset_id TEXT REFERENCES project_assets(id),
  export_timeline_mode TEXT CHECK (
    export_timeline_mode IS NULL OR export_timeline_mode IN ('document', 'media')
  ),
  tier_roles_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(tier_roles_json) AND json_type(tier_roles_json) = 'object'
  ),
  generation INTEGER NOT NULL DEFAULT 0 CHECK (generation >= 0),
  lifecycle_generation INTEGER NOT NULL DEFAULT 0 CHECK (lifecycle_generation >= 0),
  deleted_at TEXT CHECK (deleted_at IS NULL OR length(deleted_at) > 0),
  retain_until TEXT CHECK (retain_until IS NULL OR length(retain_until) > 0),
  reminder_shown_at TEXT CHECK (reminder_shown_at IS NULL OR length(reminder_shown_at) > 0),
  metadata_revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(metadata_revision) = 'integer' AND metadata_revision BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((retain_until IS NULL) = (deleted_at IS NULL)),
  CHECK (reminder_shown_at IS NULL OR deleted_at IS NOT NULL)
);

CREATE TABLE manuscript_source_alignments (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  manuscript_id TEXT NOT NULL UNIQUE REFERENCES manuscripts(id),
  original_asset_id TEXT REFERENCES project_assets(id),
  offset_ms INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(offset_ms) = 'integer' AND offset_ms BETWEEN -9007199254740991 AND 9007199254740991
  ),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(revision) = 'integer' AND revision BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL CHECK (
    length(created_at) = 24 AND created_at GLOB '????-??-??T??:??:??.???Z'
  ),
  updated_at TEXT NOT NULL CHECK (
    length(updated_at) = 24 AND updated_at GLOB '????-??-??T??:??:??.???Z'
    AND updated_at >= created_at
  )
);

CREATE INDEX manuscript_source_alignments_original_asset
ON manuscript_source_alignments(original_asset_id) WHERE original_asset_id IS NOT NULL;

CREATE TABLE languages (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  catalog_revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(catalog_revision)='integer' AND catalog_revision BETWEEN 0 AND 9007199254740991),
  name_json TEXT NOT NULL CHECK (json_valid(name_json) AND json_type(name_json) = 'object'),
  parent_id TEXT REFERENCES languages(id) CHECK(parent_id IS NOT id),
  variety_kind TEXT CHECK (variety_kind IS NULL OR (parent_id IS NOT NULL AND variety_kind IN ('dialect', 'vernacular'))),
  language_code TEXT CHECK (language_code IS NULL OR length(language_code) > 0),
  canonical_tag TEXT CHECK (canonical_tag IS NULL OR length(canonical_tag) > 0),
  iso6391 TEXT CHECK (iso6391 IS NULL OR iso6391 GLOB '[a-z][a-z]'),
  iso6392b TEXT CHECK (iso6392b IS NULL OR iso6392b GLOB '[a-z][a-z][a-z]'),
  iso6392t TEXT CHECK (iso6392t IS NULL OR iso6392t GLOB '[a-z][a-z][a-z]'),
  iso6393 TEXT CHECK (iso6393 IS NULL OR iso6393 GLOB '[a-z][a-z][a-z]'),
  autonym TEXT CHECK (autonym IS NULL OR length(autonym) > 0),
  glottocode TEXT CHECK (glottocode IS NULL OR glottocode GLOB '[a-z][a-z][a-z][a-z][0-9][0-9][0-9][0-9]'),
  wikidata_id TEXT CHECK (wikidata_id IS NULL OR length(wikidata_id) > 0),
  scope TEXT CHECK (scope IS NULL OR scope IN (
    'individual', 'macrolanguage', 'collection', 'special', 'private-use'
  )),
  macrolanguage TEXT CHECK (macrolanguage IS NULL OR length(macrolanguage) > 0),
  family TEXT CHECK (family IS NULL OR length(family) > 0),
  subfamily TEXT CHECK (subfamily IS NULL OR length(subfamily) > 0),
  branch TEXT CHECK (branch IS NULL OR length(branch) > 0),
  classification_path TEXT CHECK (classification_path IS NULL OR length(classification_path) > 0),
  modality TEXT CHECK (modality IS NULL OR modality IN ('spoken', 'signed', 'written', 'mixed')),
  language_type TEXT CHECK (language_type IS NULL OR language_type IN (
    'living', 'historical', 'extinct', 'ancient', 'constructed', 'special'
  )),
  countries_official_json TEXT NOT NULL DEFAULT '[]' CHECK (
    json_valid(countries_official_json) AND json_type(countries_official_json) = 'array'
  ),
  macroarea TEXT CHECK (macroarea IS NULL OR macroarea IN (
    'Africa', 'Eurasia', 'Papunesia', 'Australia', 'North America', 'South America'
  )),
  domains_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(domains_json) AND json_type(domains_json) = 'array'),
  official_status TEXT CHECK (official_status IS NULL OR official_status IN (
    'national', 'regional', 'recognized_minority', 'none'
  )),
  documentation_level TEXT CHECK (documentation_level IS NULL OR documentation_level IN (
    'undocumented', 'marginally', 'fragmentary', 'fair', 'well_documented'
  )),
  writing_systems_json TEXT NOT NULL DEFAULT '[]' CHECK (
    json_valid(writing_systems_json) AND json_type(writing_systems_json) = 'array'
  ),
  source_type TEXT NOT NULL CHECK (source_type IN (
    'built-in-generated', 'built-in-reviewed', 'user-override', 'user-custom'
  )),
  review_status TEXT CHECK (review_status IS NULL OR review_status IN ('needs-review', 'verified')),
  visibility TEXT CHECK (visibility IS NULL OR visibility IN ('visible', 'hidden')),
  notes_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(notes_json) AND json_type(notes_json) = 'object'),
  custom_fields_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(custom_fields_json) AND json_type(custom_fields_json) = 'object'
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX languages_parent ON languages(parent_id);
CREATE INDEX languages_iso6393 ON languages(iso6393) WHERE iso6393 IS NOT NULL;
CREATE UNIQUE INDEX languages_glottocode ON languages(glottocode) WHERE glottocode IS NOT NULL;

CREATE TABLE language_display_names (
  id TEXT PRIMARY KEY,
  language_id TEXT NOT NULL REFERENCES languages(id),
  locale TEXT NOT NULL CHECK (length(locale) > 0),
  role TEXT NOT NULL CHECK (role IN (
    'preferred', 'autonym', 'exonym', 'historical', 'menu', 'academic', 'search'
  )),
  value TEXT NOT NULL CHECK (length(value) > 0),
  is_preferred INTEGER NOT NULL DEFAULT 0 CHECK (is_preferred IN (0, 1)),
  source_type TEXT NOT NULL CHECK (source_type IN (
    'built-in-generated', 'built-in-reviewed', 'user-override', 'user-custom'
  )),
  review_status TEXT CHECK (review_status IS NULL OR review_status IN ('needs-review', 'verified')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE language_aliases (
  id TEXT PRIMARY KEY,
  language_id TEXT NOT NULL REFERENCES languages(id),
  alias TEXT NOT NULL CHECK (length(alias) > 0),
  normalized_alias TEXT NOT NULL CHECK (length(normalized_alias) > 0),
  locale TEXT CHECK (locale IS NULL OR length(locale) > 0),
  alias_type TEXT NOT NULL CHECK (alias_type IN ('search', 'display', 'legacy', 'short', 'variant')),
  source_type TEXT NOT NULL CHECK (source_type IN (
    'built-in-generated', 'built-in-reviewed', 'user-override', 'user-custom'
  )),
  review_status TEXT CHECK (review_status IS NULL OR review_status IN ('needs-review', 'verified')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX language_aliases_normalized ON language_aliases(normalized_alias);

-- This slice does not delete languages. The foreign key is NO ACTION, not CASCADE.
CREATE TABLE language_catalog_history (
  id TEXT PRIMARY KEY,
  language_id TEXT NOT NULL REFERENCES languages(id),
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  summary TEXT NOT NULL CHECK (length(summary) > 0),
  changed_fields_json TEXT CHECK (
    changed_fields_json IS NULL OR (
      json_valid(changed_fields_json) AND json_type(changed_fields_json) = 'array'
    )
  ),
  reason TEXT CHECK (reason IS NULL OR length(reason) > 0),
  reason_code TEXT CHECK (reason_code IS NULL OR length(reason_code) > 0),
  created_at TEXT NOT NULL
);

CREATE TABLE orthographies (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991),
  language_id TEXT NOT NULL REFERENCES languages(id),
  name_json TEXT NOT NULL CHECK (json_valid(name_json) AND json_type(name_json) = 'object'),
  abbreviation TEXT CHECK (abbreviation IS NULL OR length(abbreviation) > 0),
  type TEXT CHECK (type IS NULL OR type IN ('phonemic', 'phonetic', 'practical', 'historical', 'other')),
  script_tag TEXT CHECK (script_tag IS NULL OR length(script_tag) > 0),
  locale_tag TEXT CHECK (locale_tag IS NULL OR length(locale_tag) > 0),
  region_tag TEXT CHECK (region_tag IS NULL OR length(region_tag) > 0),
  variant_tag TEXT CHECK (variant_tag IS NULL OR length(variant_tag) > 0),
  direction TEXT CHECK (direction IS NULL OR direction IN ('ltr', 'rtl', 'ttb', 'btt')),
  catalog_metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(catalog_metadata_json) AND json_type(catalog_metadata_json) = 'object'
  ),
  exemplar_characters_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(exemplar_characters_json) AND json_type(exemplar_characters_json) = 'object'
  ),
  normalization_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(normalization_json) AND json_type(normalization_json) = 'object'
  ),
  collation_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(collation_json) AND json_type(collation_json) = 'object'
  ),
  font_preferences_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(font_preferences_json) AND json_type(font_preferences_json) = 'object'
  ),
  input_hints_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(input_hints_json) AND json_type(input_hints_json) = 'object'
  ),
  bidi_policy_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(bidi_policy_json) AND json_type(bidi_policy_json) = 'object'
  ),
  conversion_rules_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(conversion_rules_json) AND json_type(conversion_rules_json) = 'object'
  ),
  notes_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(notes_json) AND json_type(notes_json) = 'object'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE orthography_bridges (
  revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991),
  id TEXT PRIMARY KEY,
  source_orthography_id TEXT NOT NULL REFERENCES orthographies(id),
  target_orthography_id TEXT NOT NULL REFERENCES orthographies(id),
  name_json TEXT CHECK (name_json IS NULL OR (json_valid(name_json) AND json_type(name_json) = 'object')),
  engine TEXT NOT NULL CHECK (engine IN ('table-map', 'icu-rule', 'manual')),
  rules_json TEXT NOT NULL CHECK (json_valid(rules_json) AND json_type(rules_json) = 'object'),
  sample_input TEXT,
  sample_output TEXT,
  sample_cases_json TEXT NOT NULL DEFAULT '[]' CHECK (
    json_valid(sample_cases_json) AND json_type(sample_cases_json) = 'array'
  ),
  notes_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(notes_json) AND json_type(notes_json) = 'object'),
  is_reversible INTEGER NOT NULL DEFAULT 0 CHECK (is_reversible IN (0, 1)),
  status TEXT CHECK (status IS NULL OR status IN ('draft', 'active', 'deprecated')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE layers (
  bridge_id TEXT REFERENCES orthography_bridges(id),
  participant_label TEXT CHECK (participant_label IS NULL OR length(trim(participant_label)) > 0),
  data_category TEXT CHECK (data_category IS NULL OR length(trim(data_category)) > 0),
  delimiter TEXT CHECK (delimiter IS NULL OR length(delimiter) > 0),
  conversion_source_json TEXT CHECK (conversion_source_json IS NULL OR (
    json_valid(conversion_source_json) AND json_type(conversion_source_json)='object'
    AND tier_type='symbolic-association' AND content_type='transcription' AND modality='text'
  )),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (
    is_default = 0 OR (is_default = 1 AND content_type = 'transcription'
                       AND tier_type = 'time-aligned' AND modality = 'text')
  ),
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  manuscript_id TEXT NOT NULL REFERENCES manuscripts(id),
  key TEXT NOT NULL,
  name_json TEXT NOT NULL,
  tier_type TEXT NOT NULL CHECK (tier_type IN (
    'time-aligned', 'time-subdivision', 'symbolic-subdivision', 'symbolic-association'
  )),
  content_type TEXT NOT NULL CHECK (content_type IN (
    'transcription', 'translation', 'gloss', 'pos', 'note', 'custom', 'point'
  )),
  language_id TEXT REFERENCES languages(id),
  parent_id TEXT,
  sort_order INTEGER NOT NULL,
  modality TEXT NOT NULL DEFAULT 'text' CHECK (modality IN ('text', 'audio')),
  lane_height INTEGER CHECK (
    lane_height IS NULL OR (lane_height > 0 AND lane_height = CAST(lane_height AS INTEGER))
  ),
  display_font TEXT CHECK (display_font IS NULL OR length(display_font) > 0),
  display_font_size INTEGER CHECK (
    display_font_size IS NULL OR (
      display_font_size >= 8 AND display_font_size <= 36
      AND display_font_size = CAST(display_font_size AS INTEGER)
    )
  ),
  display_bold INTEGER CHECK (display_bold IS NULL OR display_bold = 1),
  display_italic INTEGER CHECK (display_italic IS NULL OR display_italic = 1),
  deleted_at TEXT CHECK (deleted_at IS NULL OR length(deleted_at) > 0),
  retain_until TEXT CHECK (retain_until IS NULL OR length(retain_until) > 0),
  reminder_shown_at TEXT CHECK (reminder_shown_at IS NULL OR length(reminder_shown_at) > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (manuscript_id, key),
  UNIQUE (id, manuscript_id),
  FOREIGN KEY (parent_id, manuscript_id) REFERENCES layers (id, manuscript_id),
  FOREIGN KEY (id, language_id) REFERENCES layer_languages (layer_id, language_id)
    DEFERRABLE INITIALLY DEFERRED,
  CHECK (modality = 'audio' OR content_type = 'point' OR language_id IS NOT NULL),
  CHECK ((retain_until IS NULL) = (deleted_at IS NULL)),
  CHECK (reminder_shown_at IS NULL OR deleted_at IS NOT NULL)
);

CREATE UNIQUE INDEX layers_one_live_default_transcription
ON layers(manuscript_id) WHERE is_default = 1 AND deleted_at IS NULL;

CREATE TABLE layer_links (
  id TEXT PRIMARY KEY,
  manuscript_id TEXT NOT NULL REFERENCES manuscripts(id),
  layer_id TEXT NOT NULL,
  host_layer_id TEXT NOT NULL,
  link_type TEXT NOT NULL CHECK (link_type IN ('direct', 'free', 'literal', 'pedagogical')),
  is_preferred INTEGER NOT NULL CHECK (is_preferred IN (0, 1)),
  sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
  created_at TEXT NOT NULL,
  UNIQUE (layer_id, host_layer_id),
  FOREIGN KEY (layer_id, manuscript_id) REFERENCES layers (id, manuscript_id),
  FOREIGN KEY (host_layer_id, manuscript_id) REFERENCES layers (id, manuscript_id),
  CHECK (layer_id <> host_layer_id)
);

CREATE UNIQUE INDEX layer_links_one_preferred
ON layer_links(layer_id) WHERE is_preferred = 1;

CREATE TABLE units (
  interlocutor_revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(interlocutor_revision)='integer' AND interlocutor_revision BETWEEN 0 AND 9007199254740991),
  audience TEXT CHECK(audience IN ('everyone','unknown')),
  id TEXT PRIMARY KEY,
  layer_id TEXT NOT NULL REFERENCES layers(id),
  speaker_id TEXT REFERENCES speakers(id),
  parent_unit_id TEXT,
  speaker_key TEXT GENERATED ALWAYS AS (coalesce('id:' || speaker_id,'unset')) VIRTUAL,
  start_ms INTEGER,
  end_ms INTEGER,
  sort_order INTEGER NOT NULL CHECK (
    sort_order >= 0 AND sort_order = CAST(sort_order AS INTEGER)
  ),
  skip_processing INTEGER NOT NULL DEFAULT 0 CHECK (skip_processing IN (0, 1)),
  confidence REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  analysis_graph_json TEXT CHECK (
    analysis_graph_json IS NULL OR (
      json_valid(analysis_graph_json) AND json_type(analysis_graph_json) = 'object'
    )
  ),
  analysis_generation INTEGER NOT NULL DEFAULT 0 CHECK (analysis_generation >= 0),
  graph_fingerprint TEXT NOT NULL DEFAULT '' CHECK (
    graph_fingerprint = '' OR length(graph_fingerprint) = 64
  ),
  source_range_review_required INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(source_range_review_required) = 'integer' AND source_range_review_required IN (0, 1)
  ),
  CHECK (
    (analysis_graph_json IS NULL AND graph_fingerprint = '') OR
    (analysis_graph_json IS NOT NULL AND length(graph_fingerprint) = 64)
  ),
  CHECK (
    (start_ms IS NULL AND end_ms IS NULL) OR (
      start_ms IS NOT NULL AND end_ms IS NOT NULL
      AND typeof(start_ms) = 'integer' AND typeof(end_ms) = 'integer'
      AND start_ms >= 0 AND end_ms > start_ms
    )
  ),
  UNIQUE (layer_id, sort_order),
  UNIQUE (id,speaker_key),
  FOREIGN KEY(parent_unit_id,speaker_key) REFERENCES units(id,speaker_key) DEFERRABLE INITIALLY DEFERRED
);

CREATE TRIGGER units_parent_same_manuscript_insert
BEFORE INSERT ON units
WHEN NEW.parent_unit_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'parent unit must belong to the same manuscript')
  WHERE (
    SELECT layers.manuscript_id
    FROM units
    JOIN layers ON layers.id = units.layer_id
    WHERE units.id = NEW.parent_unit_id
  ) IS NOT (
    SELECT manuscript_id FROM layers WHERE id = NEW.layer_id
  );
END;

CREATE TRIGGER units_parent_same_manuscript_update
BEFORE UPDATE OF parent_unit_id, layer_id ON units
WHEN NEW.parent_unit_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'parent unit must belong to the same manuscript')
  WHERE (
    SELECT layers.manuscript_id
    FROM units
    JOIN layers ON layers.id = units.layer_id
    WHERE units.id = NEW.parent_unit_id
  ) IS NOT (
    SELECT manuscript_id FROM layers WHERE id = NEW.layer_id
  );
END;

CREATE TRIGGER units_same_speaker_no_overlap_insert
BEFORE INSERT ON units
WHEN NEW.start_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'same speaker intervals overlap')
  WHERE EXISTS (
    SELECT 1 FROM units
    WHERE units.layer_id = NEW.layer_id
      AND units.start_ms IS NOT NULL
      AND (
        (units.speaker_id IS NULL AND NEW.speaker_id IS NULL)
        OR units.speaker_id = NEW.speaker_id
      )
      AND units.start_ms < NEW.end_ms
      AND NEW.start_ms < units.end_ms
  );
END;

CREATE TRIGGER units_same_speaker_no_overlap_update
BEFORE UPDATE OF start_ms, end_ms, speaker_id, layer_id ON units
WHEN NEW.start_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'same speaker intervals overlap')
  WHERE EXISTS (
    SELECT 1 FROM units
    WHERE units.layer_id = NEW.layer_id
      AND units.id <> NEW.id
      AND units.start_ms IS NOT NULL
      AND (
        (units.speaker_id IS NULL AND NEW.speaker_id IS NULL)
        OR units.speaker_id = NEW.speaker_id
      )
      AND units.start_ms < NEW.end_ms
      AND NEW.start_ms < units.end_ms
  );
END;

CREATE TRIGGER units_aligned_order_insert
BEFORE INSERT ON units
WHEN NEW.start_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'timed units are out of sort order')
  WHERE EXISTS (
    SELECT 1 FROM units
    WHERE units.layer_id = NEW.layer_id
      AND units.start_ms IS NOT NULL
      AND (
        (units.sort_order < NEW.sort_order AND units.start_ms > NEW.start_ms)
        OR (units.sort_order > NEW.sort_order AND units.start_ms < NEW.start_ms)
      )
  );
END;

CREATE TRIGGER units_time_follows_sort_update
BEFORE UPDATE OF start_ms, end_ms, layer_id ON units
WHEN NEW.start_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'timed units are out of sort order')
  WHERE EXISTS (
    SELECT 1 FROM units
    WHERE units.layer_id = NEW.layer_id
      AND units.id <> NEW.id
      AND units.start_ms IS NOT NULL
      AND (
        (units.sort_order < NEW.sort_order AND units.start_ms > NEW.start_ms)
        OR (units.sort_order > NEW.sort_order AND units.start_ms < NEW.start_ms)
      )
  );
END;

CREATE INDEX units_layer_start ON units(layer_id, start_ms);

CREATE TABLE points (
  id TEXT PRIMARY KEY,
  layer_id TEXT NOT NULL REFERENCES layers(id),
  time_ms INTEGER NOT NULL CHECK (typeof(time_ms) = 'integer' AND time_ms >= 0),
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (layer_id, time_ms)
);

CREATE TRIGGER points_layer_is_point_insert
BEFORE INSERT ON points
BEGIN
  SELECT RAISE(ABORT, 'point layer is required')
  WHERE (SELECT content_type FROM layers WHERE id = NEW.layer_id) IS NOT 'point';
END;

CREATE TRIGGER layers_point_needs_media_insert
BEFORE INSERT ON layers
WHEN NEW.content_type = 'point'
BEGIN
  SELECT RAISE(ABORT, 'point layer needs a recording')
  WHERE (SELECT a.media_id FROM manuscripts s JOIN project_assets a ON a.id=s.asset_id WHERE s.id = NEW.manuscript_id) IS NULL;
END;

CREATE TABLE layer_lane_locks (
  layer_id TEXT NOT NULL REFERENCES layers(id),
  speaker_id TEXT NOT NULL REFERENCES speakers(id),
  lane_index INTEGER NOT NULL CHECK (
    lane_index >= 0 AND lane_index = CAST(lane_index AS INTEGER)
  ),
  PRIMARY KEY (layer_id, speaker_id),
  UNIQUE (layer_id, lane_index)
);

CREATE TABLE unit_span_maps (
  operation_id TEXT NOT NULL CHECK (length(operation_id) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('split', 'merge')),
  old_id TEXT NOT NULL CHECK (length(old_id) > 0),
  new_id TEXT NOT NULL CHECK (length(new_id) > 0),
  created_at TEXT NOT NULL,
  PRIMARY KEY (operation_id, old_id, new_id)
);

CREATE TABLE unit_texts (
  form_revision INTEGER NOT NULL DEFAULT 0 CHECK (typeof(form_revision)='integer' AND form_revision BETWEEN 0 AND 9007199254740991),
  form_ranges_json TEXT NOT NULL DEFAULT '[]' CHECK (
    json_valid(form_ranges_json) AND json_type(form_ranges_json) = 'array'
    AND (role = 'transcription' OR form_ranges_json = '[]')
  ),
  ungrammatical INTEGER CHECK (
    ungrammatical IS NULL OR (role = 'transcription' AND ungrammatical IN (1, 2))
  ),
  actual_form TEXT CHECK (actual_form IS NULL OR length(trim(actual_form)) > 0),
  target_form TEXT CHECK (target_form IS NULL OR length(trim(target_form)) > 0),
  self_certainty TEXT CHECK (
    self_certainty IS NULL OR self_certainty IN ('not_understood', 'uncertain', 'certain')
  ),
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES units(id),
  layer_id TEXT NOT NULL REFERENCES layers(id),
  role TEXT NOT NULL,
  body TEXT NOT NULL,
  provenance_json TEXT CHECK (
    provenance_json IS NULL OR (
      json_valid(provenance_json) AND json_type(provenance_json) = 'object'
    )
  ),
  updated_at TEXT NOT NULL,
  UNIQUE (unit_id, layer_id, role)
);

CREATE TRIGGER unit_text_forms_insert_revision AFTER INSERT ON unit_texts
BEGIN
  UPDATE project SET form_revision = form_revision + 1;
  UPDATE unit_texts SET form_revision = (SELECT form_revision FROM project)
  WHERE id = NEW.id AND EXISTS (SELECT 1 FROM project);
END;

CREATE TRIGGER unit_text_forms_update_revision
AFTER UPDATE OF body, form_ranges_json, unit_id, layer_id, role ON unit_texts
WHEN OLD.body IS NOT NEW.body OR OLD.form_ranges_json IS NOT NEW.form_ranges_json
  OR OLD.unit_id IS NOT NEW.unit_id OR OLD.layer_id IS NOT NEW.layer_id OR OLD.role IS NOT NEW.role
BEGIN
  UPDATE project SET form_revision = form_revision + 1;
  UPDATE unit_texts SET form_revision = (SELECT form_revision FROM project)
  WHERE id = NEW.id AND EXISTS (SELECT 1 FROM project);
END;

CREATE TABLE tokens (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES units(id),
  token_index INTEGER NOT NULL CHECK (token_index >= 0),
  form_json TEXT NOT NULL CHECK (json_valid(form_json) AND json_type(form_json) = 'object'),
  gloss_json TEXT NOT NULL CHECK (json_valid(gloss_json) AND json_type(gloss_json) = 'object'),
  pos TEXT CHECK (pos IS NULL OR length(pos) > 0),
  provenance_json TEXT CHECK (
    provenance_json IS NULL OR (
      json_valid(provenance_json) AND json_type(provenance_json) = 'object'
    )
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (unit_id, token_index)
);

CREATE TABLE morphemes (
  id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL REFERENCES tokens(id),
  morpheme_index INTEGER NOT NULL CHECK (morpheme_index >= 0),
  form_json TEXT NOT NULL CHECK (json_valid(form_json) AND json_type(form_json) = 'object'),
  gloss_json TEXT NOT NULL CHECK (json_valid(gloss_json) AND json_type(gloss_json) = 'object'),
  pos TEXT CHECK (pos IS NULL OR length(pos) > 0),
  provenance_json TEXT CHECK (
    provenance_json IS NULL OR (
      json_valid(provenance_json) AND json_type(provenance_json) = 'object'
    )
  ),
  surface_parts_json TEXT NOT NULL CHECK (
    json_valid(surface_parts_json) AND json_type(surface_parts_json) = 'array'
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (token_id, morpheme_index)
);

CREATE TABLE lexemes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('entry', 'resource')),
  entry_json TEXT CHECK (
    entry_json IS NULL OR (json_valid(entry_json) AND json_type(entry_json) = 'object')
  ),
  resource_json TEXT CHECK (
    resource_json IS NULL OR (json_valid(resource_json) AND json_type(resource_json) = 'object')
  ),
  jieyu_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(jieyu_json) AND json_type(jieyu_json) = 'object'
  ),
  tags_json TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(tags_json) AND json_type(tags_json) = 'object'
  ),
  access_rights TEXT CHECK (
    access_rights IS NULL OR access_rights IN ('open', 'restricted', 'confidential')
  ),
  provenance_json TEXT CHECK (
    provenance_json IS NULL OR (
      json_valid(provenance_json) AND json_type(provenance_json) = 'object'
    )
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (kind = 'entry' AND entry_json IS NOT NULL AND resource_json IS NULL) OR
    (kind = 'resource' AND resource_json IS NOT NULL AND entry_json IS NULL)
  )
);

CREATE UNIQUE INDEX lexemes_one_resource ON lexemes(kind) WHERE kind = 'resource';

CREATE TABLE attachment_files (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL UNIQUE CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  relpath TEXT NOT NULL UNIQUE CHECK (relpath = 'attachments/objects/' || sha256),
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  kind TEXT NOT NULL CHECK (kind IN ('image', 'audio', 'document', 'other')),
  mime_type TEXT NOT NULL CHECK (length(mime_type) > 0),
  state TEXT NOT NULL CHECK (state IN ('ready', 'cleanup_pending', 'cleanup_unknown')),
  created_at TEXT NOT NULL
);

CREATE TABLE unit_text_audios (
  id TEXT PRIMARY KEY,
  unit_text_id TEXT NOT NULL REFERENCES unit_texts(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES attachment_files(id),
  position INTEGER NOT NULL CHECK (
    position >= 1 AND position <= 5 AND position = CAST(position AS INTEGER)
  ),
  UNIQUE (unit_text_id, position),
  UNIQUE (unit_text_id, file_id)
);

CREATE TRIGGER unit_text_audios_file_insert
BEFORE INSERT ON unit_text_audios
BEGIN
  SELECT RAISE(ABORT, 'audio file is missing')
  WHERE NOT EXISTS (SELECT 1 FROM attachment_files WHERE id = NEW.file_id);
  SELECT RAISE(ABORT, 'too many recordings')
  WHERE (
    SELECT COUNT(*) FROM unit_text_audios WHERE unit_text_id = NEW.unit_text_id
  ) >= 5;
END;


CREATE TABLE token_lexeme_links (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('token', 'morpheme')),
  target_id TEXT NOT NULL,
  lexeme_id TEXT NOT NULL,
  sense_id TEXT CHECK (sense_id IS NULL OR length(sense_id) > 0),
  role TEXT CHECK (role IS NULL OR role IN ('exact', 'stem', 'gloss_candidate', 'manual')),
  confidence REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  provenance_json TEXT CHECK (
    provenance_json IS NULL OR (
      json_valid(provenance_json) AND json_type(provenance_json) = 'object'
    )
  ),
  attachment TEXT NOT NULL DEFAULT 'active' CHECK (attachment IN ('active', 'detached')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX token_lexeme_links_target ON token_lexeme_links(target_type, target_id);
CREATE INDEX token_lexeme_links_lexeme ON token_lexeme_links(lexeme_id, sense_id);

CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  anchor_kind TEXT NOT NULL CHECK (anchor_kind IN (
    'project', 'manuscript', 'layer', 'unit', 'unit_text',
    'token', 'morpheme', 'analysis_node'
  )),
  project_id TEXT CHECK (project_id IS NULL OR length(project_id) > 0),
  manuscript_id TEXT CHECK (manuscript_id IS NULL OR length(manuscript_id) > 0),
  layer_id TEXT CHECK (layer_id IS NULL OR length(layer_id) > 0),
  unit_id TEXT CHECK (unit_id IS NULL OR length(unit_id) > 0),
  unit_text_id TEXT CHECK (unit_text_id IS NULL OR length(unit_text_id) > 0),
  token_id TEXT CHECK (token_id IS NULL OR length(token_id) > 0),
  morpheme_id TEXT CHECK (morpheme_id IS NULL OR length(morpheme_id) > 0),
  node_id TEXT CHECK (node_id IS NULL OR length(node_id) > 0),
  view TEXT CHECK (view IS NULL OR view IN ('timeline', 'waveform')),
  content_json TEXT NOT NULL CHECK (json_valid(content_json) AND json_type(content_json) = 'object'),
  category TEXT CHECK (category IS NULL OR category IN (
    'comment', 'question', 'todo', 'linguistic', 'fieldwork', 'correction', 'topic'
  )),
  provenance_json TEXT CHECK (
    provenance_json IS NULL OR (
      json_valid(provenance_json) AND json_type(provenance_json) = 'object'
    )
  ),
  attachment TEXT NOT NULL DEFAULT 'active' CHECK (attachment IN ('active', 'detached')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (anchor_kind = 'project'
      AND project_id IS NOT NULL
      AND manuscript_id IS NULL AND layer_id IS NULL AND unit_id IS NULL
      AND unit_text_id IS NULL AND token_id IS NULL AND morpheme_id IS NULL
      AND node_id IS NULL AND view IS NULL)
    OR (anchor_kind = 'manuscript'
      AND manuscript_id IS NOT NULL
      AND layer_id IS NULL AND unit_id IS NULL
      AND unit_text_id IS NULL AND token_id IS NULL AND morpheme_id IS NULL
      AND node_id IS NULL AND view IS NULL)
    OR (anchor_kind = 'layer'
      AND manuscript_id IS NOT NULL AND layer_id IS NOT NULL
      AND unit_id IS NULL AND unit_text_id IS NULL AND token_id IS NULL
      AND morpheme_id IS NULL AND node_id IS NULL AND view IS NULL)
    OR (anchor_kind = 'unit'
      AND manuscript_id IS NOT NULL AND unit_id IS NOT NULL
      AND layer_id IS NULL AND unit_text_id IS NULL AND token_id IS NULL
      AND morpheme_id IS NULL AND node_id IS NULL)
    OR (anchor_kind = 'unit_text'
      AND manuscript_id IS NOT NULL AND unit_id IS NOT NULL AND unit_text_id IS NOT NULL
      AND layer_id IS NULL AND token_id IS NULL AND morpheme_id IS NULL
      AND node_id IS NULL AND view IS NULL)
    OR (anchor_kind = 'token'
      AND manuscript_id IS NOT NULL AND unit_id IS NOT NULL AND token_id IS NOT NULL
      AND layer_id IS NULL AND unit_text_id IS NULL AND morpheme_id IS NULL
      AND node_id IS NULL AND view IS NULL)
    OR (anchor_kind = 'morpheme'
      AND manuscript_id IS NOT NULL AND unit_id IS NOT NULL
      AND token_id IS NOT NULL AND morpheme_id IS NOT NULL
      AND layer_id IS NULL AND unit_text_id IS NULL AND node_id IS NULL AND view IS NULL)
    OR (anchor_kind = 'analysis_node'
      AND manuscript_id IS NOT NULL AND unit_id IS NOT NULL AND node_id IS NOT NULL
      AND layer_id IS NULL AND unit_text_id IS NULL AND token_id IS NULL
      AND morpheme_id IS NULL AND view IS NULL)
  )
);

CREATE INDEX notes_unit ON notes(unit_id) WHERE unit_id IS NOT NULL;
CREATE INDEX notes_token ON notes(unit_id, token_id) WHERE token_id IS NOT NULL;
CREATE INDEX notes_morpheme ON notes(unit_id, morpheme_id) WHERE morpheme_id IS NOT NULL;
CREATE INDEX notes_node ON notes(unit_id, node_id) WHERE node_id IS NOT NULL;

CREATE TABLE analysis_candidates (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES units(id),
  kind TEXT NOT NULL CHECK (kind IN ('suggestion', 'review-snapshot')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'rejected', 'accepted', 'stored')),
  graph_json TEXT NOT NULL CHECK (json_valid(graph_json) AND json_type(graph_json) = 'object'),
  graph_fingerprint TEXT NOT NULL,
  manuscript_generation INTEGER NOT NULL CHECK (manuscript_generation >= 0),
  analysis_generation INTEGER NOT NULL CHECK (analysis_generation >= 0),
  lifecycle_generation INTEGER NOT NULL CHECK (lifecycle_generation >= 0),
  text TEXT NOT NULL,
  projection_json TEXT NOT NULL CHECK (
    json_valid(projection_json) AND json_type(projection_json) = 'object'
  ),
  links_json TEXT NOT NULL CHECK (json_valid(links_json) AND json_type(links_json) = 'array'),
  notes_json TEXT NOT NULL CHECK (json_valid(notes_json) AND json_type(notes_json) = 'array'),
  definition_revisions_json TEXT NOT NULL CHECK (
    json_valid(definition_revisions_json) AND json_type(definition_revisions_json) = 'array'
  ),
  redacted_definition_ids_json TEXT NOT NULL CHECK (
    json_valid(redacted_definition_ids_json) AND json_type(redacted_definition_ids_json) = 'array'
  ),
  actor_json TEXT CHECK (
    actor_json IS NULL OR (json_valid(actor_json) AND json_type(actor_json) = 'object')
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    (kind = 'suggestion' AND status IN ('pending', 'rejected', 'accepted')) OR
    (kind = 'review-snapshot' AND status = 'stored')
  )
);

CREATE INDEX analysis_candidates_unit ON analysis_candidates(unit_id, kind, status);

CREATE TABLE custom_field_definitions (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN (
    'project', 'manuscript', 'layer', 'unit', 'media', 'source', 'speaker', 'note',
    'conversation', 'message', 'language', 'orthography', 'orthography-bridge',
    'lexeme', 'lexeme-sense', 'analysis-node', 'analysis-relation'
  )),
  name_json TEXT NOT NULL CHECK (json_valid(name_json) AND json_type(name_json) = 'object'),
  description_json TEXT CHECK (
    description_json IS NULL OR (json_valid(description_json) AND json_type(description_json) = 'object')
  ),
  placeholder_json TEXT CHECK (
    placeholder_json IS NULL OR (json_valid(placeholder_json) AND json_type(placeholder_json) = 'object')
  ),
  help_text_json TEXT CHECK (
    help_text_json IS NULL OR (json_valid(help_text_json) AND json_type(help_text_json) = 'object')
  ),
  field_type TEXT NOT NULL CHECK (field_type IN (
    'text', 'number', 'boolean', 'select', 'multiselect', 'url', 'ref'
  )),
  required INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0, 1)),
  default_value_json TEXT CHECK (default_value_json IS NULL OR json_valid(default_value_json)),
  pattern TEXT,
  min_value REAL,
  max_value REAL,
  target_types_json TEXT CHECK (
    target_types_json IS NULL OR (
      json_valid(target_types_json) AND json_type(target_types_json) = 'array'
    )
  ),
  cardinality TEXT CHECK (cardinality IS NULL OR cardinality IN ('one', 'many')),
  min_items INTEGER CHECK (min_items IS NULL OR min_items >= 0),
  max_items INTEGER CHECK (max_items IS NULL OR max_items >= 0),
  sort_order INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (pattern IS NULL OR field_type IN ('text', 'url')),
  CHECK ((min_value IS NULL AND max_value IS NULL) OR field_type = 'number'),
  CHECK (min_value IS NULL OR max_value IS NULL OR min_value <= max_value),
  CHECK (min_items IS NULL OR max_items IS NULL OR min_items <= max_items),
  CHECK (
    (field_type = 'ref' AND target_types_json IS NOT NULL AND cardinality IS NOT NULL) OR
    (field_type <> 'ref' AND target_types_json IS NULL AND cardinality IS NULL
      AND min_items IS NULL AND max_items IS NULL)
  ),
  CHECK (cardinality IS NULL OR cardinality <> 'one' OR max_items IS NULL OR max_items <= 1),
  CHECK (cardinality IS NULL OR cardinality <> 'one' OR min_items IS NULL OR min_items <= 1)
);

CREATE TABLE custom_field_options (
  id TEXT PRIMARY KEY,
  definition_id TEXT NOT NULL REFERENCES custom_field_definitions(id),
  label_json TEXT NOT NULL CHECK (json_valid(label_json) AND json_type(label_json) = 'object'),
  sort_order INTEGER NOT NULL
);

CREATE INDEX custom_field_options_definition ON custom_field_options(definition_id, sort_order);

CREATE TABLE custom_field_values (
  definition_id TEXT NOT NULL REFERENCES custom_field_definitions(id),
  target_type TEXT NOT NULL CHECK (target_type IN (
    'project', 'manuscript', 'layer', 'unit', 'media', 'source', 'speaker', 'note',
    'conversation', 'message', 'orthography', 'orthography-bridge'
  )),
  target_id TEXT NOT NULL,
  value_json TEXT NOT NULL CHECK (json_valid(value_json)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (definition_id, target_type, target_id)
);

CREATE INDEX custom_field_values_target ON custom_field_values(target_type, target_id);

CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  media_id TEXT REFERENCES media(id) CHECK (media_id IS NULL OR length(media_id) > 0),
  label TEXT NOT NULL,
  external_id TEXT NOT NULL,
  field_revisions_json TEXT NOT NULL DEFAULT '{"label":0,"externalId":0}' CHECK (
    json_valid(field_revisions_json) AND json_type(field_revisions_json) = 'object'
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE diagnostic_deliveries (
  origin_project_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  event_seq INTEGER NOT NULL CHECK (event_seq >= 0),
  payload_hash TEXT NOT NULL,
  input_fingerprint TEXT NOT NULL,
  summary_json TEXT NOT NULL CHECK (
    json_valid(summary_json) AND json_type(summary_json) = 'object'
  ),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed')),
  PRIMARY KEY (origin_project_id, operation_id, event_seq)
);

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(title) > 0),
  mode TEXT CHECK (mode IS NULL OR mode IN ('assistant', 'analysis', 'review')),
  provider_id TEXT CHECK (provider_id IS NULL OR length(provider_id) > 0),
  model TEXT CHECK (model IS NULL OR length(model) > 0),
  archived INTEGER CHECK (archived IS NULL OR archived IN (0, 1)),
  cleared_at TEXT CHECK (cleared_at IS NULL OR length(cleared_at) > 0),
  field_revisions_json TEXT NOT NULL DEFAULT '{"title":0,"mode":0,"providerId":0,"model":0,"archived":0,"clearedAt":0}' CHECK (
    json_valid(field_revisions_json) AND json_type(field_revisions_json) = 'object'
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE bibliography (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(title) > 0),
  authors_json TEXT CHECK (
    authors_json IS NULL OR (json_valid(authors_json) AND json_type(authors_json) = 'array')
  ),
  year INTEGER,
  publisher TEXT CHECK (publisher IS NULL OR length(publisher) > 0),
  doi TEXT CHECK (doi IS NULL OR length(doi) > 0),
  url TEXT CHECK (url IS NULL OR length(url) > 0),
  citation_key TEXT CHECK (citation_key IS NULL OR length(citation_key) > 0),
  source_type TEXT CHECK (
    source_type IS NULL OR source_type IN ('book', 'article', 'thesis', 'fieldnotes', 'grammar', 'other')
  ),
  notes_json TEXT CHECK (
    notes_json IS NULL OR (json_valid(notes_json) AND json_type(notes_json) = 'object')
  ),
  access_rights TEXT CHECK (
    access_rights IS NULL OR access_rights IN ('open', 'restricted', 'confidential')
  ),
  field_revisions_json TEXT NOT NULL DEFAULT '{"title":0,"authors":0,"year":0,"publisher":0,"doi":0,"url":0,"citationKey":0,"sourceType":0,"notes":0,"accessRights":0}' CHECK (
    json_valid(field_revisions_json) AND json_type(field_revisions_json) = 'object'
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  role TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant', 'tool')),
  body TEXT NOT NULL CHECK (length(body) > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE model_runs (
  id TEXT PRIMARY KEY,
  manuscript_id TEXT NOT NULL REFERENCES manuscripts(id),
  media_id TEXT NOT NULL REFERENCES media(id),
  layer_id TEXT NOT NULL REFERENCES layers(id),
  lifecycle_generation INTEGER NOT NULL CHECK (lifecycle_generation >= 0),
  model_id TEXT NOT NULL CHECK (length(model_id) > 0),
  model_version TEXT NOT NULL CHECK (length(model_version) > 0),
  manifest_sha256 TEXT NOT NULL CHECK (length(manifest_sha256) > 0),
  capability TEXT NOT NULL CHECK (capability = 'transcribe'),
  params_json TEXT NOT NULL CHECK (json_valid(params_json) AND json_type(params_json) = 'object'),
  range_start_ms INTEGER NOT NULL,
  range_end_ms INTEGER NOT NULL CHECK (
    typeof(range_start_ms) = 'integer' AND typeof(range_end_ms) = 'integer'
    AND range_end_ms >= range_start_ms
  ),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('running', 'ok', 'error', 'cancelled', 'interrupted')),
  error_code TEXT CHECK (error_code IS NULL OR length(error_code) > 0),
  chunk_count INTEGER NOT NULL DEFAULT 0 CHECK (chunk_count >= 0),
  accepted_count INTEGER NOT NULL DEFAULT 0 CHECK (accepted_count >= 0),
  rejected_count INTEGER NOT NULL DEFAULT 0 CHECK (rejected_count >= 0),
  pending_count INTEGER NOT NULL DEFAULT 0 CHECK (pending_count >= 0),
  abandoned_count INTEGER NOT NULL DEFAULT 0 CHECK (abandoned_count >= 0),
  CHECK (
    (status = 'running' AND finished_at IS NULL) OR
    (status <> 'running' AND finished_at IS NOT NULL)
  ),
  CHECK (
    (status = 'error' AND error_code IS NOT NULL) OR
    (status <> 'error' AND error_code IS NULL)
  )
);

CREATE TABLE transcription_acceptances (
  id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL UNIQUE,
  run_id TEXT NOT NULL REFERENCES model_runs(id),
  candidate_id TEXT NOT NULL CHECK (length(candidate_id) > 0),
  unit_id TEXT NOT NULL REFERENCES units(id),
  created_at TEXT NOT NULL,
  UNIQUE (run_id, candidate_id)
);

CREATE TABLE reception_batches (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES units(id),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('manual', 'import', 'accept')),
  created_at TEXT NOT NULL
);

CREATE TABLE local_id_map (
  batch_id TEXT NOT NULL REFERENCES reception_batches(id),
  scope TEXT NOT NULL CHECK (scope IN ('node', 'relation', 'note')),
  local_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  PRIMARY KEY (batch_id, scope, local_id)
);

CREATE TRIGGER project_title_nonempty_insert BEFORE INSERT ON project
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER project_title_nonempty_update BEFORE UPDATE OF title_json ON project
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER fieldwork_manuscript_title_insert BEFORE INSERT ON manuscripts
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;
CREATE TRIGGER fieldwork_manuscript_title_update BEFORE UPDATE OF title_json ON manuscripts
BEGIN
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    CASE WHEN json_valid(NEW.title_json) THEN json_type(NEW.title_json)<>'object' ELSE 1 END;
  SELECT RAISE(ABORT,'fieldwork title is invalid') WHERE
    (SELECT count(*) FROM json_each(NEW.title_json))<>1 OR
    json_type(NEW.title_json,'$.und') IS NOT 'text' OR length(trim(json_extract(NEW.title_json,'$.und')))=0 OR
    instr(json_extract(NEW.title_json,'$.und'),char(0))>0;
END;

-- ponytail: one trigger per content table. A check in every writer gets missed.
CREATE TRIGGER manuscripts_reject_update_when_deleted
BEFORE UPDATE OF title_json, description, asset_id, export_timeline_mode, tier_roles_json, generation
ON manuscripts
WHEN OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER layers_reject_deleted_manuscript_insert
BEFORE INSERT ON layers
WHEN EXISTS (
  SELECT 1 FROM manuscripts
  WHERE manuscripts.id = NEW.manuscript_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER layers_reject_deleted_manuscript_update
BEFORE UPDATE ON layers
WHEN EXISTS (
  SELECT 1 FROM manuscripts
  WHERE manuscripts.id = NEW.manuscript_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER units_reject_deleted_manuscript_insert
BEFORE INSERT ON units
WHEN EXISTS (
  SELECT 1 FROM layers
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE layers.id = NEW.layer_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER units_reject_deleted_manuscript_update
BEFORE UPDATE ON units
WHEN EXISTS (
  SELECT 1 FROM layers
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE layers.id = NEW.layer_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER unit_texts_reject_deleted_manuscript_insert
BEFORE INSERT ON unit_texts
WHEN EXISTS (
  SELECT 1 FROM units
  JOIN layers AS source_layer ON source_layer.id = units.layer_id
  JOIN manuscripts AS source_manuscript ON source_manuscript.id = source_layer.manuscript_id
  JOIN layers AS text_layer ON text_layer.id = NEW.layer_id
  JOIN manuscripts AS text_manuscript ON text_manuscript.id = text_layer.manuscript_id
  WHERE units.id = NEW.unit_id
    AND (
      source_manuscript.deleted_at IS NOT NULL
      OR text_manuscript.deleted_at IS NOT NULL
    )
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER unit_texts_reject_deleted_manuscript_update
BEFORE UPDATE ON unit_texts
WHEN EXISTS (
  SELECT 1 FROM units
  JOIN layers AS source_layer ON source_layer.id = units.layer_id
  JOIN manuscripts AS source_manuscript ON source_manuscript.id = source_layer.manuscript_id
  JOIN layers AS text_layer ON text_layer.id = NEW.layer_id
  JOIN manuscripts AS text_manuscript ON text_manuscript.id = text_layer.manuscript_id
  WHERE units.id = NEW.unit_id
    AND (
      source_manuscript.deleted_at IS NOT NULL
      OR text_manuscript.deleted_at IS NOT NULL
    )
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER unit_texts_validate_layer_insert
BEFORE INSERT ON unit_texts
WHEN NOT EXISTS (
  SELECT 1
  FROM units
  JOIN layers AS source_layer ON source_layer.id = units.layer_id
  JOIN layers AS text_layer ON text_layer.id = NEW.layer_id
  WHERE units.id = NEW.unit_id
    AND source_layer.manuscript_id = text_layer.manuscript_id
    AND (
      units.layer_id = NEW.layer_id
      OR EXISTS (
        SELECT 1 FROM layer_links
        WHERE layer_links.layer_id = NEW.layer_id
          AND layer_links.host_layer_id = units.layer_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'unit text layer is not linked to its unit');
END;

CREATE TRIGGER unit_texts_validate_layer_update
BEFORE UPDATE OF unit_id, layer_id ON unit_texts
WHEN NOT EXISTS (
  SELECT 1
  FROM units
  JOIN layers AS source_layer ON source_layer.id = units.layer_id
  JOIN layers AS text_layer ON text_layer.id = NEW.layer_id
  WHERE units.id = NEW.unit_id
    AND source_layer.manuscript_id = text_layer.manuscript_id
    AND (
      units.layer_id = NEW.layer_id
      OR EXISTS (
        SELECT 1 FROM layer_links
        WHERE layer_links.layer_id = NEW.layer_id
          AND layer_links.host_layer_id = units.layer_id
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'unit text layer is not linked to its unit');
END;

CREATE TRIGGER layer_links_validate_insert
BEFORE INSERT ON layer_links
WHEN NOT EXISTS (
  SELECT 1 FROM layers AS target
  JOIN layers AS host ON host.id = NEW.host_layer_id
  WHERE target.id = NEW.layer_id
    AND target.manuscript_id = NEW.manuscript_id
    AND host.manuscript_id = NEW.manuscript_id
    AND host.content_type = 'transcription'
)
BEGIN
  SELECT RAISE(ABORT, 'layer link host is not a transcription layer');
END;

CREATE TRIGGER layer_links_validate_update
BEFORE UPDATE OF layer_id, host_layer_id, manuscript_id ON layer_links
WHEN NOT EXISTS (
  SELECT 1 FROM layers AS target
  JOIN layers AS host ON host.id = NEW.host_layer_id
  WHERE target.id = NEW.layer_id
    AND target.manuscript_id = NEW.manuscript_id
    AND host.manuscript_id = NEW.manuscript_id
    AND host.content_type = 'transcription'
)
BEGIN
  SELECT RAISE(ABORT, 'layer link host is not a transcription layer');
END;

CREATE TRIGGER notes_reject_deleted_manuscript_insert
BEFORE INSERT ON notes
WHEN NEW.manuscript_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM manuscripts
  WHERE manuscripts.id = NEW.manuscript_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER notes_reject_deleted_manuscript_update
BEFORE UPDATE ON notes
WHEN NEW.manuscript_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM manuscripts
  WHERE manuscripts.id = NEW.manuscript_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER model_runs_reject_deleted_manuscript_insert
BEFORE INSERT ON model_runs
WHEN EXISTS (
  SELECT 1 FROM manuscripts
  WHERE manuscripts.id = NEW.manuscript_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER model_runs_reject_deleted_manuscript_update
BEFORE UPDATE ON model_runs
WHEN EXISTS (
  SELECT 1 FROM manuscripts
  WHERE manuscripts.id = NEW.manuscript_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER tokens_reject_deleted_manuscript_insert
BEFORE INSERT ON tokens
WHEN EXISTS (
  SELECT 1 FROM units
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE units.id = NEW.unit_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER tokens_reject_deleted_manuscript_update
BEFORE UPDATE ON tokens
WHEN EXISTS (
  SELECT 1 FROM units
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE units.id = NEW.unit_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER morphemes_reject_deleted_manuscript_insert
BEFORE INSERT ON morphemes
WHEN EXISTS (
  SELECT 1 FROM tokens
  JOIN units ON units.id = tokens.unit_id
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE tokens.id = NEW.token_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER morphemes_reject_deleted_manuscript_update
BEFORE UPDATE ON morphemes
WHEN EXISTS (
  SELECT 1 FROM tokens
  JOIN units ON units.id = tokens.unit_id
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE tokens.id = NEW.token_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER analysis_candidates_reject_deleted_manuscript_insert
BEFORE INSERT ON analysis_candidates
WHEN EXISTS (
  SELECT 1 FROM units
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE units.id = NEW.unit_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER analysis_candidates_reject_deleted_manuscript_update
BEFORE UPDATE ON analysis_candidates
WHEN EXISTS (
  SELECT 1 FROM units
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE units.id = NEW.unit_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER custom_field_values_reject_deleted_manuscript_insert
BEFORE INSERT ON custom_field_values
WHEN (
  NEW.target_type = 'manuscript' AND EXISTS (
    SELECT 1 FROM manuscripts WHERE id = NEW.target_id AND deleted_at IS NOT NULL
  )
) OR (
  NEW.target_type = 'layer' AND EXISTS (
    SELECT 1 FROM layers
    JOIN manuscripts ON manuscripts.id = layers.manuscript_id
    WHERE layers.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
) OR (
  NEW.target_type = 'unit' AND EXISTS (
    SELECT 1 FROM units
    JOIN layers ON layers.id = units.layer_id
    JOIN manuscripts ON manuscripts.id = layers.manuscript_id
    WHERE units.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
) OR (
  NEW.target_type = 'note' AND EXISTS (
    SELECT 1 FROM notes
    JOIN manuscripts ON manuscripts.id = notes.manuscript_id
    WHERE notes.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER custom_field_values_reject_deleted_manuscript_update
BEFORE UPDATE ON custom_field_values
WHEN (
  NEW.target_type = 'manuscript' AND EXISTS (
    SELECT 1 FROM manuscripts WHERE id = NEW.target_id AND deleted_at IS NOT NULL
  )
) OR (
  NEW.target_type = 'layer' AND EXISTS (
    SELECT 1 FROM layers
    JOIN manuscripts ON manuscripts.id = layers.manuscript_id
    WHERE layers.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
) OR (
  NEW.target_type = 'unit' AND EXISTS (
    SELECT 1 FROM units
    JOIN layers ON layers.id = units.layer_id
    JOIN manuscripts ON manuscripts.id = layers.manuscript_id
    WHERE units.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
) OR (
  NEW.target_type = 'note' AND EXISTS (
    SELECT 1 FROM notes
    JOIN manuscripts ON manuscripts.id = notes.manuscript_id
    WHERE notes.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER token_lexeme_links_reject_deleted_manuscript_insert
BEFORE INSERT ON token_lexeme_links
WHEN (
  NEW.target_type = 'token' AND EXISTS (
    SELECT 1 FROM tokens
    JOIN units ON units.id = tokens.unit_id
    JOIN layers ON layers.id = units.layer_id
    JOIN manuscripts ON manuscripts.id = layers.manuscript_id
    WHERE tokens.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
) OR (
  NEW.target_type = 'morpheme' AND EXISTS (
    SELECT 1 FROM morphemes
    JOIN tokens ON tokens.id = morphemes.token_id
    JOIN units ON units.id = tokens.unit_id
    JOIN layers ON layers.id = units.layer_id
    JOIN manuscripts ON manuscripts.id = layers.manuscript_id
    WHERE morphemes.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER token_lexeme_links_reject_deleted_manuscript_update
BEFORE UPDATE ON token_lexeme_links
WHEN (
  NEW.target_type = 'token' AND EXISTS (
    SELECT 1 FROM tokens
    JOIN units ON units.id = tokens.unit_id
    JOIN layers ON layers.id = units.layer_id
    JOIN manuscripts ON manuscripts.id = layers.manuscript_id
    WHERE tokens.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
) OR (
  NEW.target_type = 'morpheme' AND EXISTS (
    SELECT 1 FROM morphemes
    JOIN tokens ON tokens.id = morphemes.token_id
    JOIN units ON units.id = tokens.unit_id
    JOIN layers ON layers.id = units.layer_id
    JOIN manuscripts ON manuscripts.id = layers.manuscript_id
    WHERE morphemes.id = NEW.target_id AND manuscripts.deleted_at IS NOT NULL
  )
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER transcription_acceptances_reject_deleted_manuscript_insert
BEFORE INSERT ON transcription_acceptances
WHEN EXISTS (
  SELECT 1 FROM units
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE units.id = NEW.unit_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TRIGGER reception_batches_reject_deleted_manuscript_insert
BEFORE INSERT ON reception_batches
WHEN EXISTS (
  SELECT 1 FROM units
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE units.id = NEW.unit_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE TABLE text_save_receipts (
  operation_id TEXT PRIMARY KEY CHECK (length(operation_id) > 0),
  digest TEXT NOT NULL CHECK (length(digest) = 64),
  unit_id TEXT NOT NULL REFERENCES units(id),
  layer_id TEXT NOT NULL REFERENCES layers(id),
  committed_at TEXT NOT NULL
);

CREATE INDEX text_save_receipts_unit_layer ON text_save_receipts(unit_id, layer_id);

CREATE TABLE unit_text_drafts (
  base_text_id TEXT NOT NULL CHECK(length(trim(base_text_id))>0),
  base_form_revision INTEGER NOT NULL CHECK(typeof(base_form_revision)='integer' AND base_form_revision BETWEEN 0 AND 9007199254740991),
  base_layer_language_basis TEXT NOT NULL CHECK(length(base_layer_language_basis)=64 AND base_layer_language_basis NOT GLOB '*[^0-9a-f]*'),
  base_role TEXT NOT NULL CHECK(length(trim(base_role))>0),
  basis_needs_review INTEGER NOT NULL DEFAULT 0 CHECK(basis_needs_review IN (0,1)),
  unit_id TEXT NOT NULL REFERENCES units(id),
  layer_id TEXT NOT NULL REFERENCES layers(id),
  raw_input TEXT NOT NULL,
  base_body TEXT NOT NULL,
  provenance_json TEXT CHECK (
    provenance_json IS NULL OR (
      json_valid(provenance_json) AND json_type(provenance_json) = 'object'
    )
  ),
  updated_at TEXT NOT NULL,
  CHECK (raw_input <> base_body),
  PRIMARY KEY (unit_id, layer_id)
);

CREATE TABLE unit_time_drafts (
  unit_id TEXT NOT NULL REFERENCES units(id),
  edge TEXT NOT NULL CHECK (edge IN ('start', 'end')),
  raw_input TEXT NOT NULL,
  base_ms INTEGER NOT NULL CHECK (typeof(base_ms) = 'integer' AND base_ms >= 0),
  issue TEXT CHECK (issue IS NULL OR length(issue) > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (unit_id, edge)
);

CREATE TABLE edit_receipts (
  operation_id TEXT PRIMARY KEY NOT NULL CHECK (length(operation_id) > 0),
  kind TEXT NOT NULL CHECK (length(kind) > 0),
  digest TEXT NOT NULL CHECK (length(digest) = 64),
  project_id TEXT NOT NULL REFERENCES project(id),
  manuscript_id TEXT CHECK (manuscript_id IS NULL OR length(manuscript_id) > 0),
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  committed_at TEXT NOT NULL
);

CREATE TRIGGER local_id_map_reject_deleted_manuscript_insert
BEFORE INSERT ON local_id_map
WHEN EXISTS (
  SELECT 1 FROM reception_batches
  JOIN units ON units.id = reception_batches.unit_id
  JOIN layers ON layers.id = units.layer_id
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  WHERE reception_batches.id = NEW.batch_id AND manuscripts.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'manuscript is deleted');
END;

CREATE UNIQUE INDEX orthographies_id_language ON orthographies (id, language_id);

CREATE TABLE project_languages (
  project_id TEXT NOT NULL REFERENCES project(id),
  role TEXT NOT NULL CHECK (role IN ('object', 'working')),
  language_id TEXT NOT NULL REFERENCES languages(id),
  orthography_id TEXT,
  sort_order INTEGER NOT NULL CHECK (
    typeof(sort_order) = 'integer' AND sort_order BETWEEN 0 AND 9007199254740991
  ),
  PRIMARY KEY (project_id, role, language_id),
  UNIQUE (project_id, role, sort_order),
  FOREIGN KEY (orthography_id, language_id) REFERENCES orthographies (id, language_id)
);

CREATE INDEX project_languages_language ON project_languages (language_id);

CREATE INDEX project_languages_orthography ON project_languages (orthography_id, language_id);

CREATE TABLE project_language_display (
  project_id TEXT NOT NULL REFERENCES project(id),
  language_id TEXT NOT NULL REFERENCES languages(id),
  display_mode TEXT NOT NULL CHECK (display_mode IN ('root', 'path', 'custom')),
  custom_value TEXT CHECK (
    (display_mode = 'custom') = (custom_value IS NOT NULL)
    AND (custom_value IS NULL OR length(trim(custom_value)) > 0)
  ),
  PRIMARY KEY (project_id, language_id)
);

CREATE INDEX project_language_display_language ON project_language_display (language_id);

CREATE TABLE manuscript_languages (
  manuscript_id TEXT NOT NULL REFERENCES manuscripts(id),
  role TEXT NOT NULL CHECK (role IN ('object', 'working')),
  language_id TEXT NOT NULL REFERENCES languages(id),
  orthography_id TEXT,
  sort_order INTEGER NOT NULL CHECK (
    typeof(sort_order) = 'integer' AND sort_order BETWEEN 0 AND 9007199254740991
  ),
  PRIMARY KEY (manuscript_id, role, language_id),
  UNIQUE (manuscript_id, role, sort_order),
  FOREIGN KEY (orthography_id, language_id) REFERENCES orthographies (id, language_id)
);

CREATE INDEX manuscript_languages_language ON manuscript_languages (language_id);

CREATE INDEX manuscript_languages_orthography ON manuscript_languages (orthography_id, language_id);

CREATE TABLE layer_languages (
  layer_id TEXT NOT NULL REFERENCES layers(id),
  language_id TEXT NOT NULL REFERENCES languages(id),
  orthography_id TEXT,
  sort_order INTEGER NOT NULL CHECK (
    typeof(sort_order) = 'integer' AND sort_order BETWEEN 0 AND 9007199254740991
  ),
  PRIMARY KEY (layer_id, language_id),
  UNIQUE (layer_id, sort_order),
  FOREIGN KEY (orthography_id, language_id) REFERENCES orthographies (id, language_id)
);

CREATE INDEX layer_languages_language ON layer_languages (language_id);

CREATE INDEX layer_languages_orthography ON layer_languages (orthography_id, language_id);

CREATE INDEX edit_receipts_scope ON edit_receipts (project_id, manuscript_id);

CREATE TABLE project_source_files (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
  extension TEXT NOT NULL CHECK (length(extension) BETWEEN 1 AND 16 AND extension NOT GLOB '*[^a-z0-9]*'),
  relpath TEXT NOT NULL UNIQUE CHECK (relpath = 'sources/' || sha256 || '.' || extension),
  byte_size INTEGER NOT NULL CHECK (typeof(byte_size) = 'integer' AND byte_size >= 0),
  mime_type TEXT NOT NULL CHECK (length(trim(mime_type)) > 0),
  state TEXT NOT NULL CHECK (state IN ('ready', 'cleanup_pending', 'cleanup_unknown')),
  created_at TEXT NOT NULL,
  UNIQUE (sha256, extension)
);

CREATE TABLE project_assets (
  cloud_processing TEXT NOT NULL DEFAULT 'unknown' CHECK(cloud_processing IN ('unknown','allow','deny')),
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  media_id TEXT REFERENCES media(id),
  file_id TEXT REFERENCES attachment_files(id),
  source_file_id TEXT REFERENCES project_source_files(id),
  media_qualification_status TEXT CHECK (media_qualification_status IN ('ready','ready-video-only','no-audio','unsupported-or-damaged','unknown-duration','unavailable')),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  description TEXT CHECK (description IS NULL OR length(trim(description)) > 0),
  source_text TEXT CHECK (source_text IS NULL OR length(trim(source_text)) > 0),
  license_text TEXT CHECK (license_text IS NULL OR length(trim(license_text)) > 0),
  access_text TEXT CHECK (access_text IS NULL OR length(trim(access_text)) > 0),
  sharing_allowed INTEGER NOT NULL DEFAULT 0 CHECK (typeof(sharing_allowed) = 'integer' AND sharing_allowed IN (0,1)),
  metadata_revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(metadata_revision) = 'integer' AND metadata_revision BETWEEN 0 AND 9007199254740991
  ),
  lifecycle_generation INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(lifecycle_generation) = 'integer' AND lifecycle_generation BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  retain_until TEXT,
  reminder_shown_at TEXT,
  CHECK (media_qualification_status NOT IN ('ready','ready-video-only') OR media_id IS NOT NULL),
  CHECK ((media_id IS NOT NULL) + (file_id IS NOT NULL) + (source_file_id IS NOT NULL) = 1),
  CHECK ((deleted_at IS NULL) = (retain_until IS NULL)),
  CHECK (deleted_at IS NULL OR (length(deleted_at) = 24 AND length(retain_until) = 24 AND retain_until >= deleted_at)),
  CHECK (reminder_shown_at IS NULL OR (deleted_at IS NOT NULL AND length(reminder_shown_at) = 24 AND reminder_shown_at >= deleted_at))
);

CREATE INDEX project_assets_media ON project_assets(media_id) WHERE media_id IS NOT NULL;
CREATE INDEX project_assets_file ON project_assets(file_id) WHERE file_id IS NOT NULL;
CREATE INDEX project_assets_source ON project_assets(source_file_id) WHERE source_file_id IS NOT NULL;
CREATE INDEX project_assets_listing ON project_assets(deleted_at, updated_at DESC, id);

CREATE TABLE project_asset_links (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  asset_id TEXT NOT NULL REFERENCES project_assets(id),
  manuscript_id TEXT REFERENCES manuscripts(id),
  lexeme_id TEXT REFERENCES lexemes(id),
  purpose_note TEXT CHECK (purpose_note IS NULL OR length(trim(purpose_note)) > 0),
  additional_restriction TEXT CHECK (additional_restriction IS NULL OR length(trim(additional_restriction)) > 0),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(revision) = 'integer' AND revision BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((manuscript_id IS NOT NULL) + (lexeme_id IS NOT NULL) = 1),
  CHECK (lexeme_id IS NOT NULL OR (purpose_note IS NULL AND additional_restriction IS NULL))
);

CREATE UNIQUE INDEX project_asset_links_manuscript ON project_asset_links(manuscript_id, asset_id) WHERE manuscript_id IS NOT NULL;
CREATE UNIQUE INDEX project_asset_links_lexeme ON project_asset_links(lexeme_id, asset_id) WHERE lexeme_id IS NOT NULL;
CREATE INDEX project_asset_links_asset ON project_asset_links(asset_id);
CREATE INDEX unit_text_audios_file ON unit_text_audios(file_id);
CREATE TRIGGER manuscripts_source_insert BEFORE INSERT ON manuscripts
WHEN NEW.asset_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'transcription asset is unavailable') WHERE NOT EXISTS (
    SELECT 1 FROM project_assets a JOIN media m ON m.id=a.media_id
    WHERE a.id=NEW.asset_id AND a.deleted_at IS NULL AND a.media_qualification_status IN ('ready','ready-video-only')
      AND (m.deleted_at IS NULL OR NEW.deleted_at IS NOT NULL) AND m.duration>0
  );
END;
CREATE TRIGGER manuscripts_source_update BEFORE UPDATE OF asset_id ON manuscripts
WHEN NEW.asset_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'transcription asset is unavailable') WHERE NOT EXISTS (
    SELECT 1 FROM project_assets a JOIN media m ON m.id=a.media_id
    WHERE a.id=NEW.asset_id AND a.deleted_at IS NULL AND a.media_qualification_status IN ('ready','ready-video-only')
      AND (m.deleted_at IS NULL OR NEW.deleted_at IS NOT NULL) AND m.duration>0
  ) AND NOT EXISTS (
    SELECT 1 FROM manuscript_source_alignments
    WHERE manuscript_id=OLD.id AND original_asset_id=NEW.asset_id
      AND OLD.asset_id IS NOT NEW.asset_id
  );
END;

CREATE INDEX manuscripts_asset ON manuscripts(asset_id) WHERE asset_id IS NOT NULL;
CREATE INDEX sources_media ON sources(media_id) WHERE media_id IS NOT NULL;
CREATE INDEX unit_texts_source_relpath ON unit_texts(json_extract(provenance_json, '$.relpath'));
CREATE INDEX lexemes_source_relpath ON lexemes(json_extract(provenance_json, '$.relpath'));

CREATE TRIGGER project_asset_links_active_insert
BEFORE INSERT ON project_asset_links
BEGIN
  SELECT RAISE(ABORT, 'asset is missing or deleted')
  WHERE NOT EXISTS (SELECT 1 FROM project_assets WHERE id = NEW.asset_id AND deleted_at IS NULL);
END;
CREATE TRIGGER project_asset_links_active_update
BEFORE UPDATE ON project_asset_links
BEGIN
  SELECT RAISE(ABORT, 'asset is missing or deleted')
  WHERE NOT EXISTS (SELECT 1 FROM project_assets WHERE id = NEW.asset_id AND deleted_at IS NULL);
END;
CREATE TRIGGER project_assets_delete_blocked
BEFORE UPDATE OF deleted_at ON project_assets
WHEN NEW.deleted_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'asset is still linked')
  WHERE EXISTS (SELECT 1 FROM project_asset_links WHERE asset_id = NEW.id);
END;

CREATE UNIQUE INDEX unit_texts_identity_layer ON unit_texts(id, layer_id);
CREATE TABLE unit_text_language_ranges (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id)) > 0),
  text_id TEXT NOT NULL,
  layer_id TEXT NOT NULL,
  start_utf16 INTEGER NOT NULL CHECK(typeof(start_utf16)='integer' AND start_utf16>=0),
  end_utf16 INTEGER NOT NULL CHECK(typeof(end_utf16)='integer' AND end_utf16>start_utf16),
  state TEXT NOT NULL CHECK(state IN ('confirmed','pending')),
  language_id TEXT,
  reason TEXT CHECK(reason IN ('boundary','replacement','grapheme','unknown-edit','merge')),
  CHECK((state='confirmed' AND language_id IS NOT NULL AND reason IS NULL)
     OR (state='pending' AND language_id IS NULL AND reason IS NOT NULL)),
  UNIQUE(id, layer_id),
  FOREIGN KEY(text_id,layer_id) REFERENCES unit_texts(id,layer_id)
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(layer_id,language_id) REFERENCES layer_languages(layer_id,language_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX text_language_ranges_text ON unit_text_language_ranges(text_id,start_utf16);
CREATE INDEX text_language_ranges_member ON unit_text_language_ranges(layer_id,language_id);
CREATE TABLE unit_text_language_evidence (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  range_id TEXT NOT NULL,
  layer_id TEXT NOT NULL,
  language_id TEXT NOT NULL,
  source_range_id TEXT,
  was_explicit INTEGER NOT NULL CHECK(was_explicit IN (0,1)),
  source_body TEXT NOT NULL,
  source_start_utf16 INTEGER NOT NULL CHECK(typeof(source_start_utf16)='integer' AND source_start_utf16>=0),
  source_end_utf16 INTEGER NOT NULL CHECK(typeof(source_end_utf16)='integer' AND source_end_utf16>source_start_utf16),
  FOREIGN KEY(range_id,layer_id) REFERENCES unit_text_language_ranges(id,layer_id)
    ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY(layer_id,language_id) REFERENCES layer_languages(layer_id,language_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX text_language_evidence_range ON unit_text_language_evidence(range_id);
CREATE INDEX text_language_evidence_member ON unit_text_language_evidence(layer_id,language_id);

CREATE TABLE fieldwork_metadata (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id))>0 AND instr(id,char(0))=0),
  asset_id TEXT NOT NULL UNIQUE REFERENCES project_assets(id) ON DELETE CASCADE,
  capture_period_json TEXT CHECK (capture_period_json IS NULL OR
    CASE WHEN json_valid(capture_period_json) THEN json_type(capture_period_json)='object' ELSE 0 END),
  location_text TEXT CHECK (location_text IS NULL OR
    (typeof(location_text)='text' AND length(trim(location_text))>0 AND instr(location_text,char(0))=0)),
  latitude REAL CHECK (latitude IS NULL OR (typeof(latitude) IN ('integer','real') AND latitude BETWEEN -90 AND 90)),
  longitude REAL CHECK (longitude IS NULL OR (typeof(longitude) IN ('integer','real') AND longitude BETWEEN -180 AND 180)),
  CHECK ((latitude IS NULL)=(longitude IS NULL))
);
CREATE TRIGGER fieldwork_owner_immutable BEFORE UPDATE OF id,asset_id ON fieldwork_metadata
WHEN NEW.id IS NOT OLD.id OR NEW.asset_id IS NOT OLD.asset_id
BEGIN SELECT RAISE(ABORT,'capture owner is immutable'); END;
CREATE TRIGGER fieldwork_revision_insert AFTER INSERT ON fieldwork_metadata
BEGIN UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=NEW.asset_id; END;
CREATE TRIGGER fieldwork_revision_delete AFTER DELETE ON fieldwork_metadata
BEGIN UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=OLD.asset_id; END;
CREATE TRIGGER fieldwork_revision_update AFTER UPDATE ON fieldwork_metadata
WHEN NEW.capture_period_json IS NOT OLD.capture_period_json OR NEW.location_text IS NOT OLD.location_text
  OR NEW.latitude IS NOT OLD.latitude OR NEW.longitude IS NOT OLD.longitude
BEGIN UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=NEW.asset_id; END;

CREATE UNIQUE INDEX bridge_active_direction ON orthography_bridges(source_orthography_id,target_orthography_id) WHERE status='active';
CREATE TRIGGER bridge_protect_layers BEFORE UPDATE OF source_orthography_id,status ON orthography_bridges
WHEN EXISTS(SELECT 1 FROM layers WHERE bridge_id=OLD.id)
 AND (NEW.source_orthography_id IS NOT OLD.source_orthography_id OR (OLD.status='active' AND NEW.status IS NULL) OR coalesce(NEW.status,'active')<>'active')
BEGIN SELECT RAISE(ABORT,'layer bridge is in use'); END;

CREATE TRIGGER language_tree_insert BEFORE INSERT ON languages
WHEN NEW.parent_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'language hierarchy cycle') WHERE EXISTS (
    WITH RECURSIVE ancestors(id) AS (
      SELECT NEW.parent_id UNION SELECT l.parent_id FROM languages l
      JOIN ancestors a ON l.id=a.id WHERE l.parent_id IS NOT NULL
    ) SELECT 1 FROM ancestors WHERE id=NEW.id
  );
END;

CREATE TRIGGER language_tree_update BEFORE UPDATE OF parent_id ON languages
WHEN NEW.parent_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'language hierarchy cycle') WHERE EXISTS (
    WITH RECURSIVE ancestors(id) AS (
      SELECT NEW.parent_id UNION SELECT l.parent_id FROM languages l
      JOIN ancestors a ON l.id=a.id WHERE l.parent_id IS NOT NULL
    ) SELECT 1 FROM ancestors WHERE id=NEW.id
  );
END;
CREATE TABLE language_distribution_places (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  language_id TEXT NOT NULL REFERENCES languages(id),
  sort_order INTEGER NOT NULL CHECK(typeof(sort_order)='integer' AND sort_order BETWEEN 0 AND 9007199254740991),
  country_code TEXT CHECK(country_code GLOB '[A-Z][A-Z]'),
  description TEXT CHECK(length(trim(description))>0),
  latitude REAL,
  longitude REAL,
  UNIQUE(language_id,sort_order),
  CHECK(country_code IS NOT NULL OR description IS NOT NULL OR latitude IS NOT NULL),
  CHECK((latitude IS NULL AND longitude IS NULL) OR
    (typeof(latitude)='real' AND typeof(longitude)='real' AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
);
CREATE TRIGGER language_place_owner BEFORE UPDATE OF id,language_id ON language_distribution_places
WHEN NEW.id IS NOT OLD.id OR NEW.language_id IS NOT OLD.language_id
BEGIN SELECT RAISE(ABORT,'place owner is immutable'); END;

CREATE TABLE language_observations (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  language_id TEXT NOT NULL REFERENCES languages(id),
  kind TEXT NOT NULL CHECK(kind IN ('population','vitality','transmission','literacy')),
  year INTEGER CHECK(year IS NULL OR (typeof(year)='integer' AND year BETWEEN 1 AND 9999)),
  source TEXT CHECK(length(trim(source))>0),
  is_preferred INTEGER NOT NULL DEFAULT 0 CHECK(is_preferred IN (0,1)),
  speaker_count_l1 INTEGER CHECK(speaker_count_l1 IS NULL OR (typeof(speaker_count_l1)='integer' AND speaker_count_l1 BETWEEN 0 AND 9007199254740991)),
  speaker_count_l2 INTEGER CHECK(speaker_count_l2 IS NULL OR (typeof(speaker_count_l2)='integer' AND speaker_count_l2 BETWEEN 0 AND 9007199254740991)),
  speaker_trend TEXT CHECK(speaker_trend IN ('growing','stable','shrinking','unknown')),
  endangerment_level TEXT CHECK(endangerment_level IN ('safe','vulnerable','definitely_endangered','severely_endangered','critically_endangered','extinct')),
  aes_status TEXT CHECK(aes_status IN ('not_endangered','threatened','shifting','moribund','nearly_extinct','extinct')),
  egids TEXT CHECK(length(trim(egids))>0),
  intergenerational_transmission TEXT CHECK(intergenerational_transmission IN ('all_ages','adults_only','elderly_only','very_few','none')),
  literacy_rate REAL CHECK(literacy_rate IS NULL OR (typeof(literacy_rate)='real' AND literacy_rate BETWEEN 0 AND 100)),
  CHECK((kind='population')=(coalesce(speaker_count_l1,speaker_count_l2,speaker_trend) IS NOT NULL)),
  CHECK((kind='vitality')=(coalesce(endangerment_level,aes_status,egids) IS NOT NULL)),
  CHECK((kind='transmission')=(intergenerational_transmission IS NOT NULL)),
  CHECK((kind='literacy')=(literacy_rate IS NOT NULL))
);
CREATE INDEX language_observation_group ON language_observations(language_id,kind,year);
CREATE UNIQUE INDEX language_preferred_year ON language_observations(language_id,kind,year)
  WHERE is_preferred=1 AND year IS NOT NULL;
CREATE UNIQUE INDEX language_preferred_undated ON language_observations(language_id,kind)
  WHERE is_preferred=1 AND year IS NULL;
CREATE TRIGGER language_observation_owner BEFORE UPDATE OF id,language_id,kind ON language_observations
WHEN NEW.id IS NOT OLD.id OR NEW.language_id IS NOT OLD.language_id OR NEW.kind IS NOT OLD.kind
BEGIN SELECT RAISE(ABORT,'observation owner is immutable'); END;

CREATE TABLE fieldwork_asset_languages (
  asset_id TEXT NOT NULL REFERENCES project_assets(id) ON DELETE CASCADE,
  language_id TEXT NOT NULL REFERENCES languages(id),
  orthography_id TEXT,
  PRIMARY KEY(asset_id,language_id),
  FOREIGN KEY(orthography_id,language_id) REFERENCES orthographies(id,language_id)
);
CREATE INDEX asset_languages_language ON fieldwork_asset_languages(language_id);
CREATE INDEX asset_languages_scheme ON fieldwork_asset_languages(orthography_id,language_id);

CREATE TABLE participant_terms (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  kind TEXT NOT NULL CHECK(kind IN ('genre','role','keyword')),
  label TEXT NOT NULL CHECK(length(trim(label))>0),
  name_key TEXT NOT NULL CHECK(length(trim(name_key))>0),
  is_builtin INTEGER NOT NULL DEFAULT 0 CHECK(is_builtin=0 OR (kind='role' AND is_builtin=1)),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991),UNIQUE(kind,name_key), UNIQUE(id,kind)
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

CREATE TABLE asset_people (
  owner_id TEXT NOT NULL REFERENCES project_assets(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE RESTRICT,
  PRIMARY KEY(owner_id,person_id)
);
CREATE TABLE asset_roles (
  owner_id TEXT NOT NULL, person_id TEXT NOT NULL, role TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'role' CHECK(kind='role'),
  FOREIGN KEY(owner_id,person_id) REFERENCES asset_people(owner_id,person_id) ON DELETE CASCADE,
  FOREIGN KEY(role,kind) REFERENCES participant_terms(id,kind) ON DELETE RESTRICT,
  PRIMARY KEY(owner_id,person_id,role)
);

CREATE TABLE manuscript_people (
  owner_id TEXT NOT NULL REFERENCES manuscripts(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE RESTRICT,
  PRIMARY KEY(owner_id,person_id)
);
CREATE TABLE manuscript_roles (
  owner_id TEXT NOT NULL, person_id TEXT NOT NULL, role TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'role' CHECK(kind='role'),
  FOREIGN KEY(owner_id,person_id) REFERENCES manuscript_people(owner_id,person_id) ON DELETE CASCADE,
  FOREIGN KEY(role,kind) REFERENCES participant_terms(id,kind) ON DELETE RESTRICT,
  PRIMARY KEY(owner_id,person_id,role)
);
CREATE TABLE unit_recipients (
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE RESTRICT,
  PRIMARY KEY(unit_id,person_id)
);
CREATE INDEX recipients_person ON unit_recipients(person_id,unit_id);

CREATE TRIGGER reject_scope_INSERT BEFORE INSERT ON units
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
CREATE TRIGGER reject_recipient_INSERT BEFORE INSERT ON unit_recipients
WHEN EXISTS(SELECT 1 FROM units WHERE id=NEW.unit_id AND
 (parent_unit_id IS NOT NULL OR audience IS NOT NULL OR speaker_id=NEW.person_id))
BEGIN SELECT RAISE(ABORT,'identity conflict'); END;

CREATE TRIGGER reject_scope_UPDATE BEFORE UPDATE OF id,layer_id,parent_unit_id,speaker_id,audience ON units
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
CREATE TRIGGER reject_recipient_UPDATE BEFORE UPDATE ON unit_recipients
WHEN EXISTS(SELECT 1 FROM units WHERE id=NEW.unit_id AND
 (parent_unit_id IS NOT NULL OR audience IS NOT NULL OR speaker_id=NEW.person_id))
BEGIN SELECT RAISE(ABORT,'identity conflict'); END;
CREATE TABLE person_serials (
  serial INTEGER NOT NULL PRIMARY KEY CHECK(serial BETWEEN 1 AND 9007199254740991),
  automatic INTEGER NOT NULL CHECK(automatic IN (0,1))
) WITHOUT ROWID;

CREATE TRIGGER check_person_revisions_0 BEFORE INSERT ON speakers
WHEN json_type(NEW.field_revisions_json)<>'object' OR EXISTS(
  SELECT 1 FROM json_each(NEW.field_revisions_json)
  GROUP BY key HAVING count(*)<>1 OR key NOT IN ('code','name','pseudonym','gender','birthDate','dialect','accent','origin','birthplace','raisedIn','residence','residenceYears','ethnicity','occupation','education','educationOther','schoolYears','communityRole','backgroundNote','institution','department','position','phone','email','otherContact','address','consentStatus','consentDate','consentMethod','consentNote','consentConditions','accessRights','notes')
    OR type<>'integer' OR value NOT BETWEEN 0 AND 9007199254740991)
BEGIN SELECT RAISE(ABORT,'invalid profile revisions'); END;
CREATE TRIGGER check_person_revisions_1 BEFORE UPDATE OF field_revisions_json ON speakers
WHEN json_type(NEW.field_revisions_json)<>'object' OR EXISTS(
  SELECT 1 FROM json_each(NEW.field_revisions_json)
  GROUP BY key HAVING count(*)<>1 OR key NOT IN ('code','name','pseudonym','gender','birthDate','dialect','accent','origin','birthplace','raisedIn','residence','residenceYears','ethnicity','occupation','education','educationOther','schoolYears','communityRole','backgroundNote','institution','department','position','phone','email','otherContact','address','consentStatus','consentDate','consentMethod','consentNote','consentConditions','accessRights','notes')
    OR type<>'integer' OR value NOT BETWEEN 0 AND 9007199254740991)
BEGIN SELECT RAISE(ABORT,'invalid profile revisions'); END;
CREATE TABLE person_languages (
  person_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE CASCADE, id TEXT NOT NULL,
  language_id TEXT REFERENCES languages(id), external_label TEXT CHECK(length(trim(external_label))>0),
  relationship TEXT, from_childhood INTEGER NOT NULL DEFAULT 0 CHECK(from_childhood IN (0,1)),
  acquired_age REAL CHECK(acquired_age IS NULL OR
  (typeof(acquired_age)='real' AND acquired_age BETWEEN 0 AND 9007199254740991 AND from_childhood=0)),
  proficiency TEXT, frequency TEXT, contexts TEXT, listening TEXT, speaking TEXT, reading TEXT, writing TEXT,
  CHECK((language_id IS NULL)<>(external_label IS NULL)), PRIMARY KEY(person_id,id), UNIQUE(person_id,language_id)
);
CREATE INDEX person_languages_reverse ON person_languages(language_id,person_id);
CREATE TABLE speaker_consent_evidence (
 speaker_id TEXT NOT NULL REFERENCES speakers(id),asset_id TEXT NOT NULL REFERENCES project_assets(id),
 original_sha256 TEXT NOT NULL CHECK(length(original_sha256)=64 AND original_sha256 NOT GLOB '*[^0-9a-f]*'),
 start_ms INTEGER,end_ms INTEGER,
 CHECK((start_ms IS NULL AND end_ms IS NULL) OR
 (typeof(start_ms)='integer' AND typeof(end_ms)='integer' AND start_ms>=0 AND end_ms>start_ms AND end_ms<=9007199254740991)),
 PRIMARY KEY(speaker_id,asset_id)
);
CREATE INDEX evidence_reverse ON speaker_consent_evidence(asset_id,speaker_id);
CREATE TRIGGER protect_evidence BEFORE UPDATE OF deleted_at,media_id,file_id,source_file_id ON project_assets
WHEN EXISTS(SELECT 1 FROM speaker_consent_evidence WHERE asset_id=OLD.id)
AND (NEW.deleted_at IS NOT NULL OR NEW.media_id IS NOT OLD.media_id OR NEW.file_id IS NOT OLD.file_id OR NEW.source_file_id IS NOT OLD.source_file_id)
BEGIN SELECT RAISE(ABORT,'evidence in use'); END;
CREATE TRIGGER protect_proof_media BEFORE UPDATE OF sha256,relpath,duration,deleted_at ON media
 WHEN (NEW.sha256 IS NOT OLD.sha256 OR NEW.relpath IS NOT OLD.relpath OR NEW.duration IS NOT OLD.duration OR NEW.deleted_at IS NOT OLD.deleted_at)
 AND EXISTS(SELECT 1 FROM project_assets a JOIN speaker_consent_evidence e ON a.id=e.asset_id WHERE a.media_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'proof source in use'); END;
CREATE TRIGGER protect_proof_attachment_files BEFORE UPDATE OF sha256,relpath,byte_size,state ON attachment_files
 WHEN (NEW.sha256 IS NOT OLD.sha256 OR NEW.relpath IS NOT OLD.relpath OR NEW.byte_size IS NOT OLD.byte_size OR NEW.state IS NOT OLD.state)
 AND EXISTS(SELECT 1 FROM project_assets a JOIN speaker_consent_evidence e ON a.id=e.asset_id WHERE a.file_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'proof source in use'); END;
CREATE TRIGGER protect_proof_project_source_files BEFORE UPDATE OF sha256,relpath,byte_size,state ON project_source_files
 WHEN (NEW.sha256 IS NOT OLD.sha256 OR NEW.relpath IS NOT OLD.relpath OR NEW.byte_size IS NOT OLD.byte_size OR NEW.state IS NOT OLD.state)
 AND EXISTS(SELECT 1 FROM project_assets a JOIN speaker_consent_evidence e ON a.id=e.asset_id WHERE a.source_file_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'proof source in use'); END;
CREATE TRIGGER protect_proof_cleanup_INSERT BEFORE INSERT ON media_cleanups
 WHEN NEW.state IN ('intent','unknown') AND EXISTS(SELECT 1 FROM project_assets a JOIN speaker_consent_evidence e
 ON a.id=e.asset_id WHERE a.media_id=NEW.media_id)
 BEGIN SELECT RAISE(ABORT,'proof source in use'); END;
CREATE TRIGGER protect_proof_cleanup_UPDATE BEFORE UPDATE ON media_cleanups
 WHEN NEW.state IN ('intent','unknown') AND EXISTS(SELECT 1 FROM project_assets a JOIN speaker_consent_evidence e
 ON a.id=e.asset_id WHERE a.media_id=NEW.media_id)
 BEGIN SELECT RAISE(ABORT,'proof source in use'); END;
CREATE TABLE asset_sensitivity (
 asset_id TEXT NOT NULL REFERENCES project_assets(id) ON DELETE CASCADE,
 category TEXT NOT NULL CHECK(category IN ('consent','identity','confidential-agreement')),
 PRIMARY KEY(asset_id,category)
);
CREATE TRIGGER keep_consent_category BEFORE DELETE ON asset_sensitivity
WHEN OLD.category='consent' AND EXISTS(SELECT 1 FROM speaker_consent_evidence e WHERE e.asset_id=OLD.asset_id)
BEGIN SELECT RAISE(ABORT,'evidence in use'); END;
CREATE TRIGGER keep_consent_binding BEFORE UPDATE OF category,asset_id ON asset_sensitivity
WHEN OLD.category='consent' AND (NEW.category<>OLD.category OR NEW.asset_id<>OLD.asset_id)
AND EXISTS(SELECT 1 FROM speaker_consent_evidence e WHERE e.asset_id=OLD.asset_id)
BEGIN SELECT RAISE(ABORT,'evidence in use'); END;
CREATE INDEX evidence_original ON speaker_consent_evidence(original_sha256);
CREATE INDEX project_roles_term ON project_roles(role,person_id);
CREATE TRIGGER term_identity BEFORE UPDATE OF id,kind,is_builtin ON participant_terms
BEGIN SELECT RAISE(ABORT,'term identity'); END;

CREATE TABLE asset_terms (
 owner_id TEXT NOT NULL REFERENCES project_assets(id) ON DELETE CASCADE,
 term_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('genre','keyword')),
 FOREIGN KEY(term_id,kind) REFERENCES participant_terms(id,kind), PRIMARY KEY(owner_id,term_id)
);
CREATE INDEX asset_terms_reverse ON asset_terms(term_id,owner_id);
CREATE INDEX asset_people_reverse ON asset_people(person_id,owner_id);
CREATE INDEX asset_roles_term ON asset_roles(role,owner_id,person_id);

CREATE TABLE manuscript_terms (
 owner_id TEXT NOT NULL REFERENCES manuscripts(id) ON DELETE CASCADE,
 term_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('genre','keyword')),
 FOREIGN KEY(term_id,kind) REFERENCES participant_terms(id,kind), PRIMARY KEY(owner_id,term_id)
);
CREATE INDEX manuscript_terms_reverse ON manuscript_terms(term_id,owner_id);
CREATE INDEX manuscript_people_reverse ON manuscript_people(person_id,owner_id);
CREATE INDEX manuscript_roles_term ON manuscript_roles(role,owner_id,person_id);
${NAMING_PRESET_SQL}
`;
