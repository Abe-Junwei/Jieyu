import type Database from 'better-sqlite3';
import { readAssetSensitivity } from './projectAssetSensitivity';
import type { HistoryBook } from './sessionHistory';

// Resolve the current short label only. Undoing a consent link can remove
// its live classification while a redo step still holds that proof.
export function historyMaterialReader(db: InstanceType<typeof Database>, project?: HistoryBook) {
  const sensitive = readAssetSensitivity(db);
  const proofs = new Set<string>();
  for (const { edit } of [...(project?.undo ?? []), ...(project?.redo ?? [])]) {
    if (edit.kind === 'participant')
      for (const file of edit.undo.proofFiles) proofs.add(file.sha256);
  }
  const label = db.prepare(`
    SELECT a.display_name AS label, COALESCE(m.sha256,f.sha256,s.sha256) AS digest
    FROM project_assets a
    LEFT JOIN media m ON m.id=a.media_id
    LEFT JOIN attachment_files f ON f.id=a.file_id
    LEFT JOIN project_source_files s ON s.id=a.source_file_id
    WHERE a.id=? AND a.deleted_at IS NULL AND m.deleted_at IS NULL`);
  const read = (id: string) => {
    if (sensitive.has(id)) return;
    const row = label.get(id) as { label: string; digest: string | null } | undefined;
    if (
      row?.digest == null ||
      row.digest === '' ||
      proofs.has(row.digest) ||
      /[\\/\r\n]/.test(row.label)
    )
      return;
    return row.label;
  };
  const names = new Map<string, string | undefined>();
  return (id: string) => {
    if (!names.has(id)) names.set(id, read(id));
    return names.get(id);
  };
}
