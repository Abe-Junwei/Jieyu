import { languageChoicePaths, languageChoiceRows } from './languageChoices';
import { proofDurationMs } from '../../desktop/proofDuration';
import type Database from 'better-sqlite3';
import { listDefinitions } from './customFields';
import { editDigest } from './editReceipts';
import { profileFields } from './personFieldNames';
import { checkSerials } from './personSerials';
import { fieldReferenceIds } from './personReferences';
import { historyHoldsIds, readHistory } from './sessionHistory';
import { readProfile, type Profile } from './speakers';
import { participantLabel, participantMaterials } from './participantReadMaterials';
import {
  participantRoles,
  type ParticipantRow,
  type ParticipantDetail,
  type ParticipantSnapshot,
  type ParticipantData,
  type ParticipantRole,
  type ParticipantLanguage,
} from './participantTypes';
type Db = InstanceType<typeof Database>;

export function participantRestricted(profile: Pick<Profile, 'accessRights'>) {
  return profile.accessRights === 'restricted' || profile.accessRights === 'confidential';
}

function catalog(db: Db) {
  const rows = db
    .prepare(
      "SELECT id,label,is_builtin AS builtin,revision FROM participant_terms WHERE kind='role' ORDER BY rowid",
    )
    .all() as (ParticipantRole & { revision: number })[];
  const roles = new Map<string, ParticipantRole>(
    participantRoles.map((id) => [id, { id, label: id, builtin: 1 }]),
  );
  for (const { id, label, builtin } of rows) roles.set(id, { id, label, builtin });
  return { roles: [...roles.values()], rows };
}

// Fetch only directory data, with search and ordering based on the same visible
// names. Never use the unredacted name for a hidden person's position.
export function participantDirectory(db: Db): ParticipantRow[] {
  return db.transaction(() => {
    const rows = db
      .prepare(
        `
 SELECT s.id,code,pseudonym,
 CASE WHEN pseudonym IS NOT NULL OR access_rights IN ('restricted','confidential') OR (consent_status IS NOT NULL AND consent_status <> 'granted') THEN NULL ELSE name END AS visible,
 CASE WHEN access_rights IN ('restricted','confidential') THEN 1 ELSE 0 END AS restricted
 FROM speakers s ORDER BY COALESCE(pseudonym,visible,code),code_key`,
      )
      .all() as {
      id: string;
      code: string;
      pseudonym: string | null;
      visible: string | null;
      restricted: number;
    }[];
    const grouped = new Map<string, ParticipantRole[]>();
    const links = db
      .prepare(
        `
 SELECT person_id,r.role AS id,t.label,t.is_builtin AS builtin,t.rowid AS ordinal,
 NOT EXISTS(SELECT 1 FROM project_roles pr WHERE pr.person_id=r.person_id AND pr.role=r.role) AS material
 FROM (
 SELECT person_id,role FROM project_roles
 UNION SELECT person_id,role FROM asset_roles r JOIN project_assets a ON a.id=r.owner_id LEFT JOIN media m ON m.id=a.media_id WHERE a.deleted_at IS NULL AND m.deleted_at IS NULL
 UNION SELECT person_id,role FROM manuscript_roles r JOIN manuscripts m ON m.id=r.owner_id WHERE m.deleted_at IS NULL
 ) r JOIN participant_terms t ON t.id=r.role AND t.kind='role' ORDER BY t.id`,
      )
      .all() as (ParticipantRole & { person_id: string; material: number })[];
    for (const { person_id, material, ...role } of links) {
      const list = grouped.get(person_id) ?? [];
      list.push({ ...role, materialOnly: material === 1 });
      grouped.set(person_id, list);
    }
    return rows.map(({ id, code, pseudonym, visible, restricted }) => ({
      id,
      code,
      pseudonym,
      name: visible,
      restricted: restricted === 1,
      roles: restricted === 1 ? [] : (grouped.get(id) ?? []),
    }));
  })();
}

function empty(): ParticipantData {
  return {
    fields: {},
    projectRoles: [],
    newRoles: [],
    languages: [],
    evidence: [],
    fieldValues: {},
  };
}

// Private representation for writes and history. The RPC boundary projects
// restricted records separately and never places this object in a receipt.
export function participantData(db: Db, id: string): ParticipantSnapshot {
  const profile = readProfile(db, id);
  if (!profile) throw Error('speaker is missing');
  const fields = Object.fromEntries(profileFields.map((k) => [k, profile[k]]));
  const rows = db
    .prepare(
      `SELECT id, language_id AS languageId, external_label AS externalLabel,
 relationship, from_childhood AS childhood, acquired_age AS acquiredAge, proficiency,
 frequency,contexts,listening,speaking,reading,writing FROM person_languages
 WHERE person_id=? ORDER BY id`,
    )
    .all(id) as (Omit<ParticipantLanguage, 'fromChildhood'> & { childhood: number })[];
  const languages = rows.map(({ childhood, ...values }) => ({
    ...values,
    fromChildhood: childhood === 1,
  }));
  const evidence = db
    .prepare(
      `SELECT asset_id AS assetId,original_sha256 AS sha256,start_ms AS startMs,end_ms AS endMs
 FROM speaker_consent_evidence WHERE speaker_id=? ORDER BY asset_id`,
    )
    .all(id) as ParticipantData['evidence'];
  const values = db
    .prepare(
      "SELECT definition_id,value_json FROM custom_field_values WHERE target_type='speaker' AND target_id=? ORDER BY definition_id",
    )
    .all(id) as { definition_id: string; value_json: string }[];
  const fieldValues = Object.fromEntries(
    values.map((row) => [row.definition_id, JSON.parse(row.value_json) as unknown]),
  );
  return {
    fields,
    projectRoles: profile.projectRoles,
    newRoles: [],
    languages,
    evidence,
    fieldValues,
  };
}

