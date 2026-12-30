import { validParticipantDate } from '../../desktop/participantProfileRules';
import { isParticipantYears } from '../../desktop/participantYears';
import { profileFields as fields } from './personFieldNames';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { PackageFiles } from './assetOrthography';
import { checkSerials } from './personSerials';
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
export const invalidRevisions = (
  row: string,
) => `json_type(${row}.field_revisions_json)<>'object' OR EXISTS(
  SELECT 1 FROM json_each(${row}.field_revisions_json)
  GROUP BY key HAVING count(*)<>1 OR key NOT IN ('${fields.join("','")}')
    OR type<>'integer' OR value NOT BETWEEN 0 AND 9007199254740991)`;
export const validYears = (name: string) => `(${name} IS NULL OR
  (typeof(${name})='real' AND ${name} BETWEEN 0 AND 9007199254740991))`;
export const counters = {
  project: ['roster_revision', 'person_high_water'],
  speakers: ['profile_revision', 'evidence_revision'],
  units: ['interlocutor_revision'],
  participant_terms: ['revision'],
};
export const validCounter = (name: string) =>
  `(typeof(${name})='integer' AND ${name} BETWEEN 0 AND 9007199254740991)`;
type Db = InstanceType<typeof Database>;
export function assertPeopleIntegrity(db: Db) {
  checkSerials(db);
  for (const [table, columns] of Object.entries(counters))
    if (
      db
        .prepare(
          `SELECT 1 FROM ${table} WHERE NOT (${columns.map(validCounter).join(' AND ')}) LIMIT 1`,
        )
        .get() !== undefined
    )
      throw Error('invalid participant counter');
  if (
    db
      .prepare(
        `SELECT 1 FROM speakers WHERE NOT ${validYears('school_years')} OR NOT ${validYears('residence_years')}
         UNION ALL SELECT 1 FROM person_languages WHERE NOT ${validYears('acquired_age')}
           OR (from_childhood=1 AND acquired_age IS NOT NULL) LIMIT 1`,
      )
      .get() !== undefined
  )
    throw Error('invalid profile years');
  if (
    db.prepare(`SELECT 1 FROM speakers s WHERE ${invalidRevisions('s')} LIMIT 1`).get() !==
    undefined
  )
    throw Error('invalid profile revisions');
  if (
    db
      .prepare(
        "SELECT 1 FROM speakers s,json_each(s.notes_json) n WHERE n.type<>'text' OR n.key='' LIMIT 1",
      )
      .get() !== undefined
  )
    throw Error('speaker notes are invalid');
  const invalid = db
    .prepare(
      `SELECT 1 FROM speaker_consent_evidence e
 JOIN project_assets a ON a.id=e.asset_id
 LEFT JOIN media m ON m.id=a.media_id LEFT JOIN attachment_files f ON f.id=a.file_id
 LEFT JOIN project_source_files s ON s.id=a.source_file_id
 WHERE NOT EXISTS(SELECT 1 FROM asset_sensitivity c WHERE c.asset_id=e.asset_id AND c.category='consent')
 OR a.deleted_at IS NOT NULL OR m.deleted_at IS NOT NULL OR f.state<>'ready' OR s.state<>'ready'
 OR EXISTS(SELECT 1 FROM media_cleanups c WHERE c.media_id=m.id AND c.state IN ('intent','unknown'))
 OR coalesce(m.sha256,f.sha256,s.sha256) IS NOT e.original_sha256
 OR (e.end_ms IS NOT NULL AND (m.duration IS NULL OR e.end_ms/1000.0>m.duration))
 UNION ALL SELECT 1 FROM units u JOIN unit_recipients r ON r.unit_id=u.id
 WHERE u.parent_unit_id IS NOT NULL OR u.audience IS NOT NULL OR r.person_id=u.speaker_id
 UNION ALL SELECT 1 FROM manuscripts x JOIN project_asset_links a ON a.manuscript_id=x.id WHERE x.direct_text=1
 UNION ALL SELECT 1 FROM manuscripts x JOIN manuscript_source_alignments a ON a.manuscript_id=x.id WHERE x.direct_text=1
 UNION ALL SELECT 1 FROM units u JOIN units p ON u.parent_unit_id=p.id WHERE u.speaker_id IS NOT p.speaker_id OR u.audience IS NOT NULL
 LIMIT 1`,
    )
    .get();
  if (invalid !== undefined) throw Error('invalid participant relationships');
}

// Check wire types before SQLite affinity can turn text into a number.
export function checkPeoplePayload(tables: Tables, files?: PackageFiles) {
  for (const row of tables.manuscripts ?? []) {
    if (
      (row.import_retracted !== 0 && row.import_retracted !== 1) ||
      (row.direct_text !== 0 && row.direct_text !== 1)
    )
      throw Error('invalid manuscript flags');
  }
  for (const row of tables.person_languages ?? []) {
    if (
      (row.acquired_age !== null &&
        (!isParticipantYears(row.acquired_age) || row.from_childhood !== 0)) ||
      (row.from_childhood !== 0 && row.from_childhood !== 1)
    )
      throw Error('invalid person language');
  }
  for (const proof of tables.speaker_consent_evidence ?? []) {
    const { start_ms: start, end_ms: end } = proof;
    if (
      !(start === null && end === null) &&
      (!Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        Number(start) < 0 ||
        Number(end) <= Number(start))
    )
      throw Error('invalid proof interval');
    if (files && 'kind' in files && files.kind === 'jym') {
      const asset = tables.project_assets?.find((a) => a.id === proof.asset_id);
      if (!asset) throw Error('missing proof asset');
      const original =
        asset.media_id !== null
          ? files.media.get(String(asset.media_id))
          : asset.file_id !== null
            ? files.attachments.get(
                String(tables.attachment_files?.find((f) => f.id === asset.file_id)?.sha256),
              )
            : files.sources.get(
                String(
                  tables.project_source_files?.find((f) => f.id === asset.source_file_id)?.relpath,
                ),
              );
      if (
        !original ||
        createHash('sha256').update(original).digest('hex') !== proof.original_sha256
      )
        throw Error('missing proof original');
    }
  }
  for (const row of tables.speakers ?? []) {
    for (const [key, value] of Object.entries(row)) {
      if (
        ['school_years', 'residence_years', 'profile_revision', 'evidence_revision'].includes(key)
      )
        continue;
      if (value !== null && typeof value !== 'string') throw Error('invalid person field type');
    }
    // Backup and restore validate stored dates independently of the receiver's clock.
    for (const value of [row.birth_date, row.consent_date]) {
      if (value != null && !validParticipantDate(value)) throw Error('invalid participant date');
    }
    for (const key of ['school_years', 'residence_years']) {
      if (row[key] !== null && !isParticipantYears(row[key])) throw Error('invalid profile years');
    }
  }
  for (const row of tables.person_serials ?? [])
    if (!Number.isSafeInteger(row.serial) || (row.automatic !== 0 && row.automatic !== 1))
      throw Error('invalid serial value');
  for (const [name, columns] of Object.entries(counters))
    for (const row of tables[name] ?? [])
      for (const key of columns)
        if (!Number.isSafeInteger(row[key]) || Number(row[key]) < 0)
          throw Error('invalid candidate counter');
}
