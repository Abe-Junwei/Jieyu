import { projectFileName } from '../../utils/projectFileName';
import { assertAssetRename } from './namingPresetImport';
import { writeRelations, materialReceipt } from './materialRelations';
import { suspendDirectText, type DirectTextChange } from './manuscriptDirectText';
import { mergeAssetCapture, writeAssetCapture } from './assetCapture';
import { assertAssetFileDigest } from './projectAssetFiles';
import { assertSchemeAllowed } from './assetOrthography';
import { assetContentFile } from './projectAssetContent';
import { managedAssetPath } from './projectAssetFiles';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { rememberAssetChange } from './projectAssetHistory';
import { assertAssetFileReady } from './projectAssetReferences';
import {
  getProjectAsset,
  writeAssetLanguages,
  assetFileOf,
  assetReceiptManuscript,
  assertAssetTarget,
  assetLinkTarget,
  type AssetEdit,
  type AssetPatch,
  type AssetLinkCreate,
  type AssetLinkEdit,
  type AssetLinkPatch,
  type AssetSnapshot,
  type AssetTarget,
  type AssetLinkInformation,
} from './projectAssets';
type Sqlite = InstanceType<typeof Database>;
function edit(
  db: Sqlite,
  sessionId: string | null,
  kind: string,
  input: AssetEdit,
  apply: (before: AssetSnapshot) => boolean | DirectTextChange,
): AssetSnapshot {
  let priorLinks: AssetSnapshot['links'] = [];
  return withEditReceipt<AssetSnapshot>(
    db,
    {
      operationId: input.operationId,
      kind,
      payload: { ...input },
      manuscriptId: (result) => assetReceiptManuscript(db, [...priorLinks, ...result.links]),
    },
    () => {
      const before = getProjectAsset(db, input.assetId);
      priorLinks = before.links;
      if (before.asset.deleted_at !== null) throw new Error('asset is deleted');
      if (before.asset.metadata_revision !== input.assetExpectedRevision)
        throw new Error('asset revision conflict');
      const applied = apply(before);
      const patch = kind === 'assets.patch' ? (input as AssetPatch).patch.material : undefined;
      const material = patch
        ? writeRelations(db, { kind: 'asset', id: input.assetId }, patch)
        : undefined;
      if (
        applied !== false ||
        (material && JSON.stringify(material.before) !== JSON.stringify(material.after))
      ) {
        db.prepare(
          `UPDATE project_assets SET metadata_revision=metadata_revision+1,
        updated_at=CASE WHEN ? THEN ? ELSE updated_at END WHERE id=?`,
        ).run(kind === 'assets.patch' ? 1 : 0, new Date().toISOString(), input.assetId);
        // fieldwork_revision_* also advances the revision for a changed capture.
        const stored = getProjectAsset(db, input.assetId);
        const changedCapture = JSON.stringify(stored.capture) !== JSON.stringify(before.capture);
        if (
          stored.asset.metadata_revision !==
          before.asset.metadata_revision + 1 + Number(changedCapture)
        )
          throw new Error('asset revision readback failed');
        if (sessionId !== null)
          rememberAssetChange(
            db,
            sessionId,
            before,
            input.assetId,
            undefined,
            typeof applied === 'boolean' ? undefined : applied,
            material,
          );
      }
      const result = getProjectAsset(db, input.assetId);
      return material ? { ...result, materialReceipt: materialReceipt(material) } : result;
    },
  );
}
export function patchProjectAsset(
  db: Sqlite,
  sessionId: string | null,
  folder: string,
  input: AssetPatch,
): AssetSnapshot {
  return edit(db, sessionId, 'assets.patch', input, (before) => {
    if (before.asset.lifecycle_generation !== input.assetExpectedGeneration)
      throw new Error('asset lifecycle conflict');
    assertAssetFileReady(db, assetFileOf(before.asset));
    const patch = { ...input.patch };
    if (patch.displayName !== undefined && patch.displayName !== before.asset.display_name) {
      patch.displayName = projectFileName(patch.displayName);
      assertAssetRename(db, before.asset.display_name, patch.displayName);
    }
    const fields = {
      displayName: 'display_name',
      description: 'description',
      sourceText: 'source_text',
      licenseText: 'license_text',
      accessText: 'access_text',
      sharingAllowed: 'sharing_allowed',
    } as const;
    const rows = input.patch.languages;
    if (rows?.some((row) => row.orthographyId !== null) === true) {
      const file = assetContentFile(db, input.assetId);
      const absolute = managedAssetPath(folder, file.relpath);
      assertAssetFileDigest(absolute, file.sha256);
      assertSchemeAllowed(file, absolute);
    }
    const languagesChanged = rows ? writeAssetLanguages(db, input.assetId, rows) : false;
    const prior = before.capture ?? null;
    const changed = writeAssetCapture(
      db,
      input.assetId,
      prior,
      mergeAssetCapture(prior, input.patch),
    );
    const keys = (Object.keys(fields) as (keyof typeof fields)[]).filter(
      (key) => patch[key] !== undefined && before.asset[fields[key]] !== patch[key],
    );
    if (keys.length === 0) return changed || languagesChanged;
    db.prepare(`UPDATE project_assets SET ${keys.map((key) => `${fields[key]}=?`)} WHERE id=?`).run(
      ...keys.map((key) => patch[key]!),
      input.assetId,
    );
    return true;
  });
}
export function linkProjectAsset(
  db: Sqlite,
  sessionId: string | null,
  folder: string,
  input: AssetLinkCreate,
): AssetSnapshot {
  return edit(db, sessionId, 'assets.link', input, (before) => {
    assertAssetFileReady(db, assetFileOf(before.asset));
    const file = assetContentFile(db, input.assetId);
    const absolute = managedAssetPath(folder, file.relpath);
    assertAssetFileDigest(absolute, file.sha256);
    return insertProjectAssetLink(db, input.assetId, input.target, input.information) ?? true;
  });
}
export function insertProjectAssetLink(
  db: Sqlite,
  assetId: string,
  target: AssetTarget,
  information: AssetLinkInformation,
): DirectTextChange | undefined {
  assertAssetTarget(db, target);
  if (target.kind !== 'manuscript' && target.kind !== 'lexeme')
    throw new Error('project and unit asset associations are retired');
  if (
    target.kind === 'manuscript' &&
    (information.purposeNote !== null || information.additionalRestriction !== null)
  )
    throw new Error('manuscript attachments do not have association information');
  const column = target.kind === 'manuscript' ? 'manuscript_id' : 'lexeme_id';
  if (
    db
      .prepare(`SELECT 1 FROM project_asset_links WHERE asset_id=? AND ${column}=?`)
      .get(assetId, target.id) !== undefined
  )
    throw new Error('asset target is already linked');
  const directText =
    target.kind === 'manuscript' ? suspendDirectText(db, target.id, assetId) : undefined;
  const now = new Date().toISOString(),
    id = randomUUID();
  db.prepare(
    `INSERT INTO project_asset_links(id,asset_id,${column},purpose_note,additional_restriction,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`,
  ).run(
    id,
    assetId,
    target.id,
    information.purposeNote,
    information.additionalRestriction,
    now,
    now,
  );
  const stored = getProjectAsset(db, assetId).links.find((link) => link.id === id);
  if (
    !stored ||
    stored[column] !== target.id ||
    stored.purpose_note !== information.purposeNote ||
    stored.additional_restriction !== information.additionalRestriction
  )
    throw Error('asset link readback failed');
  return directText;
}
function existingLink(before: AssetSnapshot, input: AssetLinkEdit) {
  const link = before.links.find((row) => row.id === input.linkId);
  if (!link) throw new Error('asset link is missing');
  if (link.revision !== input.linkExpectedRevision) throw new Error('asset link revision conflict');
  return link;
}
export function patchProjectAssetLink(
  db: Sqlite,
  sessionId: string,
  input: AssetLinkPatch,
): AssetSnapshot {
  return edit(db, sessionId, 'assets.link', input, (before) => {
    assertAssetFileReady(db, assetFileOf(before.asset));
    const link = existingLink(before, input);
    assertAssetTarget(db, assetLinkTarget(link));
    if (link.lexeme_id === null) throw new Error('association information is dictionary-only');
    const fields = {
      purposeNote: 'purpose_note',
      additionalRestriction: 'additional_restriction',
    } as const;
    const keys = (Object.keys(input.patch) as (keyof typeof fields)[]).filter(
      (key) => link[fields[key]] !== input.patch[key],
    );
    if (keys.length === 0) return false;
    db.prepare(
      `UPDATE project_asset_links SET ${keys.map((key) => `${fields[key]}=?`)},revision=revision+1,updated_at=? WHERE id=?`,
    ).run(...keys.map((key) => input.patch[key]!), new Date().toISOString(), input.linkId);
    return true;
  });
}
export function unlinkProjectAsset(
  db: Sqlite,
  sessionId: string,
  input: AssetLinkEdit,
): AssetSnapshot {
  return edit(db, sessionId, 'assets.unlink', input, (before) => {
    existingLink(before, input);
    db.prepare('DELETE FROM project_asset_links WHERE id=?').run(input.linkId);
    if (getProjectAsset(db, input.assetId).links.some((link) => link.id === input.linkId))
      throw Error('asset unlink readback failed');
    return true;
  });
}
