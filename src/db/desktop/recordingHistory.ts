import type Database from 'better-sqlite3';
import { retainReferencedAttachment, queueUnreferencedAttachment } from './attachments';
import { audiosOfText, insertTextAudio } from './unitTextAudios';

type Db = InstanceType<typeof Database>;
type Target = { unitId: string; layerId: string };

export function recordingState(db: Db, { unitId, layerId }: Target) {
  // Restoring a deleted unit advances form_revision even when the carrier is unchanged.
  const text = db
    .prepare(
      `SELECT t.id,t.role,t.updated_at,t.body,t.provenance_json,t.form_ranges_json,
              t.ungrammatical,t.actual_form,t.target_form,t.self_certainty
       FROM unit_texts t JOIN layers l ON l.id=t.layer_id
 WHERE t.unit_id=? AND t.layer_id=? AND t.role=l.content_type`,
    )
    .get(unitId, layerId) as { id: string; role: string; updated_at: string } | undefined;
  return text ? { text, clips: audiosOfText(db, text.id) } : null;
}
export type RecordingUndo = Target & {
  manuscriptId: string;
  before: ReturnType<typeof recordingState>;
  after: NonNullable<ReturnType<typeof recordingState>>;
};

export function replayRecording(db: Db, undo: RecordingUndo, redo: boolean) {
  const { unitId, layerId, before, after } = undo;
  const current = recordingState(db, undo);
  const target = redo ? after : before;
  if (
    JSON.stringify(current) !== JSON.stringify(redo ? before : after) ||
    db
      .prepare(
        `SELECT 1 FROM layer_links h JOIN units u ON u.layer_id=h.host_layer_id
 JOIN layers l ON l.id=h.layer_id WHERE u.id=? AND l.id=? AND l.deleted_at IS NULL AND l.manuscript_id=? AND l.content_type=? AND h.is_preferred=1`,
      )
      .get(unitId, layerId, undo.manuscriptId, after.text.role) === undefined
  )
    throw new Error('recording history is stale');
  if (current) {
    db.prepare('DELETE FROM unit_text_audios WHERE unit_text_id=?').run(current.text.id);
    if (!target) db.prepare('DELETE FROM unit_texts WHERE id=?').run(current.text.id);
  } else {
    db.prepare(
      `INSERT INTO unit_texts (id,unit_id,layer_id,role,body,updated_at) VALUES (?,?,?,?,'',?)`,
    ).run(after.text.id, unitId, layerId, after.text.role, after.text.updated_at);
  }
  for (const clip of target?.clips ?? []) {
    if (
      db
        .prepare(
          "SELECT 1 FROM attachment_files WHERE id=? AND state IN ('ready','cleanup_pending')",
        )
        .get(clip.file_id) === undefined
    )
      throw new Error('recording file unavailable');
    insertTextAudio(db, clip);
    retainReferencedAttachment(db, clip.file_id);
  }
  for (const clip of current?.clips ?? []) queueUnreferencedAttachment(db, clip.file_id);
}
