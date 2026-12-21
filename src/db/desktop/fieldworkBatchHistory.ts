import { writeAssetCapture, type AssetCapture } from './assetCapture';
import type { LanguageSelection } from './projectLanguages';
import { BatchError } from './fieldworkBatchInput';
import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';
import { readMetadata } from './metadataSnapshot';
import { linkContent, getProjectAsset, assetFileOf } from './projectAssets';
import { assertAssetFileReady, type AssetFile } from './projectAssetReferences';
import { rejectDisabledSourceEdit, rejectPendingSourceEdit } from './sourceAlignmentGuard';
import { targetScopes, replayMaterial, type ReplayContext } from './materialHistory';
import { same } from './participantWriteRelations';
import type { MaterialChange } from './materialRelations';
import type { MaterialTarget, MaterialRelations } from './materialTypes';
import type { BatchBasis, BatchRead } from './fieldworkBatchTypes';
import { editHistory, type HistoryScope } from './sessionHistory';
import { getProjectIdentity } from './projectIdentity';

type Db = InstanceType<typeof Database>;
type Side = {
  capture: AssetCapture | null;
  languages: LanguageSelection[];
  digest: string;
  assetFiles: { assetId: string; file: AssetFile }[];
};
type Target = BatchBasis & { material: MaterialChange; before: Side; after: Side };
export type FieldworkBatchUndo = { projectId: string; targets: Target[]; scopes: HistoryScope[] };

