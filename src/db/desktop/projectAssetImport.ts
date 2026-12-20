import { beginSourceStep } from './manuscriptDirectTextHistory';
import { isQualifiedMedia } from '../../desktop/mediaQualification';
import { randomUUID } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import type { DesktopMediaProbe } from '../../desktop/mediaQualification';
import { withEditReceipt } from './editReceipts';
import { createMedia, mediaRelpath } from './media';
import {
  cancelAssetCandidate,
  extensionForMediaMime,
  qualifiedMediaPath,
  requireAssetCandidate,
  type AssetScope,
  type AssetCandidate,
} from './projectAssetCandidates';
import { readAssetSensitivity } from './projectAssetSensitivity';
import { stageManagedAsset, hashAssetFileSync, managedAssetPath } from './projectAssetFiles';
import { rememberAssetChange } from './projectAssetHistory';
import { insertProjectAssetLink } from './projectAssetOperations';
import {
  queueUnreferencedAttachment,
  assertAssetFileReady,
  type AssetFile,
} from './projectAssetReferences';
import {
  assetFileOf,
  assetReceiptManuscript,
  getProjectAsset,
  registerProjectAsset,
  type AssetInformation,
  type AssetLinkInformation,
  type AssetSnapshot,
  type AssetTarget,
} from './projectAssets';
import { withHistoryTransaction } from './sessionHistory';

