import { assertIdentifierIntegrity, type Origin } from './projectIdentifiers';
import { retargetBatch } from './fieldworkBatchHistory';
import { retargetMetadataHistory } from './projectMetadata';
import { materialScopes, replayMaterial, type ReplayContext } from './materialHistory';
import type { MaterialChange } from './materialRelations';
import {
  checkDirectText,
  afterBinding,
  restoreDirectText,
  suspendDirectText,
  type DirectTextChange,
} from './manuscriptDirectText';
import { assertAssetOrthography } from './assetOrthography';
import { writeAssetCapture } from './assetCapture';
import {
  restoreRegistration,
  removeRegistration,
  type Registration,
} from './mediaRegistrationHistory';
import type { SessionEdit } from './sessionEdit';
import { assetContentFile } from './projectAssetContent';
import { plusUtcDays, PROJECT_ASSET_RETENTION_DAYS } from './retention';
import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';
import { editHistory, rememberHistoryFrame, type HistoryScope } from './sessionHistory';
import {
  writeAssetLanguages,
  assetLinkManuscript,
  assetTargetAvailability,
  assetLinkTarget,
  assetFileOf,
  readAssetSnapshot,
  type AssetSnapshot,
  linkContent,
} from './projectAssets';
import {
  queueUnreferencedAttachment,
  assertAssetFileReady,
  assetFileUsed,
} from './projectAssetReferences';
type Sqlite = InstanceType<typeof Database>;
function assetOrigins(db: Sqlite, id: string) {
  return db
    .prepare(
      'SELECT * FROM identifier_origins WHERE asset_id=? ORDER BY relation,source_project_id,source_domain,source_object_id',
    )
    .all(id) as Origin[];
}