export function participantReferenced(db: Db, sessionId: string, id: string) {
  for (const scope of readHistory().books.get(sessionId)?.keys() ?? []) {
    if (scope.startsWith('manuscript/') && historyHoldsIds(sessionId, scope, new Set([id])))
      return true;
  }
  return (
    db
      .prepare(
        `SELECT 1 FROM units WHERE speaker_id=@id
 UNION ALL SELECT 1 FROM unit_recipients WHERE person_id=@id
 UNION ALL SELECT 1 FROM layer_lane_locks WHERE speaker_id=@id
 UNION ALL SELECT 1 FROM asset_people WHERE person_id=@id
 UNION ALL SELECT 1 FROM manuscript_people WHERE person_id=@id
 UNION ALL SELECT 1 FROM speaker_consent_evidence WHERE speaker_id=@id
 UNION ALL SELECT 1 FROM (${fieldReferenceIds}) WHERE id=@id LIMIT 1`,
      )
      .get({ id }) !== undefined
  );
}

function dependencies(db: Db, id: string | null) {
  const data = id === null ? empty() : participantData(db, id);
  const { roles, rows } = catalog(db);
  const definitions = listDefinitions(db)
    .filter((d) => d.targetType === 'speaker')
    .sort((a, b) =>
      a.sortOrder !== b.sortOrder ? a.sortOrder - b.sortOrder : a.id.localeCompare(b.id),
    );
  const names = languageChoiceRows(db);
  const options = db
    .prepare(
      `
 SELECT a.id,a.display_name AS label,a.metadata_revision,a.lifecycle_generation,a.media_id,a.file_id,a.source_file_id,
 COALESCE(m.sha256,f.sha256,s.sha256) AS sha256,m.duration,
 EXISTS(SELECT 1 FROM asset_sensitivity WHERE asset_id=a.id AND category='consent') AS marked
 FROM project_assets a LEFT JOIN media m ON m.id=a.media_id
 LEFT JOIN attachment_files f ON f.id=a.file_id LEFT JOIN project_source_files s ON s.id=a.source_file_id
 WHERE a.deleted_at IS NULL AND m.deleted_at IS NULL
 AND (m.id IS NOT NULL OR f.state='ready' OR s.state='ready')
 AND NOT EXISTS(SELECT 1 FROM media_cleanups WHERE media_id=m.id AND state IN ('intent','unknown'))
 ORDER BY a.id`,
    )
    .all() as { id: string; label: string; sha256: string; duration: number | null }[];
  const revisions =
    id === null
      ? null
      : db
          .prepare(
            'SELECT profile_revision,evidence_revision,field_revisions_json,created_at,updated_at FROM speakers WHERE id=?',
          )
          .get(id);
  const project = db.prepare('SELECT id FROM project').get();
  const basis = editDigest('participantSnapshot', {
    project,
    id,
    data,
    revisions,
    roles: rows,
    definitions,
    names,
    options,
  });
  return { data, basis, roles, definitions, names, options };
}

export function participantBasis(db: Db, id: string | null) {
  return dependencies(db, id).basis;
}

function previewCode(db: Db) {
  const { high, used } = checkSerials(db);
  let next = high;
  do {
    if (!Number.isSafeInteger(++next)) throw Error('serial exhausted');
  } while (used.has(next));
  return 'P' + String(next).padStart(3, '0');
}

function describe(db: Db, sessionId: string, id: string | null): ParticipantDetail {
  if (id !== null) {
    const profile = readProfile(db, id);
    if (!profile) throw Error('speaker is missing');
    if (participantRestricted(profile)) {
      const { code, pseudonym, accessRights } = profile;
      return {
        id,
        basis: '',
        restricted: true,
        referenced: true,
        roles: [],
        definitions: [],
        assets: [],
        languages: [],
        materials: [],
        durationMs: 0,
        data: { ...empty(), fields: { code, pseudonym, accessRights } },
      };
    }
  }
  const { data, basis, roles, definitions, names, options } = dependencies(db, id);
  const paths = languageChoicePaths(names, participantLabel, ' › ');
  const aliases = new Map<string, string[]>();
  const search = db
    .prepare("SELECT language_id,alias FROM language_aliases WHERE alias_type='search' ORDER BY id")
    .iterate() as Iterable<{ language_id: string; alias: string }>;
  for (const row of search) {
    const terms = aliases.get(row.language_id) ?? [];
    terms.push(row.alias);
    aliases.set(row.language_id, terms);
  }
  const languages = names.map(({ id }) => ({
    id,
    label: paths.get(id)!.path,
    ...(aliases.has(id) ? { aliases: aliases.get(id)! } : {}),
  }));
  const assets = options.map(({ id, label, sha256, duration }) => ({
    id,
    label,
    sha256,
    durationMs: duration !== null && duration > 0 ? proofDurationMs(duration) : null,
  }));
  const stats =
    id === null ? { materials: [], durationMs: 0 } : participantMaterials(db, id, roles);
  return {
    id,
    restricted: false,
    ...(id === null ? { nextCode: previewCode(db) } : {}),
    basis,
    data: { ...data, projectRoles: data.projectRoles ?? [] },
    roles,
    definitions,
    assets,
    languages,
    ...stats,
    referenced: id !== null && participantReferenced(db, sessionId, id),
  };
}

export function participantDetail(db: Db, sessionId: string, id: string | null) {
  return db.transaction(() => describe(db, sessionId, id))();
}
