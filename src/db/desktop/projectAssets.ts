import type { DesktopMediaProbe } from '../../desktop/mediaQualification';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { assertAssetFileReady, type AssetFile } from './projectAssetReferences';
type Sqlite = InstanceType<typeof Database>;
export interface ProjectAssetRow {
  id: string;
  media_id: string | null;
  file_id: string | null;
  source_file_id: string | null;
  media_qualification_status: DesktopMediaProbe['status'] | null;
  display_name: string;
  description: string | null;
  source_text: string | null;
  license_text: string | null;
  access_text: string | null;
  metadata_revision: number;
  lifecycle_generation: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  retain_until: string | null;
  reminder_shown_at: string | null;
}
export interface ProjectAssetLinkRow {
  id: string;
  asset_id: string;
  project_id: string | null;
  manuscript_id: string | null;
  unit_id: string | null;
  lexeme_id: string | null;
  purpose_note: string | null;
  additional_restriction: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
}
export interface AssetSnapshot {
  asset: ProjectAssetRow;
  links: ProjectAssetLinkRow[];
}
export function readAssetSnapshot(db: Sqlite, id: string): AssetSnapshot | null {
  const asset = db.prepare('SELECT * FROM project_assets WHERE id=?').get(id) as
    ProjectAssetRow | undefined;
  if (!asset) return null;
  const links = db
    .prepare('SELECT * FROM project_asset_links WHERE asset_id=? ORDER BY id')
    .all(id) as ProjectAssetLinkRow[];
  return { asset, links };
}
export function assetFileOf(row: ProjectAssetRow): AssetFile {
  if (row.file_id !== null) return { kind: 'attachment', id: row.file_id };
  if (row.media_id !== null) return { kind: 'media', id: row.media_id };
  if (row.source_file_id !== null) return { kind: 'source', id: row.source_file_id };
  throw new Error('asset file is missing');
}
export function registerProjectAsset(db: Sqlite, file: AssetFile, displayName: string): string {
  assertAssetFileReady(db, file);
  if (displayName.trim() === '' || displayName.includes('\0'))
    throw new Error('attachment display name is invalid');
  const column = { attachment: 'file_id', media: 'media_id', source: 'source_file_id' }[file.kind];
  const id = randomUUID(),
    now = new Date().toISOString();
  db.prepare(
    `INSERT INTO project_assets(id,${column},display_name,created_at,updated_at) VALUES (?,?,?,?,?)`,
  ).run(id, file.id, displayName, now, now);
  return id;
}
export function registerMediaAsset(db: Sqlite, mediaId: string, name: string): void {
  if (
    db
      .prepare('SELECT 1 FROM project_assets WHERE media_id=? AND deleted_at IS NULL')
      .get(mediaId) !== undefined
  )
    return;
  const id = registerProjectAsset(db, { kind: 'media', id: mediaId }, name);
  db.prepare(
    "UPDATE project_assets SET media_qualification_status='ready' WHERE id=? AND EXISTS (SELECT 1 FROM media WHERE media.id=project_assets.media_id AND duration>0)",
  ).run(id);
}
export function registerSourceAsset(
  db: Sqlite,
  source: { relpath: string; sha256: string; format: string },
  name: string,
  byteSize: number,
): void {
  let row = db
    .prepare('SELECT id FROM project_source_files WHERE relpath=?')
    .get(source.relpath) as { id: string } | undefined;
  if (!row) {
    const id = randomUUID();
    db.prepare(
      `INSERT INTO project_source_files(id,sha256,extension,relpath,byte_size,mime_type,state,created_at)
      VALUES (?,?,?,?,?,'application/octet-stream','ready',?)`,
    ).run(id, source.sha256, source.format, source.relpath, byteSize, new Date().toISOString());
    row = { id };
  }
  assertAssetFileReady(db, { kind: 'source', id: row.id });
  if (
    db
      .prepare('SELECT 1 FROM project_assets WHERE source_file_id=? AND deleted_at IS NULL')
      .get(row.id) === undefined
  )
    registerProjectAsset(db, { kind: 'source', id: row.id }, name);
}

