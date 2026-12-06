import type { SessionEdit } from './sessionEdit';
import { assetContentFile } from './projectAssetContent';
import { plusUtcDays, PROJECT_ASSET_RETENTION_DAYS } from './retention';
import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';
import { editHistory, rememberHistoryFrame, type HistoryScope } from './sessionHistory';
import {
  assetLinkManuscript,
  assetTargetAvailability,
  assetLinkTarget,
  assetFileOf,
  readAssetSnapshot,
  type AssetSnapshot,
  type ProjectAssetLinkRow,
} from './projectAssets';
import { assertAssetFileReady, assetFileUsed } from './projectAssetReferences';
type Sqlite = InstanceType<typeof Database>;
export interface AssetUndo {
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
function linkContent({ revision: _revision, updated_at: _time, ...link }: ProjectAssetLinkRow) {
  return link;
}
function content(value: AssetSnapshot | null) {
  if (!value) return null;
  const {
    metadata_revision: _revision,
    lifecycle_generation: _generation,
    updated_at: _time,
    ...asset
  } = value.asset;
  return { asset, links: value.links.map(linkContent) };
}
export function rememberAssetChange(
  db: Sqlite,
  sessionId: string,
  before: AssetSnapshot | null,
  id: string,
): void {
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
  const remainingLinks = new Set(after?.links.map((link) => link.id));
  rememberHistoryFrame(
    sessionId,
    {
      kind: 'projectAsset',
      undo: {
        id,
        before,
        after,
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
          (
            ['display_name', 'description', 'source_text', 'license_text', 'access_text'] as const
          ).some((field) => before.asset[field] !== after.asset[field]),
      },
    },
    scopes,
  );
}
export function replayAssetChange(db: Sqlite, undo: AssetUndo, forward: boolean): void {
  const current = readAssetSnapshot(db, undo.id),
    expected = forward ? undo.before : undo.after,
    target = forward ? undo.after : undo.before;
  if (
    (current?.asset.metadata_revision ?? null) !== undo.expectedRevision ||
    (current?.asset.lifecycle_generation ?? null) !== undo.expectedGeneration ||
    editDigest('asset', { value: content(current) }) !==
      editDigest('asset', { value: content(expected) })
  )
    throw new Error('asset undo is stale');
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
  if (!target && current && assetFileUsed(db, assetFileOf(current.asset)))
    throw new Error('asset undo is stale');
  db.prepare('DELETE FROM project_asset_links WHERE asset_id=?').run(undo.id);
  const revision = undo.lastRevision + 1;
  const now = new Date().toISOString();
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
    const keys = Object.keys(row) as (keyof typeof row)[];
    if (current)
      db.prepare(
        `UPDATE project_assets SET ${keys.filter((k) => k !== 'id').map((k) => `${k}=?`)} WHERE id=?`,
      ).run(...keys.filter((k) => k !== 'id').map((k) => row[k]), row.id);
    else
      db.prepare(`INSERT INTO project_assets (${keys}) VALUES (${keys.map(() => '?')})`).run(
        ...keys.map((k) => row[k]),
      );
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
      const cols = Object.keys(saved) as (keyof typeof saved)[];
      db.prepare(`INSERT INTO project_asset_links (${cols}) VALUES (${cols.map(() => '?')})`).run(
        ...cols.map((k) => saved[k]),
      );
    }
  }
  undo.expectedRevision = target ? revision : null;
  undo.lastRevision = revision;
  const stored = readAssetSnapshot(db, undo.id);
  undo.expectedGeneration = stored?.asset.lifecycle_generation ?? null;
  undo.lastGeneration = Math.max(undo.lastGeneration, stored?.asset.lifecycle_generation ?? 0);
  if (undo.affectsLifecycle) {
    if (forward) undo.after = stored;
    else undo.before = stored;
  }
}
function sameCycleContent(value: AssetSnapshot | null) {
  if (value === null) return null;
  const { deleted_at, retain_until: _retain, ...asset } = content(value)!.asset;
  return { ...content(value), asset: { ...asset, deleted: deleted_at !== null } };
}
/** Retarget only after a successful history replay; content fingerprints still reject later edits. */
export function retargetAssetHistory(db: Sqlite, sessionId: string, assetId: string): void {
  const seen = new Set<string>();
  for (const book of editHistory().books.get(sessionId)?.values() ?? [])
    for (const frame of [...book.undo, ...book.redo]) {
      if (frame.edit.kind === 'split' || frame.edit.kind === 'merge') {
        const row = readAssetSnapshot(db, assetId);
        if (row)
          for (const item of frame.edit.undo.assetAllocations ?? []) {
            if (item.before.asset.id !== assetId) continue;
            if (
              [item.before, item.after].some(
                (value) =>
                  editDigest('asset', { value: sameCycleContent(value) }) ===
                  editDigest('asset', { value: sameCycleContent(row) }),
              )
            ) {
              item.expectedRevision = row.asset.metadata_revision;
              item.before.asset.lifecycle_generation = row.asset.lifecycle_generation;
              item.after.asset.lifecycle_generation = row.asset.lifecycle_generation;
            }
          }
      }
      if (
        frame.edit.kind !== 'projectAsset' ||
        frame.edit.undo.id !== assetId ||
        seen.has(frame.frameId)
      )
        continue;
      seen.add(frame.frameId);
      const row = readAssetSnapshot(db, frame.edit.undo.id);
      frame.edit.undo.expectedRevision = row?.asset.metadata_revision ?? null;
      frame.edit.undo.expectedGeneration = row?.asset.lifecycle_generation ?? null;
      frame.edit.undo.lastGeneration = Math.max(
        frame.edit.undo.lastGeneration,
        row?.asset.lifecycle_generation ?? 0,
      );
      if (row)
        for (const side of ['before', 'after'] as const) {
          const snapshot = frame.edit.undo[side];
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
      frame.edit.undo.lastRevision = Math.max(
        frame.edit.undo.lastRevision,
        row?.asset.metadata_revision ?? 0,
      );
    }
}

export function retargetEditAssetHistory(db: Sqlite, sessionId: string, edit: SessionEdit): void {
  const ids =
    edit.kind === 'projectAsset'
      ? [edit.undo.id]
      : edit.kind === 'split' || edit.kind === 'merge'
        ? (edit.undo.assetAllocations ?? []).map((item) => item.before.asset.id)
        : [];
  for (const id of new Set(ids)) retargetAssetHistory(db, sessionId, id);
}
