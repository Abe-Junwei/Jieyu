import { isParticipantYears } from '../../desktop/participantYears';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { roleNames } from '../../i18n/dictionaries/participantRoles';
import {
  participantRoles,
  type ParticipantData,
  type ParticipantEvidence,
} from './participantTypes';
import { codeKey } from './personSerials';
import { assetContentFile } from './projectAssetContent';
import { managedAssetPath, assertAssetFileDigest } from './projectAssetFiles';
import {
  writeRequiredFieldValues,
  listDefinitions,
  requireDefinition,
  setFieldValue,
} from './customFields';
import { writeRoles } from './personCatalog';
import { editDigest } from './editReceipts';

type Db = InstanceType<typeof Database>;
type Term = { id: string; label: string; name_key: string; revision: number; is_builtin: number };
const builtinIds = new Set<string>(participantRoles);
function roleConflict(): never {
  throw Error('participant role conflict');
}
function readRole(db: Db, id: string) {
  return db
    .prepare(
      "SELECT id,label,name_key,revision,is_builtin FROM participant_terms WHERE id=? AND kind='role'",
    )
    .get(id) as Term | undefined;
}
export function same(a: unknown, b: unknown) {
  return editDigest('participant', { value: a }) === editDigest('participant', { value: b });
}
export function provisionRoles(db: Db, items: string[] | null, labels: string[]) {
  if (items === null && labels.length > 0) roleConflict();
  const ids = new Set(items);
  if (ids.size !== (items?.length ?? 0)) roleConflict();
  const added: Term[] = [];
  const names = new Set(
    [...participantRoles, ...Object.values(roleNames).flatMap((r) => Object.values(r))].map(
      codeKey,
    ),
  );
  for (const id of ids) {
    const term = readRole(db, id);
    if (term) {
      if (builtinIds.has(id) !== Boolean(term.is_builtin)) roleConflict();
    } else if (builtinIds.has(id)) {
      added.push({ id, label: id, name_key: codeKey(id), is_builtin: 1, revision: 0 });
    } else roleConflict();
  }
  for (const raw of labels) {
    const label = raw.trim();
    if (label === '') roleConflict();
    const key = codeKey(label);
    if (
      names.has(key) ||
      db.prepare("SELECT 1 FROM participant_terms WHERE kind='role' AND name_key=?").get(key) !==
        undefined
    )
      roleConflict();
    names.add(key);
    const id = randomUUID();
    ids.add(id);
    added.push({ id, label, name_key: key, is_builtin: 0, revision: 0 });
  }
  return { roles: items ? [...ids].sort() : null, added };
}

export function applyTerms(db: Db, terms: Term[], forward: boolean) {
  for (const term of terms) {
    if (!forward && !same(readRole(db, term.id), term)) roleConflict();
    if (forward)
      db.prepare(
        "INSERT INTO participant_terms(id,label,name_key,revision,is_builtin,kind) VALUES(@id,@label,@name_key,@revision,@is_builtin,'role')",
      ).run(term);
    else db.prepare("DELETE FROM participant_terms WHERE id=? AND kind='role'").run(term.id);
    if (!same(readRole(db, term.id), forward ? term : undefined)) roleConflict();
  }
}

