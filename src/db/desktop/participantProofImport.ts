import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { assetPreviewDuration } from '../../desktop/mediaQualification';
import { timingForImport } from './projectAssetProbe';
import { createMedia } from './media';
import { registration } from './mediaRegistrationHistory';
import type { ParticipantEvidence } from './participantTypes';
import {
  existingOriginal,
  assetDuplicates,
  cancelAssetCandidate,
  qualifiedMediaPath,
  requireAssetCandidate,
  type AssetScope,
  type AssetCandidate,
} from './projectAssetCandidates';
import { assetChange, replayAssetChange, type AssetUndo } from './projectAssetHistory';
import { assetFileOf, getProjectAsset, registerProjectAsset } from './projectAssets';
import { assetFilePinned, assetFileRegistered } from './projectAssetReferences';
import { assetHasUsage, projectAssetUsage } from './projectAssetLifecycle';
import { assetFileStamp, managedAssetPath } from './projectAssetFiles';
import { afterHistoryCommit, onHistoryRollback } from './sessionHistory';
import { discardCopy, publishCopy, stageRedo, type ProofCopy } from './participantProofFiles';

type Db = InstanceType<typeof Database>;
type Attachment = {
  id: string;
  sha256: string;
  relpath: string;
  byte_size: number;
  kind: string;
  mime_type: string;
  created_at: string;
};
export type ProofImport = {
  change: AssetUndo;
  attachment?: Attachment;
  relpath: string;
  digest: string;
  owned: ProofCopy | null;
  redo: ProofCopy | null;
};

function insertAttachment(db: Db, row: Attachment) {
  db.prepare(
    `INSERT INTO attachment_files(id,sha256,relpath,byte_size,kind,mime_type,state,created_at)
 VALUES(@id,@sha256,@relpath,@byte_size,@kind,@mime_type,'ready',@created_at)`,
  ).run(row);
  if (
    db
      .prepare(
        `SELECT 1 FROM attachment_files WHERE id=@id AND sha256=@sha256 AND relpath=@relpath
    AND byte_size=@byte_size AND kind=@kind AND mime_type=@mime_type AND created_at=@created_at AND state='ready'`,
      )
      .get(row) === undefined
  )
    throw Error('participant proof readback failed');
}

function createOriginal(
  db: Db,
  scope: AssetScope,
  candidate: AssetCandidate,
  name: string,
  source: string | null,
): ProofImport {
  const { digest } = candidate;
  const timing = timingForImport(db, candidate);
  const duration = assetPreviewDuration(timing);
  const relpath =
    duration !== undefined ? qualifiedMediaPath(candidate) : 'attachments/objects/' + digest;
  const owned = publishCopy(
    scope.folder,
    candidate.staged.readPath(),
    relpath,
    digest,
    onHistoryRollback,
    afterHistoryCommit,
  );
  let assetId: string;
  let attachment: Attachment | undefined;
  let saved;
  if (duration !== undefined) {
    const media = createMedia(db, scope.folder, {
      relpath,
      sha256: digest,
      filename: candidate.filename,
      duration,
    });
    saved = registration(db, media.id);
    assetId = (
      db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as { id: string }
    ).id;
  } else {
    attachment = {
      id: randomUUID(),
      sha256: digest,
      relpath,
      byte_size: candidate.staged.byteSize,
      kind: candidate.kind,
      mime_type: candidate.mimeType,
      created_at: new Date().toISOString(),
    };
    insertAttachment(db, attachment);
    assetId = registerProjectAsset(db, { kind: 'attachment', id: attachment.id }, name);
  }
  db.prepare(
    'UPDATE project_assets SET display_name=?,source_text=?,media_qualification_status=? WHERE id=?',
  ).run(name, source, timing.mediaQualification?.status ?? null, assetId);
  const snapshot = getProjectAsset(db, assetId);
  if (
    candidate.previewNumberKind !== undefined &&
    snapshot.asset.number_kind !== candidate.previewNumberKind
  )
    throw Error('asset number kind changed');
  if (snapshot.asset.display_name !== name || snapshot.asset.source_text !== source)
    throw Error('participant proof readback failed');
  return {
    change: assetChange(db, null, assetId, snapshot, saved),
    ...(attachment ? { attachment } : {}),
    relpath,
    digest,
    owned,
    redo: null,
  };
}

