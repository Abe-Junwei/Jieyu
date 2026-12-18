import { assertAssetOrthographies, type PackageFiles } from './assetOrthography';
import { PROJECT_ASSET_RETENTION_DAYS } from './retention';
import { assetPurgePending } from './projectAssetPurgeReceipt';
import type Database from 'better-sqlite3';
import type { ProjectAssetRow } from './projectAssets';
type Sqlite = InstanceType<typeof Database>;
export function assertProjectAssetIntegrity(db: Sqlite, files?: PackageFiles): void {
  assertAssetOrthographies(db, files);
  const iso = (value: string) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString() === value;
  };
  const rows = db.prepare('SELECT * FROM project_assets').all() as ProjectAssetRow[];
  for (const row of rows) {
    if (![row.created_at, row.updated_at].every(iso)) throw new Error('asset date is invalid');
    if (row.media_qualification_status === 'ready') {
      const media = db.prepare('SELECT duration FROM media WHERE id=?').get(row.media_id) as
        { duration: number } | undefined;
      if (!media || !Number.isFinite(media.duration) || media.duration <= 0)
        throw new Error('asset media qualification is invalid');
    }
    if (row.deleted_at !== null) {
      const retained = new Date(row.deleted_at);
      retained.setUTCDate(retained.getUTCDate() + PROJECT_ASSET_RETENTION_DAYS);
      if (
        !iso(row.deleted_at) ||
        row.retain_until === null ||
        !iso(row.retain_until) ||
        retained.toISOString() !== row.retain_until ||
        (row.reminder_shown_at !== null &&
          (!iso(row.reminder_shown_at) || row.reminder_shown_at < row.deleted_at))
      )
        throw new Error('asset retention is invalid');
    }
  }
  if (
    db
      .prepare(
        `SELECT 1 FROM project_asset_links l JOIN lexemes x ON x.id=l.lexeme_id WHERE x.kind<>'entry'
    LIMIT 1`,
      )
      .get() !== undefined
  )
    throw new Error('asset reference is invalid');
  const unavailable = db
    .prepare(
      `SELECT a.*,f.state AS cleanup_state,NULL AS cleanup_id FROM project_assets a JOIN attachment_files f ON f.id=a.file_id WHERE f.state<>'ready'
    UNION ALL SELECT a.*,f.state,NULL FROM project_assets a JOIN project_source_files f ON f.id=a.source_file_id WHERE f.state<>'ready'
    UNION ALL SELECT a.*,c.state,c.id FROM project_assets a JOIN media_cleanups c ON c.media_id=a.media_id WHERE c.state IN ('intent','unknown')`,
    )
    .all() as (ProjectAssetRow & { cleanup_state: string; cleanup_id: string | null })[];
  for (const row of unavailable)
    if (
      !['cleanup_unknown', 'unknown'].includes(row.cleanup_state) ||
      !assetPurgePending(db, row, row.cleanup_id ?? undefined) ||
      db.prepare('SELECT 1 FROM project_asset_links WHERE asset_id=? LIMIT 1').get(row.id) !==
        undefined
    )
      throw new Error('asset reference is invalid');
  const provenance = db
    .prepare(
      `SELECT provenance_json FROM unit_texts WHERE json_extract(provenance_json,'$.relpath') LIKE 'sources/%'
    UNION ALL SELECT provenance_json FROM lexemes WHERE json_extract(provenance_json,'$.relpath') LIKE 'sources/%'`,
    )
    .all() as { provenance_json: string }[];
  for (const row of provenance) {
    const value = JSON.parse(row.provenance_json) as { relpath: string; sha256?: unknown };
    if (
      db
        .prepare(
          "SELECT 1 FROM project_source_files WHERE relpath=? AND sha256=? AND state='ready'",
        )
        .get(value.relpath, typeof value.sha256 === 'string' ? value.sha256 : '') === undefined
    )
      throw new Error('source file registration is invalid');
  }
}