export function requireProject(db: Db, id: string) {
  if (getProjectIdentity(db)?.id !== id) throw new BatchError('PROJECT_MISMATCH', 'projectId');
}
export function batchScopes(db: Db, targets: MaterialTarget[]) {
  const scopes = [...new Set(targets.flatMap((t) => targetScopes(db, t)))].sort();
  for (const scope of scopes)
    if (scope.startsWith('manuscript/')) {
      rejectDisabledSourceEdit(db, scope.slice(11));
      rejectPendingSourceEdit(db, scope.slice(11));
    }
  return scopes;
}
function active(db: Db, target: MaterialTarget) {
  const query =
    target.kind === 'asset'
      ? db.prepare('SELECT 1 FROM project_assets WHERE id=? AND deleted_at IS NULL')
      : db.prepare('SELECT 1 FROM manuscripts WHERE id=? AND deleted_at IS NULL');
  return query.get(target.id) !== undefined;
}
// Keep writable fields and file IDs. Fingerprint the rest without retaining private fields.
export function currentTarget(
  db: Db,
  target: MaterialTarget,
): { row: BatchRead['targets'][number]; side: Side } {
  if (!active(db, target)) throw new BatchError('MISSING_TARGET', 'id', target);
  const { id } = target;
  if (target.kind === 'manuscript') {
    const snapshot = readMetadata(db, 'manuscript', id);
    const {
      revision,
      lifecycleGeneration,
      relations,
      source,
      definitionRevisions: _definitions,
      ...own
    } = snapshot;
    if (!relations || lifecycleGeneration === null) throw Error('missing manuscript');
    return {
      row: { id, expectedGeneration: lifecycleGeneration, expectedRevision: revision, relations },
      side: {
        digest: editDigest('manuscript', { ...own, source: source?.assetId }),
        assetFiles: [],
        capture: null,
        languages: [],
      },
    };
  }
  const { asset, relations, capture, languages, links } = getProjectAsset(db, id);
  if (!relations || asset.deleted_at !== null) throw Error('missing asset');
  const file = assetFileOf(asset);
  assertAssetFileReady(db, file);
  const { metadata_revision, lifecycle_generation, updated_at: _updated, ...own } = asset;
  return {
    row: {
      id,
      expectedGeneration: lifecycle_generation,
      expectedRevision: metadata_revision,
      relations,
      capture,
      languages,
    },
    side: {
      digest: editDigest('asset', { own, links: links.map(linkContent) }),
      capture: capture ?? null,
      languages: languages ?? [],
      assetFiles: [{ assetId: id, file }],
    },
  };
}
export function checkBasis(actual: BatchBasis, expected: BatchBasis) {
  if (
    actual.expectedRevision !== expected.expectedRevision ||
    actual.expectedGeneration !== expected.expectedGeneration
  )
    throw Error('fieldwork target is stale');
}
export function checkLanguages(db: Db, ids: string[]) {
  for (const id of ids)
    if (db.prepare('SELECT 1 FROM project_languages WHERE language_id=?').get(id) === undefined)
      throw new BatchError('MISSING_LANGUAGE', 'languages');
}
// Each actual capture insert, delete or update also advances metadata_revision via trigger.
function increment(from: Side, to: Side) {
  return same(from.capture, to.capture) ? 1 : 2;
}
export function advance(db: Db, target: MaterialTarget, basis: BatchBasis, from: Side, to: Side) {
  if (basis.expectedRevision > Number.MAX_SAFE_INTEGER - increment(from, to))
    throw Error('metadata revision is exhausted');
  const statement =
    target.kind === 'asset'
      ? db.prepare(
          'UPDATE project_assets SET metadata_revision=metadata_revision+1,updated_at=? WHERE id=? AND metadata_revision=? AND lifecycle_generation=? AND deleted_at IS NULL',
        )
      : db.prepare(
          'UPDATE manuscripts SET metadata_revision=metadata_revision+1,updated_at=? WHERE id=? AND metadata_revision=? AND lifecycle_generation=? AND deleted_at IS NULL',
        );
  if (
    statement.run(
      new Date().toISOString(),
      target.id,
      basis.expectedRevision,
      basis.expectedGeneration,
    ).changes !== 1
  )
    throw Error('fieldwork target is stale');
  if (target.kind === 'asset') {
    writeAssetCapture(db, target.id, from.capture, to.capture);
    const has = (side: Side, id: string) => side.languages.some((row) => row.languageId === id);
    for (const { languageId } of from.languages)
      if (!has(to, languageId)) {
        if (
          db
            .prepare(
              'DELETE FROM fieldwork_asset_languages WHERE asset_id=? AND language_id=? AND orthography_id IS NULL',
            )
            .run(target.id, languageId).changes !== 1
        )
          throw Error('fieldwork language is stale');
      }
    for (const { languageId } of to.languages)
      if (!has(from, languageId)) {
        db.prepare(
          'INSERT INTO fieldwork_asset_languages(asset_id,language_id,orthography_id) VALUES(?,?,NULL)',
        ).run(target.id, languageId);
      }
  }
}
export function verifyTarget(
  db: Db,
  target: MaterialTarget,
  basis: BatchBasis,
  from: Side,
  side: Side,
  relations: MaterialRelations,
) {
  const stored = currentTarget(db, target);
  checkBasis(stored.row, {
    ...basis,
    expectedRevision: basis.expectedRevision + increment(from, side),
  });
  if (!same(stored.side, side) || !same(stored.row.relations, relations))
    throw Error('fieldwork readback failed');
  return stored;
}
function matches(current: ReturnType<typeof currentTarget>, t: Target, side: 'before' | 'after') {
  return same(current.side, t[side]) && same(current.row.relations, t.material[side]);
}
export function replayFieldworkBatch(
  db: Db,
  undo: FieldworkBatchUndo,
  forward: boolean,
  context: ReplayContext,
) {
  const { targets, scopes, projectId } = undo;
  requireProject(db, projectId);
  if (
    !same(
      batchScopes(
        db,
        targets.map((t) => t.material.target),
      ),
      scopes,
    )
  )
    throw Error('fieldwork scope is stale');
  const destination = forward ? 'after' : 'before';
  const origin = forward ? 'before' : 'after';
  for (const t of targets) {
    checkLanguages(
      db,
      t[destination].languages.map((row) => row.languageId),
    );
    const current = currentTarget(db, t.material.target);
    checkBasis(current.row, t);
    if (!matches(current, t, origin)) throw Error('fieldwork content is stale');
  }
  for (const t of targets) {
    replayMaterial(db, t.material, forward, context);
    advance(db, t.material.target, t, t[origin], t[destination]);
  }

  for (const t of targets) {
    const { row } = verifyTarget(
      db,
      t.material.target,
      t,
      t[origin],
      t[destination],
      t.material[destination],
    );
    t.expectedRevision = row.expectedRevision;
  }
}

export function retargetBatch(
  db: Db,
  sessionId: string,
  target: MaterialTarget,
  generationOnly = false,
) {
  const book = editHistory()
    .books.get(sessionId)
    ?.get(`project/${getProjectIdentity(db)?.id}`);
  if (!book) return;
  let current: ReturnType<typeof currentTarget> | undefined;
  for (const stack of ['undo', 'redo'] as const)
    for (const { edit } of book[stack]) {
      if (edit.kind !== 'fieldworkBatch') continue;
      const t = edit.undo.targets.find(
        (item) => item.id === target.id && item.material.target.kind === target.kind,
      );
      if (!t) continue;
      if (!current && !active(db, target)) return;
      current ??= currentTarget(db, target);
      if (!matches(current, t, stack === 'undo' ? 'after' : 'before')) continue;
      if (generationOnly && current.row.expectedRevision !== t.expectedRevision) continue;
      t.expectedGeneration = current.row.expectedGeneration;
      if (!generationOnly) t.expectedRevision = current.row.expectedRevision;
    }
}
