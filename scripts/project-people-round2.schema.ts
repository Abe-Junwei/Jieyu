// Synthetic CREATE statements only. No ALTER, migration, or release version.
import { ddl } from './project-people.probe';
import { issueDigest } from './project-people-serials.probe';

// The P4 trial adds proof-source guards. Earlier trial files must not open under this schema.
export const trialVersion = 0x50524f34;
const fields = [
  'code',
  'name',
  'pseudonym',
  'gender',
  'birthYear',
  'birthDate',
  'dialect',
  'accent',
  'origin',
  'birthplace',
  'raisedIn',
  'residence',
  'residenceYears',
  'ethnicity',
  'occupation',
  'education',
  'educationOther',
  'schoolYears',
  'communityRole',
  'backgroundNote',
  'institution',
  'department',
  'position',
  'phone',
  'email',
  'otherContact',
  'address',
  'consentStatus',
  'consentDate',
  'consentMethod',
  'consentNote',
  'consentConditions',
  'accessRights',
  'notes',
];
export const invalidRevisions = (
  row: string,
) => `json_type(${row}.field_revisions_json)<>'object' OR EXISTS(
  SELECT 1 FROM json_each(${row}.field_revisions_json)
  GROUP BY key HAVING count(*)<>1 OR key NOT IN ('${fields.join("','")}')
    OR type<>'integer' OR value NOT BETWEEN 0 AND 9007199254740991)`;
export const validYears = (name: string) => `(${name} IS NULL OR
  (typeof(${name})='integer' AND ${name} BETWEEN 0 AND 9007199254740991))`;
const years = (name: string) => `${name} INTEGER CHECK${validYears(name)}`;

export const counters = {
  project: ['roster_revision', 'person_high_water'],
  speakers: ['profile_revision', 'evidence_revision'],
  units: ['interlocutor_revision'],
  participant_terms: ['revision'],
};
export const validCounter = (name: string) =>
  `(typeof(${name})='integer' AND ${name} BETWEEN 0 AND 9007199254740991)`;
const revision = (name: string) => `${name} INTEGER NOT NULL DEFAULT 0 CHECK${validCounter(name)}`;
const purpose =
  "cloud_processing TEXT NOT NULL DEFAULT 'unknown' CHECK(cloud_processing IN ('unknown','allow','deny'))";
const date = (name: string) =>
  `${name} TEXT CHECK(${name} IS NULL OR (length(${name})=10 AND substr(${name},1,4) BETWEEN '0001' AND '9999' AND date(${name},'+0 days') IS ${name}))`;
const hosts = ['asset', 'manuscript'] as const;
export const trialDdl =
  ddl
    .replace(
      'CREATE TABLE project (',
      `CREATE TABLE project (
  person_serials_sha256 TEXT NOT NULL DEFAULT '${issueDigest([])}',
  ${revision('person_high_water')},${revision('roster_revision')},`,
    )
    .replace(
      'CREATE TABLE speakers (\n  id TEXT PRIMARY KEY,',
      `CREATE TABLE speakers (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
  ${revision('profile_revision')},${revision('evidence_revision')},`,
    )
    .replace(
      /  birth_year INTEGER,[\s\S]*?  access_rights TEXT/,
      `
  birth_year INTEGER CHECK(birth_year IS NULL OR (typeof(birth_year)='integer' AND birth_year BETWEEN 1 AND 9999 AND birth_date IS NULL)),
  ${date('birth_date')}, dialect TEXT,accent TEXT,
  origin TEXT,birthplace TEXT,raised_in TEXT,residence TEXT,${years('residence_years')},
  ethnicity TEXT,occupation TEXT,education TEXT,education_other TEXT,${years('school_years')},
  community_role TEXT,background_note TEXT,
  institution TEXT,department TEXT,position TEXT,phone TEXT,email TEXT,other_contact TEXT,
  consent_status TEXT CHECK(consent_status IN ('granted','refused','withdrawn')),
  ${date('consent_date')},consent_method TEXT CHECK(length(trim(consent_method))>0),
  consent_note TEXT,consent_conditions TEXT,
  access_rights TEXT`,
    )
    .replace(
      /field_revisions_json TEXT NOT NULL DEFAULT '[^']+'/,
      "field_revisions_json TEXT NOT NULL DEFAULT '{}'",
    )
    .replace(
      '  addressee TEXT CHECK(addressee IS NULL),',
      `  ${revision('interlocutor_revision')},`,
    )
    .replace('CREATE TABLE project_assets (', `CREATE TABLE project_assets (\n  ${purpose},`)
    .replace(
      'CREATE TABLE manuscripts (',
      `CREATE TABLE manuscripts (
  direct_text INTEGER NOT NULL DEFAULT 0 CHECK(direct_text IN (0,1) AND (direct_text=0 OR (asset_id IS NULL))),
  ${purpose} CHECK(direct_text=1 OR cloud_processing='unknown'),`,
    )
    .replace("kind IN ('role','keyword')", "kind IN ('genre','role','keyword')")
    .replace(
      'UNIQUE(id,kind)',
      `name_key TEXT NOT NULL CHECK(length(trim(name_key))>0),
  is_builtin INTEGER NOT NULL DEFAULT 0 CHECK(is_builtin=0 OR (kind='role' AND is_builtin=1)),
  ${revision('revision')},UNIQUE(kind,name_key), UNIQUE(id,kind)`,
    ) +
  `
CREATE TABLE person_serials(
  serial INTEGER NOT NULL PRIMARY KEY CHECK(serial BETWEEN 1 AND 9007199254740991),
  automatic INTEGER NOT NULL CHECK(automatic IN (0,1))
) WITHOUT ROWID;
${['INSERT', 'UPDATE OF field_revisions_json']
  .map(
    (event, i) => `
