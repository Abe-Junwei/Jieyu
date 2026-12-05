import { randomUUID } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { mediaRelpath } from './media';
import {
  cancelAssetCandidate,
  requireAssetCandidate,
  type AssetScope,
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
          } else {
            let file = existingFile(db, candidate.digest);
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
            const info = input.choice.information;
            db.prepare(
              'UPDATE project_assets SET description=?,source_text=?,license_text=?,access_text=? WHERE id=?',
            ).run(info.description, info.sourceText, info.licenseText, info.accessText, assetId);
          }
          if (input.association !== null) {
            insertProjectAssetLink(
              db,
              assetId,
              input.association.target,
              input.association.information,
            );
            if (before)
              db.prepare(
                'UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?',
              ).run(assetId);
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
