import type Database from 'better-sqlite3';
import { inspectEditReceipt } from './editReceipts';
import type { ProjectAssetRow } from './projectAssets';
/** Only a matching durable purge attempt can explain an unavailable retained file on reopen. */
export function assetPurgePending(
  db: InstanceType<typeof Database>,
  asset: ProjectAssetRow,
  cleanupId?: string,
): boolean {
  if (asset.deleted_at === null || asset.reminder_shown_at === null) return false;
  const rows = db
    .prepare(
      `SELECT operation_id FROM edit_receipts WHERE kind='assets.purge' AND json_extract(result_json,'$.assetId')=? AND json_extract(result_json,'$.state')='unknown'`,
    )
    .all(asset.id) as { operation_id: string }[];
  return rows.some(
    (row) =>
      (cleanupId === undefined || cleanupId === row.operation_id) &&
      inspectEditReceipt(db, {
        operationId: row.operation_id,
        kind: 'assets.purge',
        payload: {
          assetId: asset.id,
          assetExpectedRevision: asset.metadata_revision,
          assetExpectedGeneration: asset.lifecycle_generation,
        },
      }).status === 'committed',
  );
}
