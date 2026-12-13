import {
  editHistory,
  manuscriptScope,
  removeFrames,
  withHistoryTransaction,
} from './sessionHistory';
import { earliestPurgeAt, plusUtcDays } from './retention';
import type Database from 'better-sqlite3';
import { queueUnreferencedAttachment } from './attachments';
import { mediaCleanupReady } from './mediaCleanup';
import { readStringMap } from './stringMap';

type SqliteDatabase = InstanceType<typeof Database>;

export type DeletionReminderTarget = 'manuscript' | 'media';

export interface DeletionReminder {
  id: string;
  reminderShownAt: string;
}

export interface DueDeletionReminder {
  target: DeletionReminderTarget;
  id: string;
  title: Record<string, string> | null;
  relpath: string | null;
  retainUntil: string;
  removable: boolean;
}

export function listDueDeletionReminders(db: SqliteDatabase): DueDeletionReminder[] {
  const cutoff = plusUtcDays(new Date().toISOString(), 7);
  const manuscripts = db
    .prepare(
      `SELECT id, title_json AS titleJson, retain_until AS retainUntil
       FROM manuscripts
       WHERE deleted_at IS NOT NULL AND retain_until IS NOT NULL AND retain_until <= ?
       ORDER BY retain_until, id`,
    )
    .all(cutoff) as { id: string; titleJson: string; retainUntil: string }[];
  const recordings = db
    .prepare(
      `SELECT id, relpath, retain_until AS retainUntil
       FROM media
       WHERE deleted_at IS NOT NULL AND retain_until IS NOT NULL AND retain_until <= ?
       ORDER BY retain_until, id`,
    )
    .all(cutoff) as { id: string; relpath: string; retainUntil: string }[];
  return [
    ...manuscripts.map((row) => ({
      target: 'manuscript' as const,
      id: row.id,
      title: readStringMap(row.titleJson),
      relpath: null,
      retainUntil: row.retainUntil,
      removable: false,
    })),
    ...recordings.map((row) => ({
      target: 'media' as const,
      id: row.id,
      title: null,
      relpath: row.relpath,
      retainUntil: row.retainUntil,
      removable: mediaCleanupReady(db, row.id),
    })),
  ];
}

export function showDeletionReminder(
  db: SqliteDatabase,
  target: DeletionReminderTarget,
  id: string,
): DeletionReminder {
  const table = reminderTable(target);
  const write = db.transaction(() => {
    const row = readCycle(db, table, id);
    if (row === undefined) throw new Error(`${target} is missing`);
    if (row.deletedAt === null) throw new Error(`${target} is active`);
    if (row.reminderShownAt !== null) return { id, reminderShownAt: row.reminderShownAt };
    const now = new Date().toISOString();
    if (table === 'manuscripts') {
      db.prepare(
        `UPDATE manuscripts
         SET reminder_shown_at = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NOT NULL AND reminder_shown_at IS NULL`,
      ).run(now, now, id);
    } else {
      db.prepare(
        `UPDATE media
         SET reminder_shown_at = ?
         WHERE id = ? AND deleted_at IS NOT NULL AND reminder_shown_at IS NULL`,
      ).run(now, id);
    }
    const next = readCycle(db, table, id);
    if (next?.reminderShownAt !== now) throw new Error(`${target} reminder readback failed`);
    return { id, reminderShownAt: now };
  });
  return write();
}

export function purgeSessionManuscript(
  db: SqliteDatabase,
  sessionId: string,
  id: string,
  options?: { allowEarly: true; expectedGeneration: number },
) {
  return withHistoryTransaction(db, () => {
    const result = purgeManuscript(db, id, options);
    const state = editHistory(),
      books = state.books.get(sessionId),
      scope = manuscriptScope(id);
    const book = books?.get(scope);
    if (book) {
      removeFrames(sessionId, new Set([...book.undo, ...book.redo].map((frame) => frame.frameId)));
      books?.delete(scope);
    }
    if (state.lastManuscript.get(sessionId) === id) state.lastManuscript.delete(sessionId);
    return result;
  });
}