export function dependencies(db: Db, items: ParticipantData[], added: Term[]) {
  const roles = new Set(items.flatMap((i) => i.projectRoles ?? []));
  for (const term of added) roles.delete(term.id);
  const definitions = new Set(items.flatMap((i) => Object.keys(i.fieldValues)));
  return {
    terms: [...roles].map((id) => readRole(db, id) ?? roleConflict()),
    definitions: listDefinitions(db)
      .filter((d) => d.targetType === 'speaker' && (d.required || definitions.has(d.id)))
      .map(({ id, revision }) => ({ id, revision }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}

export function isConsent(db: Db, id: string) {
  return (
    db
      .prepare("SELECT 1 FROM asset_sensitivity WHERE asset_id=? AND category='consent'")
      .get(id) !== undefined
  );
}

export function verifyProof(db: Db, folder: string, e: ParticipantEvidence) {
  const { assetId, sha256, startMs, endMs } = e;
  const file = assetContentFile(db, assetId);
  if (
    !file.ready ||
    file.sha256 !== sha256 ||
    db.prepare('SELECT 1 FROM project_assets WHERE id=? AND deleted_at IS NULL').get(assetId) ===
      undefined ||
    (startMs === null
      ? endMs !== null
      : !Number.isSafeInteger(startMs) ||
        startMs < 0 ||
        endMs === null ||
        !Number.isSafeInteger(endMs) ||
        endMs <= startMs ||
        file.durationSec === null ||
        endMs > file.durationSec * 1000)
  )
    throw Error('participant proof is invalid');
  assertAssetFileDigest(managedAssetPath(folder, file.relpath), file.sha256);
  return { ...file.file, assetId, relpath: file.relpath, sha256 };
}

export function applyConsent(db: Db, ids: string[], forward: boolean) {
  for (const id of ids) {
    if (isConsent(db, id) === forward) throw Error('participant is stale');
    if (forward)
      db.prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'consent')").run(id);
    else
      db.prepare("DELETE FROM asset_sensitivity WHERE asset_id=? AND category='consent'").run(id);
    if (isConsent(db, id) !== forward) throw Error('participant proof is invalid');
  }
}
export function applyRelations(
  db: Db,
  id: string,
  prior: ParticipantData | null,
  next: ParticipantData | null,
  restoring = false,
) {
  if (!same(prior?.projectRoles ?? null, next?.projectRoles ?? null))
    writeRoles(db, id, next?.projectRoles ?? null);
  if (!same(prior?.languages ?? [], next?.languages ?? [])) {
    db.prepare('DELETE FROM person_languages WHERE person_id=?').run(id);
    for (const language of next?.languages ?? []) {
      if (
        language.id.trim() === '' ||
        (language.languageId === null) === (language.externalLabel === null) ||
        (language.acquiredAge !== null &&
          (!isParticipantYears(language.acquiredAge) || language.fromChildhood))
      )
        throw Error('participant language is invalid');
      db.prepare(
        `INSERT INTO person_languages(person_id,id,language_id,external_label,relationship,from_childhood,acquired_age,proficiency,frequency,contexts,listening,speaking,reading,writing)
        VALUES (@personId,@id,@languageId,@externalLabel,@relationship,@fromChildhood,@acquiredAge,@proficiency,@frequency,@contexts,@listening,@speaking,@reading,@writing)`,
      ).run({ ...language, personId: id, fromChildhood: Number(language.fromChildhood) });
    }
  }
  if (!same(prior?.evidence ?? [], next?.evidence ?? [])) {
    db.prepare('DELETE FROM speaker_consent_evidence WHERE speaker_id=?').run(id);
    for (const e of next?.evidence ?? []) {
      if (!isConsent(db, e.assetId)) throw Error('participant proof is invalid');
      db.prepare(
        'INSERT INTO speaker_consent_evidence(speaker_id,asset_id,original_sha256,start_ms,end_ms) VALUES (?,?,?,?,?)',
      ).run(id, e.assetId, e.sha256, e.startMs, e.endMs);
    }
  }
  if (!same(prior?.fieldValues, next?.fieldValues)) {
    db.prepare("DELETE FROM custom_field_values WHERE target_type='speaker' AND target_id=?").run(
      id,
    );
    if (!next) return;
    if (!restoring) writeRequiredFieldValues(db, 'speaker', id, next.fieldValues);
    // An existing record may legitimately predate a required field. The
    // definition revisions were checked before restoring its exact values.
    else
      for (const [definitionId, value] of Object.entries(next.fieldValues))
        setFieldValue(db, {
          definitionId,
          targetType: 'speaker',
          targetId: id,
          value,
          expectedRevision: requireDefinition(db, definitionId).revision,
        });
  }
}
