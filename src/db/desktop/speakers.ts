import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { writeRequiredFieldValues } from './customFields';
import { reserveCode, codeKey } from './personSerials';
import { directoryRoles, readCatalog } from './personCatalog';

type SqliteDatabase = InstanceType<typeof Database>;
export type SpeakerConsent = 'granted' | 'refused' | 'withdrawn';
export type SpeakerAccess = 'open' | 'restricted' | 'confidential';

import { profileColumns, profileFields, type ProfileField } from './personFieldNames';
type Numeric = 'birthYear' | 'residenceYears' | 'schoolYears';
type Scalar = Record<
  Exclude<ProfileField, Numeric | 'code' | 'accessRights' | 'notes' | 'consentStatus'>,
  string | null
> &
  Record<Numeric, number | null> & {
    code: string;
    accessRights: SpeakerAccess | null;
    consentStatus: SpeakerConsent | null;
    notes: Record<string, string> | null;
  };
export type SpeakerFieldRevisions = Record<ProfileField, number>;
export type Profile = Scalar &
  ReturnType<typeof readCatalog> & {
    id: string;
    revisions: SpeakerFieldRevisions;
    profileRevision: number;
    createdAt: string;
    updatedAt: string;
  };
export type Speaker = Omit<Profile, 'name'> & {
  name: string;
  /** Empty for a manual participant with no active segment references. */
  manuscriptLastUsed?: string;
  searchName?: string;
  directoryRoles?: ReturnType<typeof directoryRoles>;
};
export interface SpeakerCreate {
  name: string | null;
  code?: string;
  fieldValues?: Record<string, unknown>;
}
export function createSpeaker(db: SqliteDatabase, input: SpeakerCreate): Speaker {
  const id = randomUUID();
  const now = new Date().toISOString();
  return db.transaction(() => {
    const code = reserveCode(db, input.code);
    const name = input.name === null ? null : input.name.trim();
    db.prepare(
      'INSERT INTO speakers(id,code,code_key,name,created_at,updated_at) VALUES (?,?,?,?,?,?)',
    ).run(id, code, codeKey(code), name, now, now);
    writeRequiredFieldValues(db, 'speaker', id, input.fieldValues);
    const profile = readProfile(db, id);
    if (!profile || profile.code !== code || profile.name !== name)
      throw Error('speaker readback failed');
    return projectSpeaker(profile);
  })();
}

export function projectSpeaker(profile: Profile): Speaker {
  const hidden = profile.accessRights === 'restricted' || profile.accessRights === 'confidential';
  const mask = hidden || (profile.consentStatus !== null && profile.consentStatus !== 'granted');
  const name = profile.pseudonym ?? (mask ? null : profile.name) ?? profile.code;
  const display = { ...profile, name };
  if (hidden) {
    for (const key of profileFields)
      if (!['code', 'name', 'pseudonym', 'accessRights'].includes(key))
        Object.assign(display, { [key]: null });
    display.catalogLanguages = null;
    display.projectRoles = null;
  }
  return display;
}

function manuscriptRoster(db: SqliteDatabase, manuscriptId: string) {
  const members = db
    .prepare(
      `
  WITH roots AS (
    SELECT u.id,u.speaker_id,u.updated_at FROM units u
    JOIN layers l ON l.id=u.layer_id
    WHERE l.manuscript_id=@manuscriptId AND l.deleted_at IS NULL AND u.parent_unit_id IS NULL
  )
  SELECT person,MAX(used) AS latest FROM (
    SELECT person_id AS person,'' AS used FROM manuscript_people WHERE owner_id=@manuscriptId
    UNION ALL SELECT speaker_id,updated_at FROM roots WHERE speaker_id IS NOT NULL
    UNION ALL SELECT r.person_id,u.updated_at FROM unit_recipients r JOIN roots u ON u.id=r.unit_id
  ) GROUP BY person`,
    )
    .all({ manuscriptId }) as { person: string; latest: string }[];
  return new Map(members.map(({ person, latest }) => [person, latest]));
}

export function listSpeakers(db: SqliteDatabase, manuscriptId?: string): Speaker[] {
  const roster = manuscriptId === undefined ? undefined : manuscriptRoster(db, manuscriptId);
  const rows = db
    .prepare(
      "SELECT id FROM speakers ORDER BY COALESCE(pseudonym, CASE WHEN access_rights IN ('restricted','confidential') OR consent_status IN ('withdrawn','refused') THEN code ELSE name END,code),id",
    )
    .all() as { id: string }[];
  return rows.map(({ id }) => {
    const profile = readProfile(db, id);
    if (!profile) throw Error('speaker readback failed');
    const speaker = projectSpeaker(profile);
    const used = roster?.get(id);
    if (used !== undefined) speaker.manuscriptLastUsed = used;
    if (
      roster &&
      profile.accessRights === 'open' &&
      profile.consentStatus === 'granted' &&
      profile.pseudonym !== null &&
      profile.name !== null
    )
      speaker.searchName = profile.name;
    if (speaker.accessRights !== 'restricted' && speaker.accessRights !== 'confidential') {
      const roles = directoryRoles(db, id);
      if (roles.length > 0) speaker.directoryRoles = roles;
    }
    return speaker;
  });
}
export function getSpeaker(db: SqliteDatabase, id: string): Speaker | null {
  const profile = readProfile(db, id);
  return profile && projectSpeaker(profile);
}
export function readProfile(db: SqliteDatabase, id: string): Profile | null {
  const row = db.prepare('SELECT * FROM speakers WHERE id=?').get(id) as
    Record<string, unknown> | undefined;
  if (!row) return null;
  const values = Object.fromEntries(
    profileFields.map((key) => [key, row[profileColumns[key]]]),
  ) as Scalar;
  if (codeKey(values.code) !== row.code_key) throw Error('speaker code is invalid');
  return {
    ...values,
    notes: notesOf(row.notes_json as string | null),
    id,
    ...readCatalog(db, id),
    profileRevision: row.profile_revision as number,
    revisions: revisionsOf(row.field_revisions_json as string),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}
export function notesOf(json: string | null): Record<string, string> | null {
  if (json === null) return null;
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw Error('speaker notes are invalid');
  for (const [key, value] of Object.entries(parsed))
    if (key === '' || typeof value !== 'string') throw Error('speaker notes are invalid');
  return Object.fromEntries(Object.entries(parsed)) as Record<string, string>;
}
function revisionsOf(json: string): SpeakerFieldRevisions {
  const record = JSON.parse(json) as Record<string, unknown>;
  if (
    record === null ||
    Array.isArray(record) ||
    typeof record !== 'object' ||
    Object.keys(record).some((key) => !Object.hasOwn(profileColumns, key))
  )
    throw Error('speaker revisions are invalid');
  const revisions = {} as SpeakerFieldRevisions;
  for (const key of profileFields) {
    const value = Object.hasOwn(record, key) ? record[key] : 0;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
      throw Error('speaker revisions are invalid');
    revisions[key] = value;
  }
  return revisions;
}
export const INITIAL_SPEAKER_REVISIONS_JSON = '{}';
