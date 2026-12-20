import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';

type Db = InstanceType<typeof Database>;
type Cloud = 'unknown' | 'deny' | 'allow';

function stale(): never {
  throw new Error('manuscript source permission is stale');
}

export function directTextState(db: Db, id: string, history = false) {
  const row = db
    .prepare(
      `SELECT deleted_at IS NOT NULL AS deleted, direct_text AS direct,cloud_processing AS cloud,asset_id AS source,
      lifecycle_generation AS lifecycle,metadata_revision AS revision,
      EXISTS(SELECT 1 FROM manuscript_source_alignments WHERE manuscript_id=m.id) AS pending
      FROM manuscripts m WHERE id=?`,
    )
    .get(id) as
    | {
        deleted: number;
        direct: 0 | 1;
        cloud: Cloud;
        source: string | null;
        lifecycle: number;
        revision: number;
        pending: number;
      }
    | undefined;
  if (!row || (!history && row.deleted !== 0)) stale();
  const assets = db
    .prepare(
      `
    SELECT ${assetColumns},l.id AS link,l.revision AS linkRevision
    FROM ${assetTables} LEFT JOIN project_asset_links l ON l.asset_id=a.id AND l.manuscript_id=@id
    WHERE a.id IN (SELECT @source UNION ALL SELECT asset_id FROM project_asset_links WHERE manuscript_id=@id)
    ORDER BY a.id,l.id`,
    )
    .all({ id, source: row.source }) as Record<string, unknown>[];
  const identities = assets.map(
    ({ metadata_revision: _revision, linkRevision: _link, ...rest }) => rest,
  );
  return {
    ...row,
    assets: editDigest('directTextAssets', { assets }),
    identities: editDigest('directTextFiles', { identities }),
    linked: assets.length > 0,
  };
}

const assetColumns = `a.id,a.media_id,a.file_id,a.source_file_id,a.metadata_revision,a.lifecycle_generation,a.deleted_at,
  coalesce(m.sha256,f.sha256,s.sha256) AS sha256,coalesce(m.relpath,f.relpath,s.relpath) AS relpath,
  coalesce(f.state,s.state) AS state,m.deleted_at AS media_deleted`;
const assetTables = `project_assets a LEFT JOIN media m ON m.id=a.media_id
  LEFT JOIN attachment_files f ON f.id=a.file_id LEFT JOIN project_source_files s ON s.id=a.source_file_id`;

function targetState(db: Db, id: string) {
  const asset =
    db.prepare(`SELECT ${assetColumns} FROM ${assetTables} WHERE a.id=?`).get(id) ?? null;
  return editDigest('directTextTarget', { asset });
}

export interface DirectTextChange {
  id: string;
  cloud: Cloud;
  expected: ReturnType<typeof directTextState>;
  initial: ReturnType<typeof directTextState>;
  target: string;
  detachedTarget?: string;
}

// Only creation commands can establish eligibility. Losing it and binding the source
// are in the same transaction, before the asset_id CHECK is evaluated.
export function suspendDirectText(
  db: Db,
  id: string,
  target: string,
): DirectTextChange | undefined {
  const before = directTextState(db, id);
  if (before.direct === 0) return;
  if (before.linked || before.pending !== 0 || before.source !== null) stale();
  setPermission(db, id, before, 0, 'unknown');
  return { id, cloud: before.cloud, initial: before, target, expected: directTextState(db, id) };
}

function setPermission(
  db: Db,
  id: string,
  before: DirectTextChange['expected'],
  direct: 0 | 1,
  cloud: Cloud,
) {
  db.prepare(
    `UPDATE manuscripts SET direct_text=?,cloud_processing=?,metadata_revision=metadata_revision+1,
    updated_at=? WHERE id=? AND metadata_revision=? AND lifecycle_generation=? AND asset_id IS NULL`,
  ).run(direct, cloud, new Date().toISOString(), id, before.revision, before.lifecycle);
  const stored = directTextState(db, id);
  if (stored.direct !== direct || stored.cloud !== cloud || stored.revision !== before.revision + 1)
    stale();
}

export function checkDirectText(db: Db, change?: DirectTextChange) {
  if (
    change &&
    (JSON.stringify(directTextState(db, change.id)) !== JSON.stringify(change.expected) ||
      (change.detachedTarget !== undefined &&
        change.detachedTarget !== targetState(db, change.target)))
  )
    stale();
}

export function afterBinding(db: Db, change?: DirectTextChange) {
  if (!change) return;
  const stored = directTextState(db, change.id);
  if (stored.direct !== 0 || stored.cloud !== 'unknown' || !stored.linked) stale();
  delete change.detachedTarget;
  change.expected = stored;
}

// No inference from a null source. Only an authenticated in-session undo may restore a grant.
export function restoreDirectText(db: Db, change?: DirectTextChange) {
  if (!change) return;
  const current = directTextState(db, change.id);
  if (
    current.linked ||
    current.pending !== 0 ||
    current.source !== null ||
    current.direct !== 0 ||
    current.cloud !== 'unknown'
  )
    stale();
  setPermission(db, change.id, current, 1, change.cloud);
  change.expected = directTextState(db, change.id);
  change.detachedTarget = targetState(db, change.target);
}