export function purgeManuscript(
  db: SqliteDatabase,
  id: string,
  options?: { allowEarly: true; expectedGeneration: number },
): { id: string } {
  const write = db.transaction(() => {
    const row = readCycle(db, 'manuscripts', id);
    if (row === undefined) throw new Error('manuscript is missing');
    if (row.deletedAt === null || row.retainUntil === null) throw new Error('manuscript is active');
    if (options?.allowEarly && row.generation !== options.expectedGeneration)
      throw new Error('manuscript lifecycle changed');
    if (options?.allowEarly !== true) {
      if (row.reminderShownAt === null) throw new Error('reminder has not been shown');
      const now = new Date().toISOString();
      if (now < earliestPurgeAt(row.retainUntil, row.reminderShownAt)) {
        throw new Error('manuscript is inside its retention window');
      }
    }
    const running = db
      .prepare(`SELECT id FROM model_runs WHERE manuscript_id = ? AND status = 'running' LIMIT 1`)
      .get(id) as { id: string } | undefined;
    if (running) throw new Error('manuscript has a running task');
    removeOwnedRows(db, id);
    db.prepare('DELETE FROM manuscripts WHERE id = ? AND deleted_at IS NOT NULL').run(id);
    if (readCycle(db, 'manuscripts', id) !== undefined) {
      throw new Error('manuscript purge readback failed');
    }
    return { id };
  });
  return write();
}

