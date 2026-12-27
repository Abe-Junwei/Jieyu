import type Database from 'better-sqlite3';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';

// Deliberately detached notes can outlive the target. Active anchors must
// match the full ownership chain, not just an existing object in another text.
function orphanNotes(db: InstanceType<typeof Database>) {
  const row = db
    .prepare(
      `
 SELECT count(*) AS count FROM notes n
 LEFT JOIN project p ON p.id=n.project_id
 LEFT JOIN manuscripts m ON m.id=n.manuscript_id
 LEFT JOIN layers l ON l.id=n.layer_id AND l.manuscript_id=m.id
 LEFT JOIN units u ON u.id=n.unit_id
 LEFT JOIN layers ul ON ul.id=u.layer_id AND ul.manuscript_id=m.id
 LEFT JOIN unit_texts t ON t.id=n.unit_text_id AND t.unit_id=u.id
 LEFT JOIN tokens tok ON tok.id=n.token_id AND tok.unit_id=u.id
 LEFT JOIN morphemes morph ON morph.id=n.morpheme_id AND morph.token_id=tok.id
 WHERE n.attachment='active' AND (
 (n.project_id IS NOT NULL AND p.id IS NULL) OR
 (n.manuscript_id IS NOT NULL AND m.id IS NULL) OR
 (n.layer_id IS NOT NULL AND l.id IS NULL) OR
 (n.unit_id IS NOT NULL AND ul.id IS NULL) OR
 (n.unit_text_id IS NOT NULL AND t.id IS NULL) OR
 (n.token_id IS NOT NULL AND tok.id IS NULL) OR
 (n.morpheme_id IS NOT NULL AND morph.id IS NULL) OR
 (n.node_id IS NOT NULL AND NOT EXISTS (
 SELECT 1 FROM json_each(CASE WHEN json_valid(u.analysis_graph_json) THEN u.analysis_graph_json END,'$.nodes') j
 WHERE CASE WHEN j.type='object' THEN json_extract(j.value,'$.id') END=n.node_id
 )))`,
    )
    .get() as { count: number };
  return row.count;
}

export function projectDoctor(db: InstanceType<typeof Database>) {
  // Never copy SQLite messages or arbitrary row identifiers into diagnostics.
  const version = db.pragma('user_version', { simple: true }) as number;
  const integrity = db.pragma('integrity_check') as { integrity_check: string }[];
  const integrityErrors = integrity.filter((row) => row.integrity_check !== 'ok').length;
  const foreignKeyErrors = (
    db.prepare('SELECT count(*) AS count FROM pragma_foreign_key_check').get() as { count: number }
  ).count;
  const orphanNoteCount = orphanNotes(db);
  return {
    version,
    integrityErrors,
    foreignKeyErrors,
    orphanNoteCount,
    ok:
      version === DESKTOP_PROJECT_USER_VERSION &&
      integrityErrors === 0 &&
      foreignKeyErrors === 0 &&
      orphanNoteCount === 0,
  };
}