/** Until explicit link allocation is supplied, structural edits must not silently choose a side. */
export function assertUnitAssetsAllocated(db: Sqlite, unitIds: readonly string[]): void {
  if (unitIds.length === 0) return;
  const linked = db
    .prepare(
      `WITH RECURSIVE scope(id) AS (
    SELECT id FROM units WHERE id IN (${unitIds.map(() => '?')})
    UNION SELECT u.id FROM units u JOIN scope s ON u.parent_unit_id=s.id
  ) SELECT 1 FROM project_asset_links l JOIN scope s ON l.unit_id=s.id LIMIT 1`,
    )
    .get(...unitIds);
  if (linked !== undefined) throw new Error('unit asset links require allocation');
}

export type AssetTarget = { kind: 'project' | 'manuscript' | 'unit' | 'lexeme'; id: string };
export interface AssetEdit {
  assetId: string;
  assetExpectedRevision: number;
  operationId: string;
}
export interface AssetInformation {
  displayName: string;
  description: string | null;
  sourceText: string | null;
  licenseText: string | null;
  accessText: string | null;
}
export interface AssetLinkInformation {
  purposeNote: string | null;
  additionalRestriction: string | null;
}
export type AssetPatch = AssetEdit & { patch: Partial<AssetInformation> };
export type AssetLinkCreate = AssetEdit & {
  target: AssetTarget;
  information: AssetLinkInformation;
};
export type AssetLinkEdit = AssetEdit & { linkId: string; linkExpectedRevision: number };
export type AssetLinkPatch = AssetLinkEdit & { patch: Partial<AssetLinkInformation> };
export function getProjectAsset(db: Sqlite, assetId: string): AssetSnapshot {
  const value = readAssetSnapshot(db, assetId);
  if (!value) throw new Error('asset is missing');
  return value;
}
export function listProjectAssets(
  db: Sqlite,
  input: { query: string; deleted: boolean },
): ProjectAssetRow[] {
  return db
    .prepare(
      `SELECT * FROM project_assets WHERE ${input.deleted ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL'}
    AND instr(lower(display_name),lower(?))>0 ORDER BY updated_at DESC,id`,
    )
    .all(input.query) as ProjectAssetRow[];
}
export function assetTargetAvailability(db: Sqlite, target: AssetTarget): boolean | undefined {
  const queries = {
    project: 'SELECT 1 AS available FROM project WHERE id=?',
    manuscript: 'SELECT deleted_at IS NULL AS available FROM manuscripts WHERE id=?',
    unit: `SELECT l.deleted_at IS NULL AND m.deleted_at IS NULL AS available
      FROM units u JOIN layers l ON l.id=u.layer_id JOIN manuscripts m ON m.id=l.manuscript_id
      WHERE u.id=?`,
    lexeme: "SELECT 1 AS available FROM lexemes WHERE id=? AND kind='entry'",
  };
  const row = db.prepare(queries[target.kind]).get(target.id) as { available: number } | undefined;
  return row === undefined ? undefined : row.available === 1;
}

export function assertAssetTarget(db: Sqlite, target: AssetTarget): void {
  if (assetTargetAvailability(db, target) !== true)
    throw new Error('asset target is missing or unavailable');
}

export function assetLinkManuscript(db: Sqlite, link: ProjectAssetLinkRow): string | null {
  if (link.manuscript_id !== null) return link.manuscript_id;
  if (link.unit_id === null) return null;
  const row = db
    .prepare(
      'SELECT manuscript_id FROM layers JOIN units ON units.layer_id=layers.id WHERE units.id=?',
    )
    .get(link.unit_id) as { manuscript_id: string } | undefined;
  return row?.manuscript_id ?? null;
}

export function assetReceiptManuscript(db: Sqlite, links: ProjectAssetLinkRow[]): string | null {
  const manuscripts = new Set(links.map((link) => assetLinkManuscript(db, link)));
  return manuscripts.size === 1 ? ([...manuscripts][0] ?? null) : null;
}

export function assetLinkTarget(link: ProjectAssetLinkRow): AssetTarget {
  if (link.project_id !== null) return { kind: 'project', id: link.project_id };
  if (link.manuscript_id !== null) return { kind: 'manuscript', id: link.manuscript_id };
  if (link.unit_id !== null) return { kind: 'unit', id: link.unit_id };
  if (link.lexeme_id !== null) return { kind: 'lexeme', id: link.lexeme_id };
  throw new Error('asset target is missing');
}
