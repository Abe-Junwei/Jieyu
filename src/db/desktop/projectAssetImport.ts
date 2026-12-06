import { randomUUID } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { createMedia, mediaRelpath } from './media';
import {
  cancelAssetCandidate,
  requireAssetCandidate,
  type AssetScope,
  type AssetCandidate,
} from './projectAssetCandidates';
import { hashAssetFileSync, managedAssetPath } from './projectAssetFiles';
import { rememberAssetChange } from './projectAssetHistory';
import { insertProjectAssetLink } from './projectAssetOperations';
import { assertAssetFileReady, type AssetFile } from './projectAssetReferences';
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
  if (qualification?.status !== 'ready') throw new Error('asset media is not qualified');
  const existing = db
    .prepare('SELECT id FROM media WHERE sha256=? AND deleted_at IS NULL ORDER BY id LIMIT 1')
    .get(candidate.digest) as { id: string } | undefined;
  if (existing) {
    verifyFile(db, scope.folder, { kind: 'media', id: existing.id }, candidate.digest);
    return registerProjectAsset(db, { kind: 'media', id: existing.id }, candidate.filename);
  }
  const relpath = `media/${candidate.digest}${path.extname(candidate.filename).toLowerCase()}`;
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
          let before: AssetSnapshot | null = null;
          let assetId: string;
          if (input.choice.kind === 'reuse') {
            before = getProjectAsset(db, input.choice.assetId);
            if (before.asset.deleted_at !== null) throw new Error('asset is deleted');
            if (before.asset.metadata_revision !== input.choice.assetExpectedRevision)
              throw new Error('asset revision conflict');
            verifyFile(db, scope.folder, assetFileOf(before.asset), candidate.digest);
            assetId = before.asset.id;
            if (
              candidate.mediaQualification?.status === 'ready' &&
              before.asset.media_id === null
            ) {
              const importedId = importQualifiedMedia(db, scope, candidate);
              const imported = getProjectAsset(db, importedId).asset;
              db.prepare('DELETE FROM project_assets WHERE id=?').run(importedId);
              db.prepare(
                'UPDATE project_assets SET file_id=NULL,source_file_id=NULL,media_id=? WHERE id=?',
              ).run(imported.media_id, assetId);
            }
          } else if (candidate.mediaQualification?.status === 'ready') {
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
              'UPDATE project_assets SET display_name=?,description=?,source_text=?,license_text=?,access_text=? WHERE id=?',
            ).run(
              info.displayName,
              info.description,
              info.sourceText,
              info.licenseText,
              info.accessText,
              assetId,
            );
          }
          const status =
            candidate.mediaQualification?.status ??
            before?.asset.media_qualification_status ??
            null;
          db.prepare('UPDATE project_assets SET media_qualification_status=? WHERE id=?').run(
            status,
            assetId,
          );
          if (
            before &&
            (input.association !== null || status !== before.asset.media_qualification_status)
          )
            db.prepare(
              'UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?',
            ).run(assetId);
          if (input.association !== null) {
            insertProjectAssetLink(
              db,
              assetId,
              input.association.target,
              input.association.information,
            );
          }
          rememberAssetChange(db, scope.sessionId, before, assetId);
          return getProjectAsset(db, assetId);
        },
      ),
    { operationId: input.operationId },
  );
  cancelAssetCandidate(scope, input.candidateId);
  return result;
}
