import type Database from 'better-sqlite3';
import type { RecipientSelection } from '../../desktop/speakerAssignmentBasis';

type Db = InstanceType<typeof Database>;

// Resolve the owner within the same SQLite statement as the projection. UNION bounds
// traversal even if an untrusted library contains a cycle before integrity checks.
export const recipientProjection = `units.interlocutor_revision,
  (WITH RECURSIVE chain(id,parent) AS (
    SELECT units.id,units.parent_unit_id
    UNION SELECT p.id,p.parent_unit_id FROM units p JOIN chain ON p.id=chain.parent
  ) SELECT json_object('audience',owner.audience,'recipientIds',
     json((SELECT json_group_array(person_id ORDER BY person_id)
      FROM unit_recipients WHERE unit_id=owner.id)))
    FROM chain JOIN units owner ON owner.id=chain.id WHERE chain.parent IS NULL) AS selection`;

export function readRecipients(db: Db, id: string) {
  const row = db
    .prepare(`SELECT ${recipientProjection}, speaker_id, parent_unit_id FROM units WHERE id=?`)
    .get(id) as
    | {
        selection: string;
        interlocutor_revision: number;
        speaker_id: string | null;
        parent_unit_id: string | null;
      }
    | undefined;
  if (row?.selection == null) throw Error('unit owner is missing');
  return {
    ...(JSON.parse(row.selection) as RecipientSelection),
    interlocutorRevision: row.interlocutor_revision,
    speakerId: row.speaker_id,
    parentUnitId: row.parent_unit_id,
  };
}
export function recipientsOf(unit: Partial<RecipientSelection>): RecipientSelection {
  return { audience: unit.audience ?? null, recipientIds: unit.recipientIds ?? [] };
}
export function equalRecipients(a: Partial<RecipientSelection>, b: Partial<RecipientSelection>) {
  return JSON.stringify(recipientsOf(a)) === JSON.stringify(recipientsOf(b));
}
export function writeRecipients(db: Db, id: string, selection: RecipientSelection) {
  if (selection.audience !== null)
    db.prepare('UPDATE units SET audience=? WHERE id=?').run(selection.audience, id);
  const insert = db.prepare('INSERT INTO unit_recipients(unit_id,person_id) VALUES(?,?)');
  for (const person of selection.recipientIds) insert.run(id, person);
  if (!equalRecipients(readRecipients(db, id), selection)) throw Error('recipient readback failed');
}