type Sqlite = InstanceType<typeof Database>;
export interface AssetImport {
  candidateId: string;
  operationId: string;
  choice:
    | { kind: 'new'; information: AssetInformation }
    | { kind: 'reuse'; assetId: string; assetExpectedRevision: number };
  association: { target: AssetTarget; information: AssetLinkInformation } | null;
}
function fileRow(db: Sqlite, file: AssetFile): { sha256: string; relpath: string } {
  const table = { attachment: 'attachment_files', media: 'media', source: 'project_source_files' }[
    file.kind
  ];
  const row = db.prepare(`SELECT sha256,relpath FROM ${table} WHERE id=?`).get(file.id) as
    { sha256: string; relpath: string } | undefined;
  if (!row) throw new Error('asset file is missing');
  return row;
}
function verifyFile(db: Sqlite, folder: string, file: AssetFile, digest: string): void {
  assertAssetFileReady(db, file);
  const row = fileRow(db, file);
  if (row.sha256 !== digest) throw new Error('asset content differs from candidate');
  let absolute: string;
  if (file.kind === 'media') {
    if (mediaRelpath(folder, row.relpath) !== row.relpath)
      throw new Error('media path escapes the project folder');
    absolute = path.join(realpathSync(folder), row.relpath);
    const stat = lstatSync(absolute);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
      throw new Error('media path escapes the project folder');
  } else absolute = managedAssetPath(folder, row.relpath);
  if (hashAssetFileSync(absolute) !== digest) throw new Error('asset file is corrupt');
}
function existingFile(db: Sqlite, digest: string): AssetFile | undefined {
  return db
    .prepare(
      `SELECT id,'attachment' AS kind FROM attachment_files WHERE sha256=?
    UNION ALL SELECT id,'media' AS kind FROM media WHERE sha256=? AND deleted_at IS NULL
    UNION ALL SELECT id,'source' AS kind FROM project_source_files WHERE sha256=? LIMIT 1`,
    )
    .get(digest, digest, digest) as AssetFile | undefined;
}
function importQualifiedMedia(db: Sqlite, scope: AssetScope, candidate: AssetCandidate): string {
  const qualification = candidate.mediaQualification;
  if (qualification?.status !== 'ready' && qualification?.status !== 'ready-video-only')
    throw new Error('asset media is not qualified');
  const existing = db
    .prepare('SELECT id FROM media WHERE sha256=? AND deleted_at IS NULL ORDER BY id LIMIT 1')
    .get(candidate.digest) as { id: string } | undefined;
  if (existing) {
    verifyFile(db, scope.folder, { kind: 'media', id: existing.id }, candidate.digest);
    return registerProjectAsset(db, { kind: 'media', id: existing.id }, candidate.filename);
  }
  const relpath = qualifiedMediaPath(candidate);
  candidate.staged.reconnect(relpath);
  const media = createMedia(db, scope.folder, {
    relpath,
    sha256: candidate.digest,
    filename: candidate.filename,
    duration: qualification.durationSec,
  });
  const asset = db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
    id: string;
  };
  return asset.id;
}
/** Own the outer commit so cancellation never consumes a candidate from a rolled-back edit. */
export function importProjectAsset(
  db: Sqlite,
  scope: AssetScope,
  input: AssetImport,
): AssetSnapshot {
  if (db.inTransaction) throw new Error('asset import requires the outermost transaction');
  const result = withHistoryTransaction(
    db,
    () =>
      withEditReceipt<AssetSnapshot>(
        db,
        {
          operationId: input.operationId,
          kind: 'assets.import',
          payload: { ...input, ownerWindowId: scope.ownerId },
          manuscriptId: (result) => assetReceiptManuscript(db, result.links),
        },
        () => {
          const candidate = requireAssetCandidate(scope, input.candidateId);
          candidate.staged.verify();
          const finish = beginSourceStep(db, scope.sessionId, 'assets.import', {
            target: input.association?.target,
            assetId: input.choice.kind === 'reuse' ? input.choice.assetId : undefined,
          });
          let before: AssetSnapshot | null = null;
          let assetId: string;
          let preserveProof = false;
          if (input.choice.kind === 'reuse') {
            before = getProjectAsset(db, input.choice.assetId);
            if (before.asset.deleted_at !== null) throw new Error('asset is deleted');
            if (before.asset.metadata_revision !== input.choice.assetExpectedRevision)
              throw new Error('asset revision conflict');
            verifyFile(db, scope.folder, assetFileOf(before.asset), candidate.digest);
            assetId = before.asset.id;
            preserveProof = readAssetSensitivity(db, assetId).get(assetId)?.consentPeople != null;
            if (
              isQualifiedMedia(candidate.mediaQualification?.status) &&
              before.asset.media_id === null
            ) {
              if (preserveProof) throw new Error('evidence in use');
              const importedId = importQualifiedMedia(db, scope, candidate);
              const imported = getProjectAsset(db, importedId).asset;
              db.prepare('DELETE FROM project_assets WHERE id=?').run(importedId);
              db.prepare(
                'UPDATE project_assets SET file_id=NULL,source_file_id=NULL,media_id=? WHERE id=?',
              ).run(imported.media_id, assetId);
              if (before.asset.file_id !== null)
                queueUnreferencedAttachment(db, before.asset.file_id);
            }
          } else if (isQualifiedMedia(candidate.mediaQualification?.status)) {
            assetId = importQualifiedMedia(db, scope, candidate);
          } else {
            let file =
              candidate.mediaQualification === null
                ? existingFile(db, candidate.digest)
                : (db
                    .prepare("SELECT id,'attachment' AS kind FROM attachment_files WHERE sha256=?")
                    .get(candidate.digest) as AssetFile | undefined);
            if (file) verifyFile(db, scope.folder, file, candidate.digest);
            else {
              candidate.staged.publish();
              file = { kind: 'attachment', id: randomUUID() };
              db.prepare(
                `INSERT INTO attachment_files(id,sha256,relpath,byte_size,kind,mime_type,state,created_at) VALUES (?,?,?,?,?,?,'ready',?)`,
              ).run(
                file.id,
                candidate.digest,
                `attachments/objects/${candidate.digest}`,
                candidate.staged.byteSize,
                candidate.kind,
                candidate.mimeType,
                new Date().toISOString(),
              );
            }
            assetId = registerProjectAsset(db, file, input.choice.information.displayName);
          }
          if (input.choice.kind === 'new') {
            const info = input.choice.information;
            db.prepare(
              'UPDATE project_assets SET display_name=?,description=?,source_text=?,license_text=?,access_text=?,sharing_allowed=? WHERE id=?',
            ).run(
              info.displayName,
              info.description,
              info.sourceText,
              info.licenseText,
              info.accessText,
              info.sharingAllowed ?? 0,
              assetId,
            );
          }
          const status =
            preserveProof && before
              ? before.asset.media_qualification_status
              : (candidate.mediaQualification?.status ??
                before?.asset.media_qualification_status ??
                null);
          db.prepare('UPDATE project_assets SET media_qualification_status=? WHERE id=?').run(
            status,
            assetId,
          );
          if (
            before &&
            (input.association !== null || status !== before.asset.media_qualification_status)
          ) {
            db.prepare(
              'UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?',
            ).run(assetId);
            if (
              getProjectAsset(db, assetId).asset.metadata_revision !==
              before.asset.metadata_revision + 1
            )
              throw Error('asset revision readback failed');
          }
          let directText;
          if (input.association !== null) {
            directText = insertProjectAssetLink(
              db,
              assetId,
              input.association.target,
              input.association.information,
            );
          }
          rememberAssetChange(db, scope.sessionId, before, assetId, undefined, directText);
          finish?.();
          return getProjectAsset(db, assetId);
        },
      ),
    { operationId: input.operationId },
  );
  cancelAssetCandidate(scope, input.candidateId);
  return result;
}

interface UnavailableMediaRow {
  file_id: string;
  id: string;
  display_name: string;
  relpath: string;
  sha256: string;
  mime_type: string;
}

