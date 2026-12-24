import { projectFileName } from '../../utils/projectFileName';
import {
  consumeImportName,
  type PresetImportIntent,
  type FileImportIntent,
} from './namingPresetImport';
import { assetImportDigest } from './importOutcome';
import { beginSourceStep } from './manuscriptDirectTextHistory';
import { timingForImport } from './projectAssetProbe';
import { importTimedMedia, verifyFile, existingFile } from './projectAssetTimedImport';
import { randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import type Database from 'better-sqlite3';
import { assetPreviewDuration, type DesktopMediaProbe } from '../../desktop/mediaQualification';
import { withEditReceipt } from './editReceipts';
import { storeMediaRow } from './media';
import {
  cancelAssetCandidate,
  extensionForMediaMime,
  requireAssetCandidate,
  type AssetScope,
} from './projectAssetCandidates';
import { readAssetSensitivity } from './projectAssetSensitivity';
import { stageManagedAsset, hashAssetFileSync, managedAssetPath } from './projectAssetFiles';
import { rememberAssetChange } from './projectAssetHistory';
import { insertProjectAssetLink } from './projectAssetOperations';
import { queueUnreferencedAttachment, type AssetFile } from './projectAssetReferences';
import { mergeAssetCapture, writeAssetCapture, type CapturePatch } from './assetCapture';
import { assertSchemeAllowed } from './assetOrthography';
import { assetContentFile } from './projectAssetContent';
import {
  assetFileOf,
  assetReceiptManuscript,
  getProjectAsset,
  registerProjectAsset,
  writeAssetLanguages,
  type AssetInformation,
  type AssetLinkInformation,
  type AssetSnapshot,
  type AssetTarget,
} from './projectAssets';
import { withHistoryTransaction, onHistoryRollback } from './sessionHistory';

type Sqlite = InstanceType<typeof Database>;
export interface AssetImport {
  naming?: PresetImportIntent | FileImportIntent;
  candidateId: string;
  operationId: string;
  choice:
    | { kind: 'new'; information: AssetInformation; capture?: CapturePatch }
    | { kind: 'reuse'; assetId: string; assetExpectedRevision: number };
  association: { target: AssetTarget; information: AssetLinkInformation } | null;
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
          importDigest: () => assetImportDigest(db, scope, { ...input }),
          manuscriptId: (result) => assetReceiptManuscript(db, result.links),
        },
        () => {
          const candidate = requireAssetCandidate(scope, input.candidateId);
          candidate.staged.verify();
          if (input.naming) {
            if (input.choice.kind !== 'new' || input.operationId.trim() === '')
              throw Error('invalid naming request');
            consumeImportName(
              db,
              scope,
              input.candidateId,
              input.naming,
              input.choice.information.displayName,
            );
          }
          const finish = beginSourceStep(db, scope.sessionId, 'assets.import', {
            target: input.association?.target,
            assetId: input.choice.kind === 'reuse' ? input.choice.assetId : undefined,
          });
          let before: AssetSnapshot | null = null;
          let assetId: string;
          let preserveProof = false;
          let saved;
          const timing = timingForImport(db, candidate);
          const duration = assetPreviewDuration(timing);
          if (input.choice.kind === 'reuse') {
            before = getProjectAsset(db, input.choice.assetId);
            if (before.asset.deleted_at !== null) throw new Error('asset is deleted');
            if (before.asset.metadata_revision !== input.choice.assetExpectedRevision)
              throw new Error('asset revision conflict');
            verifyFile(db, scope.folder, assetFileOf(before.asset), candidate.digest);
            assetId = before.asset.id;
            preserveProof = readAssetSensitivity(db, assetId).get(assetId)?.consentPeople != null;
            if (duration !== undefined && before.asset.media_id === null) {
              if (preserveProof) throw new Error('evidence in use');
              if (before.languages?.some((row) => row.orthographyId != null) === true)
                throw Error('audio or video does not accept orthography');
              const imported = importTimedMedia(db, scope, candidate, duration);
              saved = imported.saved;
              const mediaId = imported.mediaId;
              db.prepare(
                'UPDATE project_assets SET file_id=NULL,source_file_id=NULL,media_id=? WHERE id=?',
              ).run(mediaId, assetId);
              if (before.asset.file_id !== null)
                queueUnreferencedAttachment(db, before.asset.file_id);
            }
          } else if (duration !== undefined) {
            const imported = importTimedMedia(db, scope, candidate, duration);
            saved = imported.saved;
            assetId = registerProjectAsset(
              db,
              { kind: 'media', id: imported.mediaId },
              input.choice.information.displayName,
            );
          } else {
            let file =
              candidate.mediaQualification === null
                ? existingFile(db, candidate.digest)
                : (db
                    .prepare("SELECT id,'attachment' AS kind FROM attachment_files WHERE sha256=?")
                    .get(candidate.digest) as AssetFile | undefined);
            if (file) verifyFile(db, scope.folder, file, candidate.digest);
            else {
              candidate.staged.reconnect(undefined, onHistoryRollback);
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
              projectFileName(info.displayName),
              info.description,
              info.sourceText,
              info.licenseText,
              info.accessText,
              info.sharingAllowed ?? 0,
              assetId,
            );
            if (input.choice.capture)
              writeAssetCapture(db, assetId, null, mergeAssetCapture(null, input.choice.capture));
            attachUniqueObjectLanguage(db, scope.folder, assetId);
          }
          // Reuse verified the same bytes. A later probe must not change the
          // playback mode of manuscripts that already reference this silent asset.
          const status =
            before &&
            (preserveProof ||
              before.asset.media_qualification_status === 'ready-video-only' ||
              (candidate.previewDurationSec !== undefined && before.asset.media_id !== null))
              ? before.asset.media_qualification_status
              : (timing.mediaQualification?.status ??
                before?.asset.media_qualification_status ??
                null);
          db.prepare('UPDATE project_assets SET media_qualification_status=? WHERE id=?').run(
            status,
            assetId,
          );
          if (
            before &&
            (input.association !== null ||
              status !== before.asset.media_qualification_status ||
              (duration !== undefined && before.asset.media_id === null))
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
          rememberAssetChange(
            db,
            scope.sessionId,
            before,
            assetId,
            saved,
            directText,
            undefined,
            input.naming !== undefined,
          );
          finish?.();
          return getProjectAsset(db, assetId);
        },
      ),
    { operationId: input.operationId },
  );
  cancelAssetCandidate(scope, input.candidateId);
  return result;
}