CREATE TRIGGER check_person_revisions_${i} BEFORE ${event} ON speakers
WHEN ${invalidRevisions('NEW')}
BEGIN SELECT RAISE(ABORT,'invalid profile revisions'); END;`,
  )
  .join('')}
CREATE TABLE person_languages(
  person_id TEXT NOT NULL REFERENCES speakers(id) ON DELETE CASCADE, id TEXT NOT NULL,
  language_id TEXT REFERENCES languages(id), external_label TEXT CHECK(length(trim(external_label))>0),
  relationship TEXT, from_childhood INTEGER NOT NULL DEFAULT 0 CHECK(from_childhood IN (0,1)),
  acquired_age INTEGER CHECK(typeof(acquired_age)='integer' AND acquired_age>=0 AND from_childhood=0 OR acquired_age IS NULL),
  proficiency TEXT, frequency TEXT, contexts TEXT, listening TEXT, speaking TEXT, reading TEXT, writing TEXT,
  CHECK((language_id IS NULL)<>(external_label IS NULL)), PRIMARY KEY(person_id,id), UNIQUE(person_id,language_id)
);
CREATE INDEX person_languages_reverse ON person_languages(language_id,person_id);
CREATE TABLE speaker_consent_evidence(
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
${[
  ['media', 'media_id', ['sha256', 'relpath', 'duration', 'deleted_at']],
  ['attachment_files', 'file_id', ['sha256', 'relpath', 'byte_size', 'state']],
  ['project_source_files', 'source_file_id', ['sha256', 'relpath', 'byte_size', 'state']],
]
  .map(([table, key, fields]) => {
    const names = fields as string[];
    return `CREATE TRIGGER protect_proof_${table} BEFORE UPDATE OF ${names.join(',')} ON ${table}
 WHEN (${names.map((name) => `NEW.${name} IS NOT OLD.${name}`).join(' OR ')})
 AND EXISTS(SELECT 1 FROM project_assets a JOIN speaker_consent_evidence e ON a.id=e.asset_id WHERE a.${key}=OLD.id)
 BEGIN SELECT RAISE(ABORT,'proof source in use'); END;`;
  })
  .join('\n')}
${['INSERT', 'UPDATE']
  .map(
    (event) => `CREATE TRIGGER protect_proof_cleanup_${event} BEFORE ${event} ON media_cleanups
 WHEN NEW.state IN ('intent','unknown') AND EXISTS(SELECT 1 FROM project_assets a JOIN speaker_consent_evidence e
 ON a.id=e.asset_id WHERE a.media_id=NEW.media_id)
 BEGIN SELECT RAISE(ABORT,'proof source in use'); END;`,
  )
  .join('\n')}
CREATE TABLE asset_sensitivity(
 asset_id TEXT NOT NULL REFERENCES project_assets(id) ON DELETE CASCADE,
 category TEXT NOT NULL CHECK(category IN ('consent','identity','confidential-agreement')),
 PRIMARY KEY(asset_id,category)
);
CREATE INDEX project_roles_term ON project_roles(role,person_id);
CREATE TRIGGER term_identity BEFORE UPDATE OF id,kind,is_builtin ON participant_terms
BEGIN SELECT RAISE(ABORT,'term identity'); END;
` +
  hosts
    .map(
      (host) => `
CREATE TABLE ${host}_terms(
 owner_id TEXT NOT NULL REFERENCES ${host === 'asset' ? 'project_assets' : 'manuscripts'}(id) ON DELETE CASCADE,
 term_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('genre','keyword')),
 FOREIGN KEY(term_id,kind) REFERENCES participant_terms(id,kind), PRIMARY KEY(owner_id,term_id)
);
CREATE INDEX ${host}_terms_reverse ON ${host}_terms(term_id,owner_id);
CREATE INDEX ${host}_people_reverse ON ${host}_people(person_id,owner_id);
CREATE INDEX ${host}_roles_term ON ${host}_roles(role,owner_id,person_id);
`,
    )
    .join('');
