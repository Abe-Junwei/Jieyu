import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';
import { getProjectAsset, type AssetSnapshot, type ProjectAssetLinkRow } from './projectAssets';
import { assertAssetFileReady } from './projectAssetReferences';
import { assetFileOf } from './projectAssets';
import type { HistoryScope } from './sessionHistory';
type Sqlite = InstanceType<typeof Database>;
export interface AssetAllocation {
  linkId: string;
  assetExpectedRevision: number;
  linkExpectedRevision: number;
  choice: 'left' | 'right' | 'both' | 'merged';
  information?: { purposeNote: string | null; additionalRestriction: string | null };
}
export interface UnitAssetUse {
  linkId: string;
  assetId: string;
  unitId: string;
  displayName: string;
  purposeNote: string | null;
  additionalRestriction: string | null;
  assetExpectedRevision: number;
  linkExpectedRevision: number;
}
export interface AssetAllocationUndo {
  scopeIds: HistoryScope[];
  before: AssetSnapshot;
  after: AssetSnapshot;
  expectedRevision: number;
  choices: (AssetAllocation & { copyId: string; copyCreatedAt: string })[];
}
export function unitAssetUses(
  db: Sqlite,
  ids: readonly string[],
  splitAt?: number,
): UnitAssetUse[] {
  if (ids.length === 0) return [];
  return db
    .prepare(
      `WITH RECURSIVE scope(id) AS (
    SELECT id FROM units WHERE id IN (SELECT value FROM json_each(@ids))
    UNION SELECT u.id FROM units u JOIN scope s ON u.parent_unit_id=s.id
    WHERE u.start_ms < @splitAt AND u.end_ms > @splitAt
  ) SELECT l.id AS linkId, l.asset_id AS assetId, l.unit_id AS unitId,
    a.display_name AS displayName, l.purpose_note AS purposeNote,
    l.additional_restriction AS additionalRestriction,
    a.metadata_revision AS assetExpectedRevision, l.revision AS linkExpectedRevision
    FROM project_asset_links l JOIN scope s ON s.id=l.unit_id
    JOIN project_assets a ON a.id=l.asset_id ORDER BY l.asset_id,l.id`,
    )
    .all({ ids: JSON.stringify(ids), splitAt: splitAt ?? null }) as UnitAssetUse[];
}
/** Detach only inside the structural transaction; every visible relation needs an explicit decision. */
export function prepareAssetAllocation(
  db: Sqlite,
  ids: readonly string[],
  plan: AssetAllocation[] | undefined,
  mode: 'split' | 'merge',
  previous: AssetAllocationUndo[] = [],
  splitAt?: number,
) {
  const uses = unitAssetUses(db, ids, splitAt);
  if (
    (plan?.length ?? 0) !== uses.length ||
    new Set(plan?.map((row) => row.linkId)).size !== uses.length
  )
    throw new Error('unit asset links require allocation');
  const snapshots = new Map<string, AssetSnapshot>();
  const choices = uses.map((use) => {
    const row = plan!.find((item) => item.linkId === use.linkId);
    if (
      !row ||
      row.assetExpectedRevision !== use.assetExpectedRevision ||
      row.linkExpectedRevision !== use.linkExpectedRevision
    )
      throw new Error('asset allocation is stale');
    if (
      (mode === 'split' && row.information !== undefined) ||
      !(mode === 'split' ? ['left', 'right', 'both'] : ['merged']).includes(row.choice)
    )
      throw new Error('invalid asset allocation');
    const snapshot = snapshots.get(use.assetId) ?? getProjectAsset(db, use.assetId);
    snapshots.set(use.assetId, snapshot);
    if (snapshot.asset.deleted_at !== null) throw new Error('asset allocation is stale');
    assertAssetFileReady(db, assetFileOf(snapshot.asset));
    const copyId =
      previous.flatMap((item) => item.choices).find((item) => item.linkId === row.linkId)?.copyId ??
      randomUUID();
    const copyCreatedAt =
      previous.flatMap((item) => item.choices).find((item) => item.linkId === row.linkId)
        ?.copyCreatedAt ?? new Date().toISOString();
    return { ...row, copyId, copyCreatedAt };
  });
  if (mode === 'merge')
    for (const snapshot of snapshots.values()) {
      const rows = choices.filter((row) =>
        snapshot.links.some((link) => link.id === row.linkId && ids.includes(link.unit_id!)),
      );
      if (
        rows.length > 1 &&
        (rows.some((row) => !row.information) ||
          new Set(rows.map((row) => JSON.stringify(row.information))).size !== 1)
      )
        throw new Error('merged asset notes require confirmation');
    }
  for (const use of uses) db.prepare('DELETE FROM project_asset_links WHERE id=?').run(use.linkId);
  return { snapshots, choices, uses };
}
function insertLink(db: Sqlite, row: ProjectAssetLinkRow) {
  const keys = Object.keys(row) as (keyof ProjectAssetLinkRow)[];
  db.prepare(`INSERT INTO project_asset_links (${keys}) VALUES (${keys.map(() => '?')})`).run(
    ...keys.map((key) => row[key]),
  );
}
export function finishAssetAllocation(
  db: Sqlite,
  prepared: ReturnType<typeof prepareAssetAllocation>,
  replacements: readonly { oldId: string; leftId: string; rightId?: string }[],
): AssetAllocationUndo[] {
  const now = new Date().toISOString();
  for (const use of prepared.uses) {
    const choice = prepared.choices.find((row) => row.linkId === use.linkId)!;
    const link = prepared.snapshots.get(use.assetId)!.links.find((row) => row.id === use.linkId)!;
    const replacement = replacements.find((row) => row.oldId === use.unitId);
    // Descendants which are reparented keep their own identity and relation.
    const targets = !replacement
      ? [use.unitId]
      : choice.choice === 'both'
        ? [replacement.leftId, replacement.rightId!]
        : [choice.choice === 'right' ? replacement.rightId! : replacement.leftId];
    targets.forEach((unitId, index) => {
      if (
        db
          .prepare('SELECT 1 FROM project_asset_links WHERE asset_id=? AND unit_id=?')
          .get(link.asset_id, unitId) !== undefined
      )
        return;
      insertLink(db, {
        ...link,
        ...(replacement && choice.information
          ? {
              purpose_note: choice.information.purposeNote,
              additional_restriction: choice.information.additionalRestriction,
            }
          : {}),
        id: index > 0 ? choice.copyId : link.id,
        created_at: index > 0 ? choice.copyCreatedAt : link.created_at,
        unit_id: unitId,
        revision: replacement ? link.revision + 1 : link.revision,
        updated_at: replacement ? now : link.updated_at,
      });
    });
  }
  return [...prepared.snapshots].flatMap(([id, before]) => {
    if (
      editDigest('allocation', { links: linksContent(before.links) }) ===
      editDigest('allocation', { links: linksContent(getProjectAsset(db, id).links) })
    )
      return [];
    db.prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?').run(
      id,
    );
    const after = getProjectAsset(db, id);
    const project = db.prepare('SELECT id FROM project').get() as { id: string };
    const scopeIds: HistoryScope[] = [`project/${project.id}`];
    for (const link of after.links) {
      const manuscript =
        link.manuscript_id ??
        (link.unit_id !== null
          ? (
              db
                .prepare(
                  'SELECT manuscript_id FROM layers JOIN units ON units.layer_id=layers.id WHERE units.id=?',
                )
                .get(link.unit_id) as { manuscript_id: string } | undefined
            )?.manuscript_id
          : null);
      if (manuscript !== null && manuscript !== undefined)
        scopeIds.push(`manuscript/${manuscript}`);
    }
    return [
      {
        scopeIds,
        before,
        after,
        expectedRevision: after.asset.metadata_revision,
        choices: prepared.choices.filter((row) =>
          before.links.some((link) => link.id === row.linkId),
        ),
      },
    ];
  });
}
function linksContent(links: ProjectAssetLinkRow[]) {
  return links
    .map(({ revision: _revision, updated_at: _updated, ...row }) => row)
    .sort((a, b) => a.id.localeCompare(b.id));
}
export function checkAssetAllocationUndo(
  db: Sqlite,
  items: AssetAllocationUndo[],
  forward: boolean,
) {
  for (const item of items) {
    const current = getProjectAsset(db, item.before.asset.id);
    const expected = forward ? item.before : item.after;
    if (
      current.asset.metadata_revision !== item.expectedRevision ||
      current.asset.lifecycle_generation !== expected.asset.lifecycle_generation ||
      editDigest('allocation', { links: linksContent(current.links) }) !==
        editDigest('allocation', { links: linksContent(expected.links) })
    )
      throw new Error('asset allocation undo is stale');
    assertAssetFileReady(db, assetFileOf(current.asset));
  }
}
/** The caller restores units between detaching relations and restoring their original targets. */
export function detachAllocatedLinks(db: Sqlite, items: AssetAllocationUndo[]) {
  checkAssetAllocationUndo(db, items, false);
  for (const item of items)
    db.prepare('DELETE FROM project_asset_links WHERE asset_id=?').run(item.before.asset.id);
}
export function undoAssetAllocation(db: Sqlite, items: AssetAllocationUndo[]) {
  const now = new Date().toISOString();
  for (const item of items) {
    for (const link of item.before.links) {
      const after = item.after.links.find((row) => row.id === link.id);
      const unchanged =
        after !== undefined &&
        editDigest('allocation', { links: linksContent([link]) }) ===
          editDigest('allocation', { links: linksContent([after]) });
      insertLink(
        db,
        unchanged
          ? after
          : {
              ...link,
              revision: Math.max(link.revision, after?.revision ?? 0, item.expectedRevision) + 1,
              updated_at: now,
            },
      );
    }
    db.prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?').run(
      item.before.asset.id,
    );
    item.expectedRevision = getProjectAsset(db, item.before.asset.id).asset.metadata_revision;
  }
}
export function redoAssetAllocationPlan(
  db: Sqlite,
  items: AssetAllocationUndo[],
): AssetAllocation[] {
  checkAssetAllocationUndo(db, items, true);
  return items.flatMap((item) => {
    const current = getProjectAsset(db, item.before.asset.id);
    return item.choices.map((choice) => ({
      ...choice,
      assetExpectedRevision: current.asset.metadata_revision,
      linkExpectedRevision: current.links.find((link) => link.id === choice.linkId)!.revision,
    }));
  });
}