export function resolveProofs(
  db: Db,
  scope: AssetScope,
  requested: ParticipantEvidence[],
  imports: ProofImport[],
) {
  const candidates = new Set<string>();
  return requested.map(({ local, ...entry }) => {
    if (!local) return entry;
    const { candidateId } = local;
    const stale = () => Error('participant candidate stale ' + candidateId);
    if (candidates.has(candidateId)) throw stale();
    candidates.add(candidateId);
    let candidate;
    try {
      candidate = requireAssetCandidate(scope, candidateId);
      candidate.verifyOriginal();
      candidate.staged.verify();
    } catch {
      throw stale();
    }
    if (entry.sha256 !== candidate.digest) throw stale();
    if (local.kind === 'new') {
      // Recheck all stores in the same transaction. Never silently adopt a
      // different record, even when it appeared after the preview.
      if (existingOriginal(db, entry.sha256)) throw stale();
      const item = createOriginal(
        db,
        scope,
        candidate,
        local.displayName.trim(),
        local.sourceText?.trim() ?? null,
      );
      imports.push(item);
      entry.assetId = item.change.id;
    } else {
      const existing = assetDuplicates(db, candidate.digest).find((a) => a.id === entry.assetId);
      if (!existing || existing.metadata_revision !== local.assetExpectedRevision) throw stale();
    }
    afterHistoryCommit(() => cancelAssetCandidate(scope, candidateId));
    return entry;
  });
}

export function restoreProofImports(db: Db, folder: string, items: ProofImport[]) {
  for (const item of items) {
    if (existingOriginal(db, item.digest)) throw Error('participant proof is stale');
    const temp = item.redo;
    if (temp) {
      const path = managedAssetPath(folder, temp.relpath);
      if (assetFileStamp(path) !== temp.stamp) throw Error('participant proof is stale');
      item.owned = publishCopy(
        folder,
        path,
        item.relpath,
        item.digest,
        onHistoryRollback,
        afterHistoryCommit,
      );
      afterHistoryCommit(() => discardCopy(folder, temp));
      item.redo = null;
    }
    if (item.attachment) insertAttachment(db, item.attachment);
    replayAssetChange(db, item.change, true);
  }
}

export function undoProofImports(db: Db, folder: string, items: ProofImport[]) {
  for (const item of items) {
    const id = item.change.id;
    const file = assetFileOf(getProjectAsset(db, id).asset);
    if (
      assetHasUsage(projectAssetUsage(db, id)) ||
      assetFilePinned(db, file) ||
      db
        .prepare(
          'SELECT 1 FROM asset_sensitivity WHERE asset_id=? UNION ALL SELECT 1 FROM asset_people WHERE owner_id=?',
        )
        .get(id, id) !== undefined ||
      assetDuplicates(db, item.digest).some((asset) => asset.id !== id)
    )
      throw Error('participant proof referenced');
    replayAssetChange(db, item.change, false);
    if (item.attachment) {
      if (assetFileRegistered(db, file)) throw Error('participant proof referenced');
      const removed = db
        .prepare("DELETE FROM attachment_files WHERE id=? AND sha256=? AND state='ready'")
        .run(file.id, item.digest);
      if (removed.changes !== 1) throw Error('participant proof is stale');
    }
    if (item.owned) {
      item.redo = stageRedo(folder, item.owned, item.digest, onHistoryRollback, afterHistoryCommit);
      item.owned = null;
    }
  }
}