function removeOwnedRows(db: SqliteDatabase, manuscriptId: string): void {
  db.prepare('DELETE FROM manuscript_source_alignments WHERE manuscript_id = ?').run(manuscriptId);
  db.prepare('DELETE FROM project_asset_links WHERE manuscript_id = ?').run(manuscriptId);
  db.prepare(
    'DELETE FROM layer_lane_locks WHERE layer_id IN (SELECT id FROM layers WHERE manuscript_id = ?)',
  ).run(manuscriptId);
  const units = `SELECT units.id FROM units
    JOIN layers ON layers.id = units.layer_id
    WHERE layers.manuscript_id = ?`;
  // ponytail: a span map with both ids already gone has no manuscript column, so it stays.
  db.prepare(
    `DELETE FROM unit_span_maps
     WHERE old_id IN (${units}) OR new_id IN (${units})`,
  ).run(manuscriptId, manuscriptId);
  db.prepare(
    `DELETE FROM local_id_map WHERE batch_id IN (
      SELECT reception_batches.id FROM reception_batches
      WHERE unit_id IN (${units})
    )`,
  ).run(manuscriptId);
  db.prepare(`DELETE FROM reception_batches WHERE unit_id IN (${units})`).run(manuscriptId);
  db.prepare(
    `DELETE FROM transcription_acceptances
     WHERE run_id IN (SELECT id FROM model_runs WHERE manuscript_id = ?)
        OR unit_id IN (${units})`,
  ).run(manuscriptId, manuscriptId);
  db.prepare('DELETE FROM model_runs WHERE manuscript_id = ?').run(manuscriptId);
  db.prepare(`DELETE FROM analysis_candidates WHERE unit_id IN (${units})`).run(manuscriptId);
  db.prepare(
    `DELETE FROM token_lexeme_links
     WHERE (target_type = 'token' AND target_id IN (
       SELECT tokens.id FROM tokens WHERE unit_id IN (${units})
     ))
        OR (target_type = 'morpheme' AND target_id IN (
          SELECT morphemes.id FROM morphemes
          JOIN tokens ON tokens.id = morphemes.token_id
          WHERE tokens.unit_id IN (${units})
        ))`,
  ).run(manuscriptId, manuscriptId);
  db.prepare(
    `DELETE FROM custom_field_values
     WHERE (target_type = 'manuscript' AND target_id = ?)
        OR (target_type = 'layer' AND target_id IN (
          SELECT id FROM layers WHERE manuscript_id = ?
        ))
        OR (target_type = 'unit' AND target_id IN (${units}))
        OR (target_type = 'note' AND target_id IN (
          SELECT id FROM notes WHERE manuscript_id = ?
        ))`,
  ).run(manuscriptId, manuscriptId, manuscriptId, manuscriptId);
  db.prepare('DELETE FROM notes WHERE manuscript_id = ?').run(manuscriptId);
  db.prepare(
    `DELETE FROM morphemes WHERE token_id IN (
      SELECT tokens.id FROM tokens WHERE unit_id IN (${units})
    )`,
  ).run(manuscriptId);
  db.prepare(`DELETE FROM tokens WHERE unit_id IN (${units})`).run(manuscriptId);
  const clipFiles = db
    .prepare(
      `SELECT unit_text_audios.file_id AS fileId
       FROM unit_text_audios
       JOIN unit_texts ON unit_texts.id = unit_text_audios.unit_text_id
       WHERE unit_texts.unit_id IN (${units})`,
    )
    .all(manuscriptId) as { fileId: string }[];
  db.prepare(`DELETE FROM unit_texts WHERE unit_id IN (${units})`).run(manuscriptId);
  for (const clip of clipFiles) queueUnreferencedAttachment(db, clip.fileId);
  db.prepare(`DELETE FROM unit_text_drafts WHERE unit_id IN (${units})`).run(manuscriptId);
  db.prepare(`DELETE FROM unit_time_drafts WHERE unit_id IN (${units})`).run(manuscriptId);
  db.prepare(`DELETE FROM text_save_receipts WHERE unit_id IN (${units})`).run(manuscriptId);
  db.prepare(
    `DELETE FROM units WHERE layer_id IN (SELECT id FROM layers WHERE manuscript_id = ?)`,
  ).run(manuscriptId);
  db.prepare(
    `DELETE FROM points WHERE layer_id IN (SELECT id FROM layers WHERE manuscript_id = ?)`,
  ).run(manuscriptId);
  db.prepare('DELETE FROM layer_links WHERE manuscript_id = ?').run(manuscriptId);
  db.prepare(
    'DELETE FROM layer_languages WHERE layer_id IN (SELECT id FROM layers WHERE manuscript_id = ?)',
  ).run(manuscriptId);
  db.prepare('DELETE FROM manuscript_languages WHERE manuscript_id = ?').run(manuscriptId);
  const deleteLeaf = db.prepare(
    `DELETE FROM layers
     WHERE manuscript_id = ?
       AND NOT EXISTS (
         SELECT 1 FROM layers AS child
         WHERE child.parent_id = layers.id AND child.manuscript_id = layers.manuscript_id
       )`,
  );
  for (;;) {
    const before = db
      .prepare('SELECT COUNT(*) AS n FROM layers WHERE manuscript_id = ?')
      .get(manuscriptId) as { n: number };
    deleteLeaf.run(manuscriptId);
    const left = db
      .prepare('SELECT COUNT(*) AS n FROM layers WHERE manuscript_id = ?')
      .get(manuscriptId) as { n: number };
    if (left.n === 0) return;
    if (left.n === before.n) throw new Error('manuscript layers are cyclic');
  }
}

function reminderTable(target: DeletionReminderTarget): 'manuscripts' | 'media' {
  if (target === 'manuscript') return 'manuscripts';
  if (target === 'media') return 'media';
  const unreachable: never = target;
  return unreachable;
}

function readCycle(
  db: SqliteDatabase,
  table: 'manuscripts' | 'media',
  id: string,
):
  | {
      generation?: number;
      deletedAt: string | null;
      retainUntil: string | null;
      reminderShownAt: string | null;
    }
  | undefined {
  const sql =
    table === 'manuscripts'
      ? `SELECT deleted_at AS deletedAt, retain_until AS retainUntil,
                reminder_shown_at AS reminderShownAt, lifecycle_generation AS generation
         FROM manuscripts WHERE id = ?`
      : `SELECT deleted_at AS deletedAt, retain_until AS retainUntil,
                reminder_shown_at AS reminderShownAt
         FROM media WHERE id = ?`;
  return db.prepare(sql).get(id) as
    | {
        generation?: number;
        deletedAt: string | null;
        retainUntil: string | null;
        reminderShownAt: string | null;
      }
    | undefined;
}
