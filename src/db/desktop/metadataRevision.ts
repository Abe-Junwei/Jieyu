import type Database from 'better-sqlite3';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';

/** Non-form custom-field writes must invalidate any open project/manuscript information form. */
export function touchMetadataRevision(
  db: InstanceType<typeof Database>,
  kind: string,
  id: string,
): void {
  if (DESKTOP_PROJECT_USER_VERSION < 37 || (kind !== 'project' && kind !== 'manuscript')) return;
  const table = kind === 'project' ? 'project' : 'manuscripts';
  const row = db.prepare(`SELECT metadata_revision FROM ${table} WHERE id=?`).get(id) as
    { metadata_revision: number } | undefined;
  if (!row || row.metadata_revision >= Number.MAX_SAFE_INTEGER)
    throw new Error('metadata revision is exhausted');
  db.prepare(
    `UPDATE ${table} SET metadata_revision=metadata_revision+1,updated_at=? WHERE id=?`,
  ).run(new Date().toISOString(), id);
}
