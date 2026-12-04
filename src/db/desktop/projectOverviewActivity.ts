import type Database from 'better-sqlite3';

/** Current rows plus the manuscript activity stamp retain destructive edit/undo/redo activity. */
export function readOverviewActivity(db: InstanceType<typeof Database>): Map<string, string> {
  const rows = db
    .prepare(
      `WITH activity(manuscript_id, stamp) AS (
    SELECT id, updated_at FROM manuscripts WHERE deleted_at IS NULL
    UNION ALL SELECT manuscript_id, updated_at FROM layers
    UNION ALL SELECT l.manuscript_id, u.updated_at FROM units u JOIN layers l ON l.id=u.layer_id
    UNION ALL SELECT l.manuscript_id, t.updated_at FROM unit_texts t JOIN units u ON u.id=t.unit_id JOIN layers l ON l.id=u.layer_id
    UNION ALL SELECT manuscript_id, updated_at FROM notes WHERE manuscript_id IS NOT NULL
    UNION ALL SELECT manuscript_id, committed_at FROM edit_receipts WHERE manuscript_id IS NOT NULL
  ) SELECT manuscript_id, MAX(stamp) AS stamp FROM activity
    WHERE strftime('%Y-%m-%dT%H:%M:%fZ',stamp)=stamp GROUP BY manuscript_id`,
    )
    .all() as { manuscript_id: string; stamp: string }[];
  return new Map(rows.map((row) => [row.manuscript_id, row.stamp]));
}