export interface AssetUndo {
  // Session-private: provenance is never included in public asset snapshots.
  origins?: Origin[];
  material?: MaterialChange;
  directText?: DirectTextChange;
  registration?: Registration;
  id: string;
  before: AssetSnapshot | null;
  after: AssetSnapshot | null;
  expectedRevision: number | null;
  lastRevision: number;
  expectedGeneration: number | null;
  lastGeneration: number;
  affectsLifecycle: boolean;
  affectsInformation: boolean;
  retainedUnlinks: string[];
}
function content(value: AssetSnapshot | null) {
  if (!value) return null;
  const { metadata_revision: _r, lifecycle_generation: _g, updated_at: _t, ...asset } = value.asset;
  return {
    asset,
    relations: value.relations,
    languages: value.languages ?? [],
    capture: value.capture ?? null,
    links: value.links.map(linkContent),
  };
}
export function rememberAssetChange(
  db: Sqlite,
  sessionId: string,
  before: AssetSnapshot | null,
  id: string,
  registration?: Registration,
  directText?: DirectTextChange,
  material?: MaterialChange,
): void {
  afterBinding(db, directText);
  const after = readAssetSnapshot(db, id);
  if (
    editDigest('asset', { value: content(before) }) ===
    editDigest('asset', { value: content(after) })
  )
    return;
  const project = db.prepare('SELECT id FROM project').get() as { id: string };
  const scopes: HistoryScope[] = [`project/${project.id}`];
  for (const link of [...(before?.links ?? []), ...(after?.links ?? [])]) {
    const manuscriptId = assetLinkManuscript(db, link);
    if (manuscriptId !== null) scopes.push(`manuscript/${manuscriptId}`);
  }
  const undo = assetChange(db, before, id, after, registration);
  if (material) {
    undo.material = material;
    scopes.push(...materialScopes(db, material));
  }
  if (directText) undo.directText = directText;
  rememberHistoryFrame(sessionId, { kind: 'projectAsset', undo }, scopes);
}
const informationFields = [
  'display_name',
  'description',
  'source_text',
  'license_text',
  'access_text',
  'sharing_allowed',
] as const;
export function assetChange(
  db: Sqlite,
  before: AssetSnapshot | null,
  id: string,
  after = readAssetSnapshot(db, id),
  registration?: Registration,
): AssetUndo {
  const remainingLinks = new Set(after?.links.map((link) => link.id));
  return {
    id,
    before,
    after,
    ...(before === null && after?.asset.serial !== undefined
      ? { origins: assetOrigins(db, id) }
      : {}),
    ...(registration ? { registration } : {}),
    expectedRevision: after?.asset.metadata_revision ?? null,
    lastRevision: after?.asset.metadata_revision ?? 0,
    expectedGeneration: after?.asset.lifecycle_generation ?? null,
    lastGeneration: after?.asset.lifecycle_generation ?? 0,
    retainedUnlinks: (before?.links ?? [])
      .filter(
        (link) =>
          !remainingLinks.has(link.id) &&
          assetTargetAvailability(db, assetLinkTarget(link)) === false,
      )
      .map((link) => link.id),
    affectsLifecycle: (before?.asset.deleted_at ?? null) !== (after?.asset.deleted_at ?? null),
    affectsInformation:
      before === null ||
      after === null ||
      JSON.stringify(before.relations) !== JSON.stringify(after.relations) ||
      JSON.stringify(before.languages) !== JSON.stringify(after.languages) ||
      JSON.stringify(before.capture) !== JSON.stringify(after.capture) ||
      informationFields.some((field) => before.asset[field] !== after.asset[field]),
  };
}
export function replayAssetChange(
  db: Sqlite,
  undo: AssetUndo,
  forward: boolean,
  context?: ReplayContext,
): void {
  const current = readAssetSnapshot(db, undo.id),
    expected = forward ? undo.before : undo.after,
    target = forward ? undo.after : undo.before;
  if (
    (undo.origins &&
      JSON.stringify(assetOrigins(db, undo.id)) !== JSON.stringify(current ? undo.origins : [])) ||
    (current?.asset.metadata_revision ?? null) !== undo.expectedRevision ||
    (current?.asset.lifecycle_generation ?? null) !== undo.expectedGeneration ||
    editDigest('asset', { value: content(current) }) !==
      editDigest('asset', { value: content(expected) })
  )
    throw new Error('asset undo is stale');
  if (undo.material) undo.material = replayMaterial(db, undo.material, forward, context);
  checkDirectText(db, undo.directText);
  if (forward && undo.directText) suspendDirectText(db, undo.directText.id, undo.id);
  if (undo.registration && forward) restoreRegistration(db, undo.registration);
  const liveLinks = new Map(current?.links.map((link) => [link.id, link]) ?? []);
  if (target) {
    const file = assetFileOf(target.asset);
    if (!undo.affectsLifecycle && file.kind !== 'media') {
      const table = file.kind === 'attachment' ? 'attachment_files' : 'project_source_files';
      db.prepare(`UPDATE ${table} SET state='ready' WHERE id=? AND state='cleanup_pending'`).run(
        file.id,
      );
    }
    if (undo.affectsLifecycle) {
      if (!assetContentFile(db, undo.id).ready) throw new Error('asset file is unresolved');
    } else assertAssetFileReady(db, file);
    for (const link of target.links) {
      const live = liveLinks.get(link.id),
        desired = assetLinkTarget(link);
      const prior = live === undefined ? undefined : assetLinkTarget(live);
      if (prior?.kind !== desired.kind || prior?.id !== desired.id) {
        const available = assetTargetAvailability(db, desired);
        if (
          available !== true &&
          (available === undefined || !undo.retainedUnlinks.includes(link.id))
        )
          throw new Error('asset target is missing or unavailable');
      }
    }
  }
  if (
    target !== null &&
    target.asset.deleted_at !== null &&
    undo.affectsLifecycle &&
    (target.links.length > 0 || assetFileUsed(db, assetFileOf(target.asset)))
  )
    throw new Error('asset undo is stale');
  // Project history can predate a manuscript created in its own history scope.
  if (
    target &&
    current?.asset.media_id != null &&
    (current.asset.media_id !== target.asset.media_id ||
      current.asset.media_qualification_status !== target.asset.media_qualification_status) &&
    db
      .prepare(
        `SELECT 1 FROM manuscripts WHERE asset_id=?
      UNION ALL SELECT 1 FROM manuscript_source_alignments WHERE original_asset_id=? LIMIT 1`,
      )
      .get(undo.id, undo.id) !== undefined
  )
    throw new Error('asset undo is stale');
  if (!target && current && assetFileUsed(db, assetFileOf(current.asset)))
    throw new Error('asset undo is stale');
  db.prepare('DELETE FROM project_asset_links WHERE asset_id=?').run(undo.id);
  const revision = undo.lastRevision + 1;
  const now = new Date().toISOString();
  let written: AssetSnapshot | null = null;
  if (!target) db.prepare('DELETE FROM project_assets WHERE id=?').run(undo.id);
  else {
    const row = {
      ...target.asset,
      metadata_revision: revision,
      lifecycle_generation:
        Math.max(
          undo.lastGeneration,
          current?.asset.lifecycle_generation ?? 0,
          target.asset.lifecycle_generation,
        ) + (undo.affectsLifecycle ? 1 : 0),
      ...(undo.affectsLifecycle
        ? {
            deleted_at: target.asset.deleted_at === null ? null : now,
            retain_until:
              target.asset.deleted_at === null
                ? null
                : plusUtcDays(now, PROJECT_ASSET_RETENTION_DAYS),
            reminder_shown_at: null,
          }
        : {}),
      updated_at: undo.affectsInformation ? now : target.asset.updated_at,
    };
    written = { ...target, asset: row, links: [] };
    const keys = Object.keys(row) as (keyof typeof row)[];
    if (current)
      db.prepare(
        `UPDATE project_assets SET ${keys.filter((k) => k !== 'id').map((k) => `${k}=?`)} WHERE id=?`,
      ).run(...keys.filter((k) => k !== 'id').map((k) => row[k]), row.id);
    else
      db.prepare(`INSERT INTO project_assets (${keys}) VALUES (${keys.map(() => '?')})`).run(
        ...keys.map((k) => row[k]),
      );
    if (!current && undo.origins !== undefined && undo.origins.length > 0) {
      const insert = db.prepare(
        'INSERT INTO identifier_origins(asset_id,relation,source_project_id,source_domain,source_object_id,source_number) VALUES(?,?,?,?,?,?)',
      );
      for (const origin of undo.origins)
        insert.run(
          undo.id,
          origin.relation,
          origin.source_project_id,
          origin.source_domain,
          origin.source_object_id,
          origin.source_number,
        );
      if (JSON.stringify(assetOrigins(db, undo.id)) !== JSON.stringify(undo.origins))
        throw Error('origin replay readback failed');
      assertIdentifierIntegrity(db);
    }
    if (target.languages?.some((row) => row.orthographyId !== null) === true)
      assertAssetOrthography(db, undo.id);
    writeAssetLanguages(db, undo.id, target.languages ?? []);
    if (writeAssetCapture(db, undo.id, current?.capture ?? null, target.capture ?? null))
      written.asset.metadata_revision++;
    for (const link of target.links) {
      const live = liveLinks.get(link.id);
      const unchanged =
        live !== undefined &&
        editDigest('assetLink', linkContent(live)) === editDigest('assetLink', linkContent(link));
      const saved = {
        ...link,
        revision: unchanged
          ? live.revision
          : Math.max(revision, (live?.revision ?? -1) + 1, link.revision + 1),
        updated_at: unchanged ? live.updated_at : now,
      };
      written.links.push(saved);
      const cols = Object.keys(saved) as (keyof typeof saved)[];
      db.prepare(`INSERT INTO project_asset_links (${cols}) VALUES (${cols.map(() => '?')})`).run(
        ...cols.map((k) => saved[k]),
      );
    }
  }
  if (current?.asset.file_id != null && target?.asset.media_id != null)
    queueUnreferencedAttachment(db, current.asset.file_id);
  if (undo.registration && !forward) removeRegistration(db, undo.registration, undo.id);
  const stored = readAssetSnapshot(db, undo.id);
  if (stored?.asset.metadata_revision !== written?.asset.metadata_revision)
    throw new Error('asset revision readback failed');
  if (editDigest('asset', { value: stored }) !== editDigest('asset', { value: written }))
    throw new Error('asset replay readback failed');
  if (forward) afterBinding(db, undo.directText);
  else restoreDirectText(db, undo.directText);
  undo.expectedRevision = stored?.asset.metadata_revision ?? null;
  undo.lastRevision = undo.expectedRevision ?? revision;
  undo.expectedGeneration = stored?.asset.lifecycle_generation ?? null;
  undo.lastGeneration = Math.max(undo.lastGeneration, stored?.asset.lifecycle_generation ?? 0);
  if (undo.affectsLifecycle) undo[forward ? 'after' : 'before'] = stored;
}
function sameCycleContent(value: AssetSnapshot | null) {
  if (value === null) return null;
  const { deleted_at, retain_until: _retain, ...asset } = content(value)!.asset;
  return { ...content(value), asset: { ...asset, deleted: deleted_at !== null } };
}
/** Retarget only after a successful history replay; content fingerprints still reject later edits. */
export function retargetAssetHistory(db: Sqlite, sessionId: string, assetId: string): void {
  retargetBatch(db, sessionId, { kind: 'asset', id: assetId });
  const seen = new Set<string>();
  for (const book of editHistory().books.get(sessionId)?.values() ?? [])
    for (const frame of [...book.undo, ...book.redo]) {
      const undo =
        frame.edit.kind === 'liftImport'
          ? frame.edit.undo.assets.find((asset) => asset.id === assetId)
          : frame.edit.kind === 'participant'
            ? frame.edit.undo.imports.find((item) => item.change.id === assetId)?.change
            : frame.edit.kind === 'projectAsset'
              ? frame.edit.undo
              : undefined;
      if (undo?.id !== assetId || seen.has(frame.frameId)) continue;
      seen.add(frame.frameId);
      const row = readAssetSnapshot(db, undo.id);
      undo.expectedRevision = row?.asset.metadata_revision ?? null;
      undo.expectedGeneration = row?.asset.lifecycle_generation ?? null;
      undo.lastGeneration = Math.max(undo.lastGeneration, row?.asset.lifecycle_generation ?? 0);
      if (row)
        for (const side of ['before', 'after'] as const) {
          const snapshot = undo[side];
          if (
            snapshot &&
            editDigest('asset', { value: sameCycleContent(snapshot) }) ===
              editDigest('asset', { value: sameCycleContent(row) })
          ) {
            snapshot.asset.deleted_at = row.asset.deleted_at;
            snapshot.asset.retain_until = row.asset.retain_until;
            snapshot.asset.lifecycle_generation = row.asset.lifecycle_generation;
          }
        }
      undo.lastRevision = Math.max(undo.lastRevision, row?.asset.metadata_revision ?? 0);
    }
}

export function retargetEditAssetHistory(db: Sqlite, sessionId: string, edit: SessionEdit): void {
  if (edit.kind === 'fieldworkBatch') {
    const manuscripts: HistoryScope[] = [];
    for (const t of edit.undo.targets) {
      if (t.material.target.kind === 'asset') retargetAssetHistory(db, sessionId, t.id);
      else manuscripts.push(`manuscript/${t.id}`);
    }
    if (manuscripts.length > 0) retargetMetadataHistory(db, sessionId, manuscripts);
  }
  if (edit.kind === 'participant')
    for (const item of edit.undo.imports) retargetAssetHistory(db, sessionId, item.change.id);
  if (edit.kind === 'projectAsset') retargetAssetHistory(db, sessionId, edit.undo.id);
}