function attachUniqueObjectLanguage(db: Sqlite, folder: string, assetId: string) {
  const rows = db
    .prepare(
      `SELECT language_id AS languageId, orthography_id AS orthographyId
       FROM project_languages WHERE role='object' ORDER BY sort_order, language_id`,
    )
    .all() as { languageId: string; orthographyId: string | null }[];
  if (rows.length !== 1) return;
  const chosen = rows[0]!;
  let orthographyId = chosen.orthographyId;
  if (orthographyId !== null) {
    const file = assetContentFile(db, assetId);
    try {
      assertSchemeAllowed(file, managedAssetPath(folder, file.relpath));
    } catch {
      orthographyId = null;
    }
  }
  writeAssetLanguages(db, assetId, [{ languageId: chosen.languageId, orthographyId }]);
}

interface UnavailableMediaRow {
  file_id: string;
  id: string;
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
      `SELECT a.id, a.file_id, f.relpath, f.sha256, f.mime_type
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
          "SELECT 1 FROM project_assets WHERE id=? AND file_id=? AND deleted_at IS NULL AND media_qualification_status='unavailable' AND NOT EXISTS (SELECT 1 FROM fieldwork_asset_languages WHERE asset_id=project_assets.id AND orthography_id IS NOT NULL)",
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
  let undoCopy: (() => void) | undefined;
  if (existing) verifyFile(db, folder, { kind: 'media', id: existing.id }, row.sha256);
  else {
    const staged = await stageManagedAsset(folder, relpath, absolute, row.sha256);
    try {
      if (!available()) return;
      staged.publish((action) => {
        undoCopy = action;
      });
    } finally {
      staged.discard();
    }
  }
  try {
    const now = new Date().toISOString();
    db.transaction(() => {
      if (!available()) throw Error('asset qualification changed');
      const mediaId =
        existing?.id ??
        storeMediaRow(db, folder, {
          relpath,
          sha256: row.sha256,
          filename: row.mime_type === 'video/quicktime' ? 'media.mov' : relpath,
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
    })();
  } catch (error) {
    undoCopy?.();
    throw error;
  }
}
