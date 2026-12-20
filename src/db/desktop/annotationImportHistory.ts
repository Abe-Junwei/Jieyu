import type Database from 'better-sqlite3';
import { fieldReferenceIds } from './personReferences';
import { speakerReferenced, restoreProfileRevision } from './speakerHistory';
import { manuscriptScope } from './sessionHistory';
import { writeRequiredFieldValues } from './customFields';
import { editDigest } from './editReceipts';

type Db = InstanceType<typeof Database>;
type Row = Record<string, unknown>;
type Person = { id: string; profile: Row; units: string[] };

function fail(): never {
  throw Error('annotation import is stale');
}

// These rows are private session history, never part of an application receipt or backup.
function snapshot(db: Db, manuscriptId: string, id: string): Person {
  const profile = db.prepare('SELECT * FROM speakers WHERE id=?').get(id) as Row | undefined;
  const units = (
    db
      .prepare(
        'SELECT u.id FROM units u JOIN layers l ON l.id=u.layer_id WHERE l.manuscript_id=? AND u.speaker_id=? ORDER BY u.id',
      )
      .all(manuscriptId, id) as { id: string }[]
  ).map((u) => u.id);
  if (!profile || units.length === 0) fail();
  return { id, profile, units };
}

export function captureImportedPeople(db: Db, manuscriptId: string, ids: string[]): Person[] {
  return ids.map((id) => snapshot(db, manuscriptId, id));
}

export function retractImportedPeople(
  db: Db,
  manuscriptId: string,
  sessionId: string,
  people: Person[],
) {
  const current = people.map((person) => {
    const stored = snapshot(db, manuscriptId, person.id);
    if (
      editDigest('importedPerson', { person }) !== editDigest('importedPerson', { person: stored })
    )
      fail();
    return stored;
  });
  for (const { id, units } of current) {
    const detach = db.prepare(
      'UPDATE units SET speaker_id=NULL,interlocutor_revision=interlocutor_revision+1 WHERE id=? AND speaker_id=?',
    );
    for (const unit of units) {
      detach.run(unit, id);
      if (
        db.prepare('SELECT 1 FROM units WHERE id=? AND speaker_id IS NULL').get(unit) === undefined
      )
        fail();
    }
  }
  // A failed check rolls back the detachments as well. Never delete reused profiles.
  // The imported transcript shares this frame and is inaccessible until its redo.
  // Every other transcript must retain the people needed by either history stack.
  const own = manuscriptScope(manuscriptId);
  if (current.some(({ id }) => speakerReferenced(db, sessionId, id, own))) fail();
  for (const { id } of current) {
    db.prepare('DELETE FROM speakers WHERE id=?').run(id);
    if (db.prepare('SELECT id FROM speakers WHERE id=?').get(id) !== undefined) fail();
  }
  return current;
}

export function restoreImportedPeople(
  db: Db,
  manuscriptId: string,
  sessionId: string,
  people: Person[],
) {
  for (const person of people) {
    const { id, profile, units } = person;
    if (
      db.prepare('SELECT id FROM speakers WHERE id=? OR code_key=?').get(id, profile.code_key) !==
      undefined
    )
      fail();
    const restored = restoreProfileRevision(
      db,
      sessionId,
      id,
      Number(profile.profile_revision),
      String(profile.updated_at),
    );
    profile.profile_revision = restored.profileRevision;
    profile.updated_at = restored.updatedAt;
    // Column names originate in snapshot() on this connection. Import only creates
    // bare profiles. A new requirement must block redo just as it would creation.
    const columns = Object.keys(profile);
    db.prepare(
      `INSERT INTO speakers(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`,
    ).run(...Object.values(profile));
    writeRequiredFieldValues(db, 'speaker', id, undefined);
    const assign = db.prepare(
      'UPDATE units SET speaker_id=?,interlocutor_revision=interlocutor_revision+1 WHERE id=? AND speaker_id IS NULL',
    );
    for (const unit of units) assign.run(id, unit);
    const stored = snapshot(db, manuscriptId, id);
    if (editDigest('restorePerson', { stored }) !== editDigest('restorePerson', { stored: person }))
      fail();
  }
}

export function markRetracted(db: Db, id: string, state: 0 | 1) {
  db.prepare(
    'UPDATE manuscripts SET import_retracted=? WHERE id=? AND import_retracted=? AND deleted_at IS NOT NULL',
  ).run(state, id, 1 - state);
  if (
    db.prepare('SELECT 1 FROM manuscripts WHERE id=? AND import_retracted=?').get(id, state) ===
    undefined
  )
    fail();
}

// Check an entire imported transcript in one scan, even if it created no profiles.
export function checkImportedReferences(db: Db, id: string) {
  if (
    db
      .prepare(
        `WITH ownedLayers AS (SELECT id FROM layers WHERE manuscript_id=@id),
 ownedUnits AS (SELECT id FROM units WHERE layer_id IN ownedLayers),
 ownedTexts AS (SELECT id FROM unit_texts WHERE layer_id IN ownedLayers),
 owned AS (SELECT @id AS id UNION ALL SELECT id FROM ownedLayers UNION ALL SELECT id FROM ownedUnits
 UNION ALL SELECT id FROM ownedTexts UNION ALL SELECT id FROM points WHERE layer_id IN ownedLayers)
 SELECT 1 FROM (${fieldReferenceIds}) WHERE id IN owned
 UNION ALL SELECT 1 FROM analysis_candidates WHERE unit_id IN ownedUnits
 UNION ALL SELECT 1 FROM notes WHERE layer_id IN ownedLayers OR unit_id IN ownedUnits OR unit_text_id IN ownedTexts
 UNION ALL SELECT 1 FROM manuscript_people WHERE owner_id=@id
 UNION ALL SELECT 1 FROM manuscript_terms WHERE owner_id=@id
 UNION ALL SELECT 1 FROM unit_text_language_ranges WHERE text_id IN ownedTexts
 UNION ALL SELECT 1 FROM unit_text_audios WHERE unit_text_id IN ownedTexts
 UNION ALL SELECT 1 FROM unit_span_maps WHERE old_id IN ownedUnits OR new_id IN ownedUnits
 LIMIT 1`,
      )
      .get({ id }) !== undefined
  )
    fail();
}
