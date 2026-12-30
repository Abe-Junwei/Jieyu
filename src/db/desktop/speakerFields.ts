import { validBirthInput } from '../../desktop/participantProfileRules';
import { profileFields, profileColumns, type ProfileField } from './personFieldNames';
import type Database from 'better-sqlite3';
import { participantRestricted } from './participantRead';
import { editDigest } from './editReceipts';
import type { DiagnosticReceipt } from './diagnosticDelivery';
import {
  finishFieldDelivery,
  recordPendingDelivery,
  replayDelivery,
  resumeDelivery,
} from './fieldDelivery';
import {
  getSpeaker,
  notesOf,
  readProfile,
  projectSpeaker,
  type Profile,
  type Speaker,
} from './speakers';
import { writeLanguages, writeRoles } from './personCatalog';
import { reserveCode, codeKey } from './personSerials';

type Db = InstanceType<typeof Database>;
export interface SpeakerReading extends Speaker {
  delivery: 'unchanged' | 'pending' | 'confirmed';
}
export type CatalogField = 'projectRoles' | 'catalogLanguages';
export type PatchField = ProfileField | CatalogField;
export type SpeakerPatch = { operationId: string; id: string } & {
  [K in PatchField]?: { expectedRevision: number; value: Profile[K] };
};
export const patchFields: PatchField[] = [...profileFields, 'projectRoles', 'catalogLanguages'];
type LanguageRestore = Parameters<typeof writeLanguages>[3];

export function patchSpeaker(
  db: Db,
  input: SpeakerPatch,
  restore?: LanguageRestore,
  source: 'edit' | 'history' = 'edit',
): SpeakerReading {
  const applied = db.transaction(() => applyPatch(db, input, restore, source))();
  if (applied.receipt === null) return applied.reading;
  return finishFieldDelivery(db, applied.reading, applied.receipt, applied.reading.delivery);
}
export function redeliverSpeaker(db: Db, operationId: string): SpeakerReading {
  return resumeDelivery(db, operationId, (summary) => speakerReading(db, summary));
}
export function fieldRevision(profile: Profile, key: PatchField) {
  return key === 'projectRoles' || key === 'catalogLanguages'
    ? profile.profileRevision
    : profile.revisions[key];
}

function cleanValue(key: PatchField, value: Profile[PatchField]) {
  if (key === 'notes' && value !== null) {
    const notes = notesOf(JSON.stringify(value));
    const keys = Object.keys(notes ?? {}).sort();
    if (keys.length === 0 || keys.some((k) => notes?.[k]?.trim() === ''))
      throw Error('speaker notes are invalid');
    return Object.fromEntries(keys.map((k) => [k, notes![k]]));
  }
  if (Array.isArray(value)) {
    if (new Set(value).size !== value.length) throw Error('repeated speaker relation');
    if (key === 'catalogLanguages' && value.length === 0) return null;
    return [...value].sort();
  }
  return typeof value === 'string' && key !== 'code'
    ? value.trim() === ''
      ? null
      : value.trim()
    : value;
}

function applyPatch(
  db: Db,
  input: SpeakerPatch,
  restore: LanguageRestore,
  source: 'edit' | 'history',
): { reading: SpeakerReading; receipt: DiagnosticReceipt | null } {
  const fingerprint = editDigest('speakers.patch', { ...input });
  const replay = replayDelivery(db, input.operationId, fingerprint, (summary) =>
    speakerReading(db, summary),
  );
  if (replay)
    return { reading: { ...replay.reading, delivery: replay.status }, receipt: replay.receipt };
  const current = readProfile(db, input.id);
  if (!current) throw Error('speaker is missing');
  if (source === 'edit' && participantRestricted(current)) throw Error('participant is restricted');
  const next = { ...current, revisions: { ...current.revisions } };
  const changed: PatchField[] = [];
  for (const key of patchFields) {
    const patch = input[key];
    if (!patch) continue;
    if (patch.expectedRevision !== fieldRevision(current, key))
      throw Error('speaker field conflict: ' + key);
    // History contains the exact previously persisted scalar or multilingual map.
    // Re-normalizing it would change the next frame's expected state.
    const value = source === 'history' ? patch.value : cleanValue(key, patch.value);
    if (source === 'edit' && key === 'projectRoles') {
      if (value === null) throw Error('speaker roles are invalid');
      if (current.projectRoles === null && Array.isArray(value) && value.length === 0) continue;
    }
    if (JSON.stringify(value) === JSON.stringify(current[key])) continue;
    Object.assign(next, { [key]: value });
    if (key !== 'projectRoles' && key !== 'catalogLanguages') next.revisions[key]++;
    changed.push(key);
  }
  if (changed.length === 0)
    return { reading: { ...projectSpeaker(current), delivery: 'unchanged' }, receipt: null };
  if (source === 'edit' && !validBirthInput(next.birthDate, current.birthDate))
    throw Error('invalid birth date');
  next.updatedAt = new Date().toISOString();
  next.profileRevision++;
  const columns: string[] = [];
  const values: unknown[] = [];
  for (const key of changed) {
    if (key === 'projectRoles') writeRoles(db, input.id, next.projectRoles);
    else if (key === 'catalogLanguages')
      writeLanguages(db, input.id, next.catalogLanguages ?? [], restore);
    else {
      columns.push(profileColumns[key] + '=?');
      const value = next[key];
      values.push(key === 'notes' && value !== null ? JSON.stringify(value) : value);
      if (key === 'code') {
        reserveCode(db, next.code);
        columns.push('code_key=?');
        values.push(codeKey(next.code));
      }
    }
  }
  columns.push('profile_revision=?', 'field_revisions_json=?', 'updated_at=?');
  db.prepare(`UPDATE speakers SET ${columns.join(',')} WHERE id=? AND profile_revision=?`).run(
    ...values,
    next.profileRevision,
    JSON.stringify(next.revisions),
    next.updatedAt,
    next.id,
    current.profileRevision,
  );
  const stored = readProfile(db, input.id);
  if (!stored || JSON.stringify(stored) !== JSON.stringify(next))
    throw Error('speaker readback failed');
  const summary = {
    speakerId: input.id,
    fields: changed,
    revisions: stored.revisions,
    profileRevision: stored.profileRevision,
  };
  const receipt = recordPendingDelivery(db, {
    operationId: input.operationId,
    fingerprint,
    summary,
  });
  if (
    replayDelivery(
      db,
      input.operationId,
      fingerprint,
      (storedSummary) => JSON.stringify(storedSummary) === JSON.stringify(summary),
    )?.reading !== true
  )
    throw Error('speaker delivery readback failed');
  return { reading: { ...projectSpeaker(stored), delivery: 'pending' }, receipt };
}
function speakerReading(db: Db, summary: unknown): Speaker {
  const record = summary as { speakerId?: unknown };
  if (typeof record.speakerId !== 'string') throw Error('diagnostic delivery is invalid');
  const speaker = getSpeaker(db, record.speakerId);
  if (!speaker) throw Error('speaker is missing');
  return speaker;
}
