import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { assetContentFile } from './projectAssetContent';
import { rememberAssetChange } from './projectAssetHistory';
import {
  assetFileOf,
  getProjectAsset,
  type AssetEdit,
  type AssetSnapshot,
  type ProjectAssetRow,
} from './projectAssets';
import { plusUtcDays, PROJECT_ASSET_RETENTION_DAYS } from './retention';
type Sqlite = InstanceType<typeof Database>;
export interface AssetLifecycleEdit extends AssetEdit {
  assetExpectedGeneration: number;
}
export interface AssetUsage {
  consentAssetIds: string[];
  links: AssetSnapshot['links'];
  manuscriptIds: string[];
  sourceIds: string[];
  unitTextAudioIds: string[];
  unitTextIds: string[];
  lexemeIds: string[];
}
export function projectAssetUsage(db: Sqlite, assetId: string): AssetUsage {
  const snapshot = getProjectAsset(db, assetId),
    file = assetFileOf(snapshot.asset);
  const ids = (sql: string, value: string) =>
    (db.prepare(sql).all(value) as { id: string }[]).map((row) => row.id);
  const usage: AssetUsage = {
    // Report only the requested asset, never the identities behind a consent record.
    consentAssetIds: ids(
      'SELECT DISTINCT asset_id AS id FROM speaker_consent_evidence WHERE asset_id=?',
      assetId,
    ),
    links: snapshot.links,
    manuscriptIds: [],
    sourceIds: [],
    unitTextAudioIds: [],
    unitTextIds: [],
    lexemeIds: [],
  };
  if (file.kind === 'media') {
    usage.manuscriptIds = (
      db
        .prepare(
          `SELECT id FROM manuscripts WHERE asset_id=?
           UNION SELECT manuscript_id FROM manuscript_source_alignments WHERE original_asset_id=?
           ORDER BY id`,
        )
        .all(assetId, assetId) as { id: string }[]
    ).map((row) => row.id);
    usage.sourceIds = ids('SELECT id FROM sources WHERE media_id=? ORDER BY id', file.id);
  } else if (file.kind === 'attachment')
    usage.unitTextAudioIds = ids(
      'SELECT id FROM unit_text_audios WHERE file_id=? ORDER BY id',
      file.id,
    );
  else {
    const { relpath } = assetContentFile(db, assetId);
    usage.unitTextIds = ids(
      "SELECT id FROM unit_texts WHERE json_extract(provenance_json,'$.relpath')=? ORDER BY id",
      relpath,
    );
    usage.lexemeIds = ids(
      "SELECT id FROM lexemes WHERE json_extract(provenance_json,'$.relpath')=? ORDER BY id",
      relpath,
    );
  }
  return usage;
}
export function assetHasUsage(usage: AssetUsage): boolean {
  return Object.values(usage).some((rows) => rows.length > 0);
}
export function previewAssetDeletion(db: Sqlite, assetId: string) {
  const snapshot = getProjectAsset(db, assetId),
    usage = projectAssetUsage(db, assetId),
    asset = snapshot.asset;
  return {
    snapshot,
    usage,
    canDelete: asset.deleted_at === null && !assetHasUsage(usage),
    purgeAfter: asset.retain_until,
  };
}
function checked(db: Sqlite, input: AssetLifecycleEdit): AssetSnapshot {
  const before = getProjectAsset(db, input.assetId);
  if (before.asset.metadata_revision !== input.assetExpectedRevision)
    throw new Error('asset revision conflict');
  if (before.asset.lifecycle_generation !== input.assetExpectedGeneration)
    throw new Error('asset lifecycle changed');
  return before;
}
export function changeAssetLifecycle(
  db: Sqlite,
  sessionId: string | null,
  input: AssetLifecycleEdit,
  action: 'delete' | 'restore',
): AssetSnapshot {
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: `assets.${action}`,
      payload: { ...input },
      manuscriptId: () => null,
    },
    () => {
      const before = checked(db, input);
      if (action === 'delete') {
        if (before.asset.deleted_at !== null) throw new Error('asset is deleted');
        if (assetHasUsage(projectAssetUsage(db, input.assetId)))
          throw new Error('asset is still referenced');
        const now = new Date().toISOString();
        db.prepare(
          `UPDATE project_assets SET deleted_at=?,retain_until=?,reminder_shown_at=NULL,metadata_revision=metadata_revision+1,lifecycle_generation=lifecycle_generation+1 WHERE id=?`,
        ).run(now, plusUtcDays(now, PROJECT_ASSET_RETENTION_DAYS), input.assetId);
      } else {
        if (before.asset.deleted_at === null) throw new Error('asset is active');
        if (!assetContentFile(db, input.assetId).ready) throw new Error('asset file is unresolved');
        db.prepare(
          `UPDATE project_assets SET deleted_at=NULL,retain_until=NULL,reminder_shown_at=NULL,metadata_revision=metadata_revision+1,lifecycle_generation=lifecycle_generation+1 WHERE id=?`,
        ).run(input.assetId);
      }
      if (sessionId !== null) rememberAssetChange(db, sessionId, before, input.assetId);
      return getProjectAsset(db, input.assetId);
    },
  );
}
export function listAssetReminders(db: Sqlite): ProjectAssetRow[] {
  return db
    .prepare(
      'SELECT * FROM project_assets WHERE deleted_at IS NOT NULL AND retain_until<=? ORDER BY retain_until,id',
    )
    .all(plusUtcDays(new Date().toISOString(), 7)) as ProjectAssetRow[];
}
/** Called only after the reminder was actually displayed, never while listing or refreshing. */
export function showAssetReminder(db: Sqlite, input: AssetLifecycleEdit): AssetSnapshot {
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: 'assets.reminder',
      payload: { ...input },
      manuscriptId: () => null,
    },
    () => {
      const before = checked(db, input),
        asset = before.asset,
        now = new Date().toISOString();
      if (asset.deleted_at === null || asset.retain_until === null)
        throw new Error('asset is active');
      if (asset.retain_until > plusUtcDays(now, 7)) throw new Error('asset reminder is not due');
      if (asset.reminder_shown_at === null)
        db.prepare('UPDATE project_assets SET reminder_shown_at=? WHERE id=?').run(
          now,
          input.assetId,
        );
      return getProjectAsset(db, input.assetId);
    },
  );
}
