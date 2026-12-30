import { validBirthInput, validParticipantDate } from '../../desktop/participantProfileRules';
import { isParticipantYears } from '../../desktop/participantYears';
import type Database from 'better-sqlite3';
import { profileColumns, profileFields } from './personFieldNames';
import { codeKey, reserveCode } from './personSerials';
import { readProfile, type SpeakerFieldRevisions } from './speakers';
import { participantData } from './participantRead';
import type { ParticipantSnapshot } from './participantTypes';
import { same, applyRelations } from './participantWriteRelations';
import { speakerReferenced } from './speakerHistory';

type Db = InstanceType<typeof Database>;
export type Stamp = {
  profileRevision: number;
  revisions: SpeakerFieldRevisions;
  evidenceRevision: number;
  createdAt: string;
  updatedAt: string;
};
export type State = { data: ParticipantSnapshot; stamp: Stamp };
const emptyFields = Object.fromEntries(profileFields.map((key) => [key, null]));
const emptyRevisions = Object.fromEntries(
  profileFields.map((key) => [key, 0]),
) as SpeakerFieldRevisions;

export function readState(db: Db, id: string): State | null {
  const profile = readProfile(db, id);
  if (!profile) return null;
  const { profileRevision, revisions, createdAt, updatedAt } = profile;
  const { evidenceRevision } = db
    .prepare('SELECT evidence_revision AS evidenceRevision FROM speakers WHERE id=?')
    .get(id) as { evidenceRevision: number };
  return {
    data: participantData(db, id),
    stamp: { profileRevision, revisions, createdAt, updatedAt, evidenceRevision },
  };
}
function byId(left: string, right: string) {
  // Match SQLite ORDER BY with BINARY collation, including supplementary characters.
  return Buffer.compare(Buffer.from(left), Buffer.from(right));
}

export function validateParticipantProfile(
  fields: ParticipantSnapshot['fields'],
  savedBirth?: string | null,
) {
  if (
    (fields.education === 'other') !== (fields.educationOther != null) ||
    !validBirthInput(fields.birthDate, savedBirth) ||
    (fields.consentDate != null && !validParticipantDate(fields.consentDate)) ||
    [fields.schoolYears, fields.residenceYears].some((n) => n != null && !isParticipantYears(n)) ||
    (fields.notes != null && Object.values(fields.notes).some((v) => v.trim() === ''))
  )
    throw Error('participant profile is invalid');
}

export function draft(
  db: Db,
  id: string,
  current: State | null,
  requested: ParticipantSnapshot,
  roles: string[] | null,
): ParticipantSnapshot {
  const fields = { ...emptyFields, ...current?.data.fields, ...requested.fields };
  const code = fields.code;
  if (typeof code !== 'string' || code.trim() === '') {
    if (current) throw Error('participant code conflict');
    fields.code = reserveCode(db);
  } else if (code !== current?.data.fields.code) {
    if (
      db.prepare('SELECT 1 FROM speakers WHERE code_key=? AND id<>?').get(codeKey(code), id) !==
      undefined
    )
      throw Error('participant code conflict');
    fields.code = reserveCode(db, code);
  }
  for (const key of profileFields) {
    const value = requested.fields[key];
    if (
      key !== 'code' &&
      typeof value === 'string' &&
      value.trim() === '' &&
      value !== current?.data.fields[key]
    )
      Object.assign(fields, { [key]: null });
  }
  validateParticipantProfile(fields, current?.data.fields.birthDate);
  return {
    fields,
    projectRoles: roles,
    newRoles: [],
    fieldValues: requested.fieldValues,
    languages: [...requested.languages].sort((a, b) => byId(a.id, b.id)),
    evidence: [...requested.evidence].sort((a, b) => byId(a.assetId, b.assetId)),
  };
}

function revision(previous: State | null, next: ParticipantSnapshot, restore?: Stamp): Stamp {
  const base = previous?.stamp ?? restore;
  const now = new Date(
    Math.max(Date.now(), base ? Date.parse(base.updatedAt) + 1 : 0),
  ).toISOString();
  const revisions = { ...(base?.revisions ?? emptyRevisions) };
  if (previous) {
    for (const key of profileFields)
      if (!same(previous.data.fields[key], next.fields[key])) revisions[key]++;
  }
  return {
    revisions,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
    profileRevision: (base?.profileRevision ?? -1) + 1,
    evidenceRevision:
      (base?.evidenceRevision ?? 0) + Number(!same(previous?.data.evidence ?? [], next.evidence)),
  };
}

export function storeState(
  db: Db,
  sessionId: string | null,
  id: string,
  current: State | null,
  data: ParticipantSnapshot | null,
  restore?: Stamp,
): State | null {
  if (!data) {
    if (!current || sessionId === null) throw Error('participant is stale');
    applyRelations(db, id, current.data, null);
    if (speakerReferenced(db, sessionId, id)) throw Error('participant is referenced');
    db.prepare('DELETE FROM speakers WHERE id=?').run(id);
    if (readProfile(db, id)) throw Error('participant readback failed');
    return null;
  }
  const stamp = revision(current, data, restore);
  const columns = [
    ...profileFields.map((k) => profileColumns[k]),
    'code_key',
    'profile_revision',
    'evidence_revision',
    'field_revisions_json',
    'updated_at',
  ];
  const values = [
    ...profileFields.map((k) =>
      k === 'notes' && data.fields.notes != null
        ? JSON.stringify(data.fields.notes)
        : data.fields[k],
    ),
    codeKey(data.fields.code!),
    stamp.profileRevision,
    stamp.evidenceRevision,
    JSON.stringify(stamp.revisions),
    stamp.updatedAt,
  ];
  if (current) {
    db.prepare(
      `UPDATE speakers SET ${columns.map((key) => key + '=?')} WHERE id=? AND profile_revision=?`,
    ).run(...values, id, current.stamp.profileRevision);
  } else {
    db.prepare(
      `INSERT INTO speakers(id,created_at,${columns}) VALUES(?,?,${columns.map(() => '?')})`,
    ).run(id, stamp.createdAt, ...values);
  }
  applyRelations(db, id, current?.data ?? null, data, restore !== undefined);
  const saved = readState(db, id);
  if (!saved || !same(saved, { stamp, data })) throw Error('participant readback failed');
  return saved;
}