/** Repair assets saved while ffmpeg was unavailable. Non-unavailable outcomes are persisted once and not re-probed. */
export async function requalifyUnavailableAssets(
  db: Sqlite,
  folder: string,
  probe: (file: string, signal: AbortSignal) => Promise<DesktopMediaProbe>,
  isCurrent: () => boolean = () => true,
  assetId?: string,
): Promise<void> {
  const rows = db
    .prepare(
      `SELECT a.id, a.display_name, a.file_id, f.relpath, f.sha256, f.mime_type
       FROM project_assets a JOIN attachment_files f ON f.id=a.file_id
       WHERE a.deleted_at IS NULL AND a.media_qualification_status='unavailable'
         AND f.state='ready' AND (f.mime_type LIKE 'audio/%' OR f.mime_type LIKE 'video/%' OR f.kind='audio')
         AND (? IS NULL OR a.id=?)`,
    )
    .all(assetId ?? null, assetId ?? null) as UnavailableMediaRow[];
  for (const row of rows) {
    if (!isCurrent()) return;
    // Reading the catalog must not revise or move a consent original,
    // including an alias, during or after its use as evidence.
    const available = () =>
      isCurrent() &&
      readAssetSensitivity(db, row.id).get(row.id)?.consentPeople == null &&
      db
        .prepare(
          "SELECT 1 FROM project_assets WHERE id=? AND file_id=? AND deleted_at IS NULL AND media_qualification_status='unavailable'",
        )
        .get(row.id, row.file_id) !== undefined;
    if (!available()) continue;
    let absolute: string;
    try {
      absolute = managedAssetPath(folder, row.relpath);
      const stat = lstatSync(absolute);
      if (!stat.isFile() || stat.isSymbolicLink()) continue;
    } catch {
      continue;
    }
    const controller = new AbortController();
    let result: DesktopMediaProbe;
    try {
      result = await probe(absolute, controller.signal);
    } catch {
      continue;
    }
    if (!available() || result.status === 'unavailable') continue;
    if (hashAssetFileSync(absolute) !== row.sha256) continue;
    try {
      if (result.status === 'ready' && result.durationSec > 0)
        await promoteUnavailableMedia(db, folder, row, absolute, result.durationSec, available);
      else
        db.prepare(
          `UPDATE project_assets SET media_qualification_status=?, metadata_revision=metadata_revision+1, updated_at=?
           WHERE id=? AND media_qualification_status='unavailable' AND deleted_at IS NULL`,
        ).run(result.status, new Date().toISOString(), row.id);
    } catch {
      // Leave the row unavailable so the next catalog read can retry.
    }
  }
}

async function promoteUnavailableMedia(
  db: Sqlite,
  folder: string,
  row: UnavailableMediaRow,
  absolute: string,
  duration: number,
  available: () => boolean,
): Promise<void> {
  const relpath = `media/${row.sha256}${extensionForMediaMime(row.mime_type)}`;
  const existing = db
    .prepare('SELECT id FROM media WHERE sha256=? AND deleted_at IS NULL ORDER BY id LIMIT 1')
    .get(row.sha256) as { id: string } | undefined;
  if (existing) verifyFile(db, folder, { kind: 'media', id: existing.id }, row.sha256);
  else {
    const staged = await stageManagedAsset(folder, relpath, absolute, row.sha256);
    try {
      if (!available()) return;
      staged.publish();
    } finally {
      staged.discard();
    }
  }
  const now = new Date().toISOString();
  db.transaction(() => {
    const mediaId =
      existing?.id ??
      createMedia(db, folder, {
        relpath,
        sha256: row.sha256,
        filename: row.display_name,
        duration,
      }).id;
    db.prepare(
      `UPDATE project_assets SET file_id=NULL, source_file_id=NULL, media_id=?, media_qualification_status='ready',
         metadata_revision=metadata_revision+1, updated_at=?
       WHERE id=? AND media_qualification_status='unavailable' AND deleted_at IS NULL`,
    ).run(mediaId, now, row.id);
    const current = db
      .prepare('SELECT media_id, media_qualification_status FROM project_assets WHERE id=?')
      .get(row.id) as { media_id: string | null; media_qualification_status: string | null };
    if (current.media_id !== mediaId || current.media_qualification_status !== 'ready')
      throw new Error('asset qualification changed');
    queueUnreferencedAttachment(db, row.file_id);
    if (existing)
      db.prepare('UPDATE media SET duration=? WHERE id=? AND deleted_at IS NULL').run(
        duration,
        mediaId,
      );
    else db.prepare('DELETE FROM project_assets WHERE media_id=? AND id<>?').run(mediaId, row.id);
  })();
}
