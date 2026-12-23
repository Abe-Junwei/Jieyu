import { assertIdentifierIntegrity, hasIdentifierLedger } from './projectIdentifiers';
import { readAssetSensitivity } from './projectAssetSensitivity';
import { assertConversionIntegrity } from './conversionSource';
import {
  analysisGraphFingerprint,
  type AnalysisGraphPayload,
} from '../../annotation/analysisGraphDomain';
import { rejectPendingSourceEdit } from './sourceAlignmentGuard';
import { readAssetSnapshot } from './projectAssets';
import { assertProjectAssetIntegrity } from './projectAssetIntegrity';
import { attachmentReferenced, withAssetFileSnapshot } from './projectAssetReferences';
import { managedAssetPath } from './projectAssetFiles';
import {
  isArchivedVideoProxy,
  readBackupVideoProxies,
  restoreBackupVideoProxies,
} from './videoProxyArchive';
import type { VideoOriginalProblem } from './videoProxyFiles';
import { createHash, randomUUID } from 'node:crypto';
import { scopePeople, finishScopedPeople, anonymizeVideoPeople } from './exchangePeople';
import { checkPeoplePayload, assertPeopleIntegrity } from './peopleIntegrity';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { openProject } from './openProject';
import { assertZipBounded } from './zipBounds';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';
import { projectManuscriptCatalog } from './projectExchangeCatalog';
import {
  insertProjectPayload,
  assertCurrentProjectPayload,
  projectTableNames,
  projectColumnNames,
} from './projectExchangePayload';

type SqliteDatabase = InstanceType<typeof Database>;
type Row = Record<string, unknown>;

/** Old Dexie JYT stays formatVersion 1. This payload is the desktop table snapshot. */
export const DESKTOP_JYT_FORMAT_VERSION = 3;
const JYT_MIMETYPE = 'application/vnd.jieyu.jyt';
const JYM_MIMETYPE = 'application/vnd.jieyu.jym';
const MIME_PATH = 'mimetype';
const MANIFEST_PATH = 'META-INF/manifest.json';
const DATA_PATH = 'data/project.json';
const MEDIA_PREFIX = 'media/';
const MEDIA_ID = /^[A-Za-z0-9_-]+$/;
const ATTACHMENT_PREFIX = 'attachments/objects/';
const SOURCE_PREFIX = 'sources/';
const SOURCE_PATH = /^sources\/[0-9a-f]{64}(?:\.[a-z0-9]+)?$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
/** ponytail: one zip, audio included, 32 MiB. Raise this when a real project exceeds it. */
const MAX_PACKAGE_BYTES = 32 * 1024 * 1024;
const IDENT = /^[a-z_]+$/;
const SHARED_FIELD_TARGETS = new Set([
  'project',
  'source',
  'speaker',
  'conversation',
  'message',
  'orthography',
  'orthography-bridge',
]);

interface Scope {
  wanted: Set<string>;
  mediaIds: Set<string>;
  layerIds: Set<string>;
  unitIds: Set<string>;
  tokenIds: Set<string>;
  morphemeIds: Set<string>;
  noteIds: Set<string>;
  batchIds: Set<string>;
  textIds: Set<string>;
  languageRangeIds: Set<string>;
  assetIds: Set<string>;
  fileIds: Set<string>;
  sourceFileIds: Set<string>;
  assetLinkIds: Set<string>;
}

export function saveDesktopPackage(file: string, bytes: Uint8Array): { file: string } {
  writeFileSync(file, bytes);
  return { file };
}

export function assertExportTarget(
  folder: string,
  file: string,
  protectedRelpaths: readonly string[] = [],
): void {
  const blocked = new Set<string>();
  const identities = new Set<string>();
  const remember = (candidate: string) => {
    const resolved = path.resolve(candidate);
    blocked.add(resolved);
    if (!existsSync(resolved)) return;
    const info = statSync(resolved, { bigint: true });
    identities.add(`${info.dev}:${info.ino}`);
    try {
      blocked.add(realpathSync(resolved));
    } catch {
      // The resolved path stays blocked when realpath cannot follow it.
    }
  };
  for (const name of [
    'project.sqlite',
    'project.sqlite-journal',
    'project.sqlite-wal',
    'project.sqlite-shm',
  ]) {
    remember(path.join(folder, name));
  }
  for (const relpath of protectedRelpaths) remember(path.join(folder, relpath));
  for (const directory of ['sources', 'attachments/objects', 'media']) {
    const root = path.join(folder, directory);
    if (existsSync(root)) {
      for (const name of readdirSync(root)) remember(path.join(root, name));
    }
  }
  const target = path.resolve(file);
  if (blocked.has(target)) throw new Error('export target is the open project');
  if (!existsSync(target)) return;
  const info = statSync(target, { bigint: true });
  if (identities.has(`${info.dev}:${info.ino}`)) {
    throw new Error('export target is the open project');
  }
  try {
    if (blocked.has(realpathSync(target))) throw new Error('export target is the open project');
  } catch (error) {
    if (error instanceof Error && error.message === 'export target is the open project')
      throw error;
  }
}

export function exportDesktopJyt(db: SqliteDatabase): Uint8Array {
  return pack(snapshot(db), null, null, null, null);
}

export function exportDesktopJym(
  db: SqliteDatabase,
  folder: string,
  purpose: 'exchange' | 'backup' = 'exchange',
): Uint8Array {
  return withAssetFileSnapshot(db, () => {
    const tables = snapshot(db, purpose);
    const unavailable = purpose === 'backup' ? new Map<string, VideoOriginalProblem>() : undefined;
    const media = readMediaFiles(folder, tables.media ?? [], unavailable);
    const videoProxies =
      unavailable !== undefined && unavailable.size > 0
        ? readBackupVideoProxies(tables, folder, unavailable, MAX_PACKAGE_BYTES)
        : undefined;
    return pack(
      tables,
      null,
      media,
      readAttachmentFiles(folder, tables.attachment_files ?? []),
      readSourceFiles(folder, [
        ...(tables.project_source_files ?? []),
        ...(tables.unit_texts ?? []),
        ...(tables.lexemes ?? []),
      ]),
      videoProxies,
    );
  });
}

export function exportDesktopManuscriptJyt(
  db: SqliteDatabase,
  manuscriptIds: readonly string[],
): Uint8Array {
  const selected = [...new Set(manuscriptIds)];
  const tables = manuscriptExchangeTables(db, selected);
  scopePeople(tables);
  projectManuscriptCatalog(tables);
  finishScopedPeople(tables);
  return pack(tables, selected, null, null, null);
}

function manuscriptExchangeTables(
  db: SqliteDatabase,
  selected: readonly string[],
  purpose: 'exchange' | 'video' = 'exchange',
) {
  if (selected.length === 0) throw new Error('manuscript export needs a selection');
  for (const id of selected) {
    const row = db.prepare('SELECT deleted_at FROM manuscripts WHERE id = ?').get(id) as
      { deleted_at: string | null } | undefined;
    if (!row) throw new Error('manuscript is missing');
    if (row.deleted_at !== null) throw new Error('manuscript is deleted');
  }
  // Include equivalent originals in all three file stores before reducing a video package.
  const tables = snapshot(db, purpose);
  const sensitive = new Set(tables.asset_sensitivity!.map((row) => row.asset_id));
  const protectedHashes = new Set<unknown>();
  for (const [table, key] of [
    ['media', 'media_id'],
    ['attachment_files', 'file_id'],
    ['project_source_files', 'source_file_id'],
  ] as const) {
    const ids = new Set(
      tables.project_assets!.filter((row) => sensitive.has(row.id)).map((row) => row[key]),
    );
    for (const file of tables[table]!) if (ids.has(file.id)) protectedHashes.add(file.sha256);
  }
  if (purpose === 'video')
    for (const name of Object.keys(tables))
      if (!VIDEO_MANUSCRIPT_TABLES.has(name)) tables[name] = [];
  const scoped = filterManuscripts(tables, selected);
  if (
    [...scoped.media!, ...scoped.attachment_files!, ...scoped.project_source_files!].some((file) =>
      protectedHashes.has(file.sha256),
    )
  )
    throw Error('restricted original');
  return scoped;
}

function referencesSpeaker(value: unknown): boolean {
  return (Array.isArray(value) ? value : [value]).some(
    (ref) => isRecord(ref) && ref.targetType === 'speaker',
  );
}

function removeSpeakerFields(fields: Row): boolean {
  let changed = false;
  for (const [key, value] of Object.entries(fields)) {
    if (!referencesSpeaker(value)) continue;
    delete fields[key];
    changed = true;
  }
  return changed;
}

// A video manuscript package carries its annotations and the catalog rows they need.
const VIDEO_MANUSCRIPT_TABLES = new Set([
  'identifier_counters',
  'project',
  'project_languages',
  'media',
  'project_assets',
  'fieldwork_metadata',
  'speakers',
  'asset_people',
  'asset_roles',
  'asset_terms',
  'manuscript_people',
  'manuscript_roles',
  'manuscript_terms',
  'participant_terms',
  'unit_recipients',
  'speaker_consent_evidence',
  'asset_sensitivity',
  'languages',
  'language_display_names',
  'language_aliases',
  'language_catalog_history',
  'language_distribution_places',
  'language_observations',
  'fieldwork_asset_languages',
  'orthographies',
  'orthography_bridges',
  'manuscripts',
  'manuscript_languages',
  'layers',
  'layer_languages',
  'layer_links',
  'units',
  'layer_lane_locks',
  'unit_texts',
  'unit_text_language_ranges',
  'unit_text_language_evidence',
  'points',
  'tokens',
  'morphemes',
  'notes',
  'custom_field_definitions',
  'custom_field_options',
  'custom_field_values',
]);

function videoManuscriptTables(db: SqliteDatabase, manuscriptId: string): Record<string, Row[]> {
  rejectPendingSourceEdit(db, manuscriptId);
  const tables = manuscriptExchangeTables(db, [manuscriptId], 'video');
  tables.project = (tables.project ?? []).map((row) => ({ ...row, settings_json: '{}' }));
  scopePeople(tables);
  anonymizeVideoPeople(tables);
  // Language and graph extensions live inline, outside custom_field_values.
  for (const row of tables.languages ?? []) {
    const fields = JSON.parse(String(row.custom_fields_json)) as Row;
    if (removeSpeakerFields(fields)) row.custom_fields_json = JSON.stringify(fields);
  }
  for (const row of tables.units ?? []) {
    if (row.analysis_graph_json === null) continue;
    const graph = JSON.parse(String(row.analysis_graph_json)) as AnalysisGraphPayload;
    let changed = false;
    for (const item of [...graph.nodes, ...graph.relations]) {
      if (item.customFields && removeSpeakerFields(item.customFields)) changed = true;
    }
    if (changed) {
      row.analysis_graph_json = JSON.stringify(graph);
      row.graph_fingerprint = analysisGraphFingerprint(graph);
    }
  }
  // A shared field can have a safe value but a private speaker as its default.
  for (const row of tables.custom_field_definitions ?? []) {
    if (
      row.default_value_json !== null &&
      referencesSpeaker(JSON.parse(String(row.default_value_json)))
    )
      row.default_value_json = null;
  }
  tables.notes = (tables.notes ?? []).filter((row) => row.anchor_kind !== 'project');
  const noteIds = new Set(tables.notes.map((row) => row.id));
  tables.custom_field_values = (tables.custom_field_values ?? []).filter((row) => {
    if (referencesSpeaker(JSON.parse(String(row.value_json)))) return false;
    switch (row.target_type) {
      case 'note':
        return noteIds.has(row.target_id);
      default:
        return ['manuscript', 'layer', 'unit', 'media'].includes(String(row.target_type));
    }
  });
  const definitions = projectManuscriptCatalog(tables, 'used');
  tables.custom_field_definitions = (tables.custom_field_definitions ?? []).filter((row) =>
    definitions.has(row.id),
  );
  tables.custom_field_options = (tables.custom_field_options ?? []).filter((row) =>
    definitions.has(row.definition_id),
  );
  return tables;
}

function hasVideoExchangeAuthorization(db: SqliteDatabase, assetId: string): boolean {
  return (
    db
      .prepare(
        `SELECT 1 FROM project_assets a
       WHERE a.id=? AND a.sharing_allowed=1 AND a.deleted_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM project_asset_links l WHERE l.asset_id=a.id AND l.additional_restriction IS NOT NULL
       )`,
      )
      .get(assetId) !== undefined
  );
}

/** Invalidate the save dialog when a reviewed identity, source or permission changes. */
export function videoExchangeReviewKey(db: SqliteDatabase, manuscriptId: string) {
  const tables = manuscriptExchangeTables(db, [manuscriptId], 'video');
  const people = new Set([...tables.units!, ...tables.layer_lane_locks!].map((r) => r.speaker_id));
  for (const row of [
    ...tables.unit_recipients!,
    ...tables.asset_people!,
    ...tables.manuscript_people!,
  ])
    people.add(row.person_id);
  const profiles = tables.speakers!.filter((row) => people.has(row.id));
  return createHash('sha256')
    .update(
      JSON.stringify([
        tables.project?.[0]?.short_code,
        tables.identifier_counters,
        tables.manuscripts,
        tables.project_assets,
        tables.units,
        tables.unit_recipients,
        tables.layer_lane_locks,
        tables.manuscript_people,
        tables.asset_people,
        tables.asset_roles,
        tables.manuscript_roles,
        tables.asset_terms,
        tables.manuscript_terms,
        profiles,
      ]),
    )
    .digest('hex');
}

export function canExportVideoManuscriptMedia(db: SqliteDatabase, manuscriptId: string): boolean {
  const tables = videoManuscriptTables(db, manuscriptId);
  const asset = tables.project_assets?.[0];
  return (
    tables.project_assets?.length === 1 &&
    typeof asset?.id === 'string' &&
    typeof asset.media_id === 'string' &&
    tables.media?.length === 1 &&
    (tables.attachment_files?.length ?? 0) === 0 &&
    (tables.project_source_files?.length ?? 0) === 0 &&
    sourceReferences([...(tables.unit_texts ?? []), ...(tables.lexemes ?? [])]).size === 0 &&
    hasVideoExchangeAuthorization(db, asset.id)
  );
}

export function exportDesktopVideoManuscript(
  db: SqliteDatabase,
  folder: string,
  manuscriptId: string,
  include: 'annotations' | 'original' | 'proxy',
): Uint8Array {
  if (include === 'annotations')
    return pack(videoManuscriptTables(db, manuscriptId), [manuscriptId], null, null, null);
  return withAssetFileSnapshot(db, () => {
    if (!canExportVideoManuscriptMedia(db, manuscriptId))
      throw new Error('video sharing is not authorized');
    const selected = [manuscriptId];
    const tables = videoManuscriptTables(db, manuscriptId);
    const unavailable = include === 'proxy' ? new Map<string, VideoOriginalProblem>() : undefined;
    const media = readMediaFiles(folder, tables.media ?? [], unavailable);
    if (unavailable?.size === 0) throw new Error('video original is available');
    const videoProxies = unavailable
      ? readBackupVideoProxies(tables, folder, unavailable, MAX_PACKAGE_BYTES)
      : undefined;
    return pack(tables, selected, media, null, null, videoProxies);
  });
}

/** Fail closed before replacing or pruning a file in the current-format backup group. */
export function isCurrentDesktopBackup(bytes: Uint8Array, expectedProjectId?: string): boolean {
  try {
    const parsed = readPackage(bytes);
    if (parsed.kind !== 'jym' || parsed.selected) return false;
    if (expectedProjectId !== undefined && parsed.tables.project?.[0]?.id !== expectedProjectId)
      return false;
    assertCurrentProjectPayload(parsed.tables, parsed);
    return true;
  } catch {
    return false;
  }
}

export function desktopBackupCreatedAt(bytes: Uint8Array): string | null {
  const files = unzipSync(bytes, { filter: (file) => file.name === MANIFEST_PATH });
  const raw = files[MANIFEST_PATH];
  if (!raw) return null;
  const manifest = parseJson(raw);
  const created = isRecord(manifest) ? manifest.created : undefined;
  return typeof created === 'string' && Number.isFinite(Date.parse(created)) ? created : null;
}

export function importDesktopJyt(folder: string, bytes: Uint8Array): void {
  installPackage(folder, bytes, 'jyt');
}

type BackupRequirement = { expectedProjectId?: string };
export function importDesktopJym(
  folder: string,
  bytes: Uint8Array,
  backup?: BackupRequirement,
): void {
  installPackage(folder, bytes, 'jym', backup);
}

export function openDesktopManuscriptPackage(folder: string, file: string): void {
  const info = statSync(file);
  if (!info.isFile() || info.size > MAX_PACKAGE_BYTES)
    throw new Error('desktop package is unreadable');
  const extension = path.extname(file).toLowerCase();
  if (extension !== '.jyt' && extension !== '.jym')
    throw new Error('desktop package is unreadable');
  installPackage(folder, readFileSync(file), extension === '.jyt' ? 'jyt' : 'jym');
}

function installPackage(
  folder: string,
  bytes: Uint8Array,
  expected: 'jyt' | 'jym',
  backup?: BackupRequirement,
): void {
  const parsed = readPackage(bytes);
  if (parsed.kind !== expected) throw new Error('desktop package is unreadable');
  if (
    backup &&
    (parsed.selected ||
      (backup.expectedProjectId !== undefined &&
        parsed.tables.project?.[0]?.id !== backup.expectedProjectId))
  )
    throw Error('backup identity changed');
  if (existsSync(folder) && readdirSync(folder).length > 0) {
    throw new Error('import destination is not empty');
  }
  // Validate the complete payload before creating the target or publishing any originals.
  assertCurrentProjectPayload(parsed.tables, parsed);
  const target = path.join(folder, 'project.sqlite');
  const files =
    expected === 'jym'
      ? [
          ...mediaWrites(folder, parsed.tables.media ?? [], parsed.media),
          ...attachmentWrites(folder, parsed.tables.attachment_files ?? [], parsed.attachments),
          ...sourceWrites(folder, parsed.sources),
          ...sourceWrites(folder, parsed.videoProxies),
        ]
      : [];
  const written: string[] = [];
  try {
    for (const file of files) {
      mkdirSync(path.dirname(file.path), { recursive: true });
      const root = realpathSync(path.resolve(folder));
      const parent = realpathSync(path.dirname(file.path));
      if (parent !== root && !parent.startsWith(`${root}${path.sep}`)) {
        throw new Error('media path escapes the project folder');
      }
      const stored = path.join(parent, path.basename(file.path));
      writeFileSync(stored, file.bytes, { flag: 'wx' });
      written.push(stored);
    }
    const project = openProject(folder);
    try {
      insertProjectPayload(project.db, parsed.tables, parsed);
    } catch (error) {
      try {
        project.close('temporary');
      } catch {
        // The lock release is best-effort; the new file is still removed below.
      }
      throw error;
    }
    project.close('temporary');
  } catch (error) {
    for (const file of written) rmSync(file, { force: true });
    rmSync(target, { force: true });
    rmSync(`${target}-journal`, { force: true });
    throw error;
  }
}

// Ordinary packages carry current records. Old edit results can still contain retired identities.
// Text origin is derived from creation receipts. Asset snapshots also need scope checks in keepRow.
const EXCHANGE_ASSET_RECEIPTS = new Set([
  'assets.import',
  'assets.link',
  'assets.unlink',
  'assets.patch',
]);

function exchangeReceipts(db: SqliteDatabase, tables: Record<string, Row[]>): Row[] {
  const manuscripts = new Set(tables.manuscripts?.map((row) => row.id));
  const assets = new Map<string, string>();
  const retained: Row[] = [];
  for (const row of tables.edit_receipts ?? []) {
    // A retained file with unresolved cleanup requires the matching purge receipt on reopen.
    if (row.kind === 'assets.purge' && row.manuscript_id === null) {
      const result: unknown = JSON.parse(String(row.result_json));
      if (isRecord(result) && result.state === 'unknown') retained.push(row);
      continue;
    }
    if (!manuscripts.has(row.manuscript_id)) continue;
    if (row.kind === 'createText' || row.kind === 'createConfigured') {
      const result: unknown = JSON.parse(String(row.result_json));
      if (row.kind === 'createConfigured' && (!isRecord(result) || result.mode !== 'text'))
        continue;
      // listManuscripts needs only the origin. Never replay a redacted result as a successful edit.
      retained.push({
        ...row,
        operation_id: randomUUID(),
        digest: '0'.repeat(64),
        result_json: row.kind === 'createText' ? 'null' : '{"mode":"text"}',
      });
      continue;
    }
    if (
      tables.identifier_counters ||
      typeof row.kind !== 'string' ||
      !EXCHANGE_ASSET_RECEIPTS.has(row.kind)
    )
      continue;
    const result: unknown = JSON.parse(String(row.result_json));
    if (!isRecord(result) || !isRecord(result.asset) || typeof result.asset.id !== 'string')
      continue;
    const id = result.asset.id;
    if (!assets.has(id)) assets.set(id, JSON.stringify(readAssetSnapshot(db, id)));
    // A scoped asset can outlive its original description, capture data or link notes.
    if (assets.get(id) === row.result_json) retained.push(row);
  }
  return retained;
}

function snapshot(
  db: SqliteDatabase,
  purpose: 'exchange' | 'backup' | 'video' = 'exchange',
): Record<string, Row[]> {
  if (hasIdentifierLedger(db)) assertIdentifierIntegrity(db);
  assertProjectAssetIntegrity(db);
  assertPeopleIntegrity(db);
  assertConversionIntegrity(db);
  const tables: Record<string, Row[]> = {};
  for (const name of projectTableNames(db)) {
    // Diagnostic delivery summaries can reference people outside the exported manuscript.
    tables[name] =
      name === 'diagnostic_deliveries' && purpose !== 'backup' ? [] : selectAll(db, name);
  }
  if (purpose === 'exchange') {
    tables.edit_receipts = exchangeReceipts(db, tables);
    if (tables.identifier_origins) {
      // No authority to disclose external, missing, retired or protected originals.
      const sensitive = readAssetSensitivity(db);
      const assets = new Set(
        tables
          .project_assets!.filter(
            (row) => row.deleted_at === null && !sensitive.has(String(row.id)),
          )
          .map((row) => row.id),
      );
      const restrictedAlignments = new Set(
        tables
          .manuscript_source_alignments!.filter(
            (row) => row.original_asset_id !== null && !assets.has(row.original_asset_id),
          )
          .map((row) => row.manuscript_id),
      );
      const manuscripts = new Set(
        tables
          .manuscripts!.filter(
            (row) =>
              row.deleted_at === null &&
              !restrictedAlignments.has(row.id) &&
              (row.asset_id === null || assets.has(row.asset_id)),
          )
          .map((row) => row.id),
      );
      tables.identifier_origins = tables.identifier_origins.filter(
        (row) =>
          row.relation === 'derived' &&
          (row.asset_id === null ? manuscripts.has(row.manuscript_id) : assets.has(row.asset_id)) &&
          (row.source_domain === 'asset' ? assets : manuscripts).has(row.source_object_id),
      );
    }
  }
  if (purpose !== 'backup') {
    for (const row of tables.manuscripts!)
      Object.assign(row, { direct_text: 0, cloud_processing: 'unknown' });
    for (const row of tables.project_assets!)
      Object.assign(row, { sharing_allowed: 0, cloud_processing: 'unknown' });
  }
  // A promoted attachment can still be held by local undo. Packages carry the live media copy.
  const mediaHashes = new Set(tables.media?.map((row) => row.sha256));
  tables.attachment_files = (tables.attachment_files ?? []).filter(
    (row) =>
      row.state !== 'cleanup_pending' ||
      !mediaHashes.has(row.sha256) ||
      attachmentReferenced(db, String(row.id)),
  );
  return tables;
}

function filterManuscripts(
  tables: Record<string, Row[]>,
  selected: readonly string[],
): Record<string, Row[]> {
  const wanted = new Set(selected);
  const manuscripts = (tables.manuscripts ?? []).filter((row) => wanted.has(String(row.id)));
  const mediaIds = new Set<string>();
  const layerIds = idsWhere(tables.layers, (row) => wanted.has(String(row.manuscript_id)));
  const unitIds = idsWhere(tables.units, (row) => layerIds.has(String(row.layer_id)));
  const tokenIds = idsWhere(tables.tokens, (row) => unitIds.has(String(row.unit_id)));
  const morphemeIds = idsWhere(tables.morphemes, (row) => tokenIds.has(String(row.token_id)));
  const noteIds = idsWhere(
    tables.notes,
    (row) => row.manuscript_id != null && wanted.has(String(row.manuscript_id)),
  );
  const textIds = idsWhere(tables.unit_texts, (row) => unitIds.has(String(row.unit_id)));
  const languageRangeIds = idsWhere(tables.unit_text_language_ranges, (row) =>
    textIds.has(String(row.text_id)),
  );
  const batchIds = idsWhere(tables.reception_batches, (row) => unitIds.has(String(row.unit_id)));
  const links = (tables.project_asset_links ?? []).filter(
    (row) =>
      (row.manuscript_id != null && wanted.has(String(row.manuscript_id))) || row.lexeme_id != null,
  );
  const assetLinkIds = new Set(links.map((row) => String(row.id)));
  const assetIds = new Set(links.map((row) => String(row.asset_id)));
  for (const row of manuscripts) if (row.asset_id != null) assetIds.add(String(row.asset_id));
  for (const row of tables.manuscript_source_alignments ?? []) {
    if (wanted.has(String(row.manuscript_id)) && row.original_asset_id != null)
      assetIds.add(String(row.original_asset_id));
  }
  const assets = (tables.project_assets ?? []).filter((row) => assetIds.has(String(row.id)));
  for (const asset of assets) if (asset.media_id != null) mediaIds.add(String(asset.media_id));
  const fileIds = new Set(
    assets.filter((row) => row.file_id != null).map((row) => String(row.file_id)),
  );
  for (const row of tables.unit_text_audios ?? [])
    if (textIds.has(String(row.unit_text_id))) fileIds.add(String(row.file_id));
  const sourcePaths = sourceReferences([
    ...(tables.unit_texts ?? []).filter((row) => unitIds.has(String(row.unit_id))),
    ...(tables.lexemes ?? []),
  ]);
  const sourceFileIds = new Set(
    assets.filter((row) => row.source_file_id != null).map((row) => String(row.source_file_id)),
  );
  for (const row of tables.project_source_files ?? [])
    if (sourcePaths.has(String(row.relpath))) sourceFileIds.add(String(row.id));
  const scope: Scope = {
    wanted,
    assetIds,
    fileIds,
    sourceFileIds,
    assetLinkIds,
    mediaIds,
    layerIds,
    unitIds,
    tokenIds,
    morphemeIds,
    noteIds,
    batchIds,
    textIds,
    languageRangeIds,
  };
  const filtered: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(tables)) {
    filtered[name] = rows.filter((row) => keepRow(name, row, scope));
  }
  return filtered;
}

function keepRow(name: string, row: Row, scope: Scope): boolean {
  if (name === 'identifier_counters') return true;
  if (name === 'identifier_origins')
    return (
      (row.asset_id === null
        ? scope.wanted.has(String(row.manuscript_id))
        : scope.assetIds.has(String(row.asset_id))) &&
      (row.source_domain === 'asset' ? scope.assetIds : scope.wanted).has(
        String(row.source_object_id),
      )
    );
  if (name === 'project_asset_links') return scope.assetLinkIds.has(String(row.id));
  if (name === 'fieldwork_metadata') return scope.assetIds.has(String(row.asset_id));
  if (name === 'fieldwork_asset_languages') return scope.assetIds.has(String(row.asset_id));
  if (name === 'project_assets') return scope.assetIds.has(String(row.id));
  if (name === 'attachment_files') return scope.fileIds.has(String(row.id));
  if (name === 'project_source_files') return scope.sourceFileIds.has(String(row.id));
  if (name === 'edit_receipts') {
    if (row.manuscript_id == null || !scope.wanted.has(String(row.manuscript_id))) return false;
    if (row.kind === 'createText' || row.kind === 'createConfigured') return true;
    const result: unknown = JSON.parse(String(row.result_json));
    return (
      isRecord(result) &&
      isRecord(result.asset) &&
      scope.assetIds.has(String(result.asset.id)) &&
      Array.isArray(result.links) &&
      result.links.every(
        (link: unknown) => isRecord(link) && scope.assetLinkIds.has(String(link.id)),
      )
    );
  }
  if (name === 'manuscripts') return scope.wanted.has(String(row.id));
  if (name === 'media') return scope.mediaIds.has(String(row.id));
  if (name === 'token_lexeme_links') {
    const ids = row.target_type === 'morpheme' ? scope.morphemeIds : scope.tokenIds;
    return ids.has(String(row.target_id));
  }
  if (name === 'custom_field_values') return keepCustomValue(row, scope);
  if (name === 'local_id_map') return scope.batchIds.has(String(row.batch_id));
  // ponytail: a span map with both ids already gone has no manuscript column, so a single-manuscript export omits it.
  if (name === 'unit_span_maps') {
    return scope.unitIds.has(String(row.old_id)) || scope.unitIds.has(String(row.new_id));
  }
  if (name === 'unit_text_language_ranges') return scope.textIds.has(String(row.text_id));
  if (name === 'unit_text_language_evidence')
    return scope.languageRangeIds.has(String(row.range_id));
  if (name === 'unit_text_audios') return scope.textIds.has(String(row.unit_text_id));
  if ('manuscript_id' in row && row.manuscript_id != null) {
    return scope.wanted.has(String(row.manuscript_id));
  }
  if ('layer_id' in row && row.layer_id != null) return scope.layerIds.has(String(row.layer_id));
  if ('unit_id' in row && row.unit_id != null) return scope.unitIds.has(String(row.unit_id));
  if ('token_id' in row && row.token_id != null) return scope.tokenIds.has(String(row.token_id));
  if ('morpheme_id' in row && row.morpheme_id != null) {
    return scope.morphemeIds.has(String(row.morpheme_id));
  }
  if ('media_id' in row && row.media_id != null) return scope.mediaIds.has(String(row.media_id));
  return true;
}

function keepCustomValue(row: Row, scope: Scope): boolean {
  const id = String(row.target_id);
  const type = row.target_type;
  if (type === 'manuscript') return scope.wanted.has(id);
  if (type === 'layer') return scope.layerIds.has(id);
  if (type === 'unit') return scope.unitIds.has(id);
  if (type === 'note') return scope.noteIds.has(id);
  if (type === 'media') return scope.mediaIds.has(id);
  if (typeof type === 'string' && SHARED_FIELD_TARGETS.has(type)) return true;
  throw new Error('custom field target is unsupported');
}

function pack(
  tables: Record<string, Row[]>,
  manuscriptIds: readonly string[] | null,
  media: Map<string, Uint8Array> | null,
  attachments: Map<string, Uint8Array> | null,
  sources: Map<string, Uint8Array> | null,
  videoProxies?: Map<string, Uint8Array>,
): Uint8Array {
  const kind = media === null ? 'jyt' : 'jym';
  if (media && attachments && sources) {
    const files = { kind, media, attachments, sources };
    checkPeoplePayload(tables, files);
  }
  const manifest = {
    package: kind,
    formatVersion: DESKTOP_JYT_FORMAT_VERSION,
    payload: 'desktop-sqlite',
    userVersion: DESKTOP_PROJECT_USER_VERSION,
    media: media === null ? 'excluded' : 'included',
    manuscripts: manuscriptIds,
    created: new Date().toISOString(),
  };
  const payload = {
    payload: 'desktop-sqlite',
    userVersion: DESKTOP_PROJECT_USER_VERSION,
    tables,
    ...(tables.identifier_counters ? { selection: manuscriptIds !== null } : {}),
  };
  const entries: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    [MIME_PATH]: [strToU8(kind === 'jyt' ? JYT_MIMETYPE : JYM_MIMETYPE), { level: 0 }],
    [MANIFEST_PATH]: strToU8(JSON.stringify(manifest)),
    [DATA_PATH]: strToU8(JSON.stringify(payload)),
  };
  if (media !== null) {
    for (const [id, bytes] of media) entries[`${MEDIA_PREFIX}${id}`] = [bytes, { level: 0 }];
    for (const [digest, bytes] of attachments ?? []) {
      entries[`${ATTACHMENT_PREFIX}${digest}`] = [bytes, { level: 0 }];
    }
    for (const [relpath, bytes] of sources ?? []) entries[relpath] = [bytes, { level: 0 }];
  }
  for (const [name, bytes] of videoProxies ?? []) entries[name] = [bytes, { level: 0 }];
  const zipped = zipSync(entries);
  if (zipped.byteLength > MAX_PACKAGE_BYTES) throw new Error('desktop package is too large');
  return zipped;
}

function checkedSelection(ids: unknown, tables: Record<string, Row[]>, selected: unknown) {
  const scoped = ids !== null;
  if (tables.identifier_counters && selected !== scoped)
    throw Error('desktop package selection is invalid');
  if (!scoped) return false;
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length !== tables.manuscripts?.length ||
    ids.some((id) => typeof id !== 'string' || id.trim() === '')
  )
    throw Error('desktop package selection is invalid');
  const remaining = new Set<unknown>(ids);
  if (
    remaining.size !== ids.length ||
    tables.manuscripts.some((row) => row.deleted_at !== null || !remaining.delete(row.id))
  )
    throw Error('desktop package selection is invalid');
  return true;
}

function readPackage(bytes: Uint8Array): {
  selected: boolean;
  kind: 'jyt' | 'jym';
  tables: Record<string, Row[]>;
  media: Map<string, Uint8Array>;
  attachments: Map<string, Uint8Array>;
  sources: Map<string, Uint8Array>;
  videoProxies: Map<string, Uint8Array>;
} {
  if (bytes.byteLength > MAX_PACKAGE_BYTES) throw new Error('desktop package is unreadable');
  assertZipBounded(bytes);
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('desktop package is unreadable');
  }
  let expanded = 0;
  for (const file of Object.values(files)) expanded += file.byteLength;
  if (expanded > MAX_PACKAGE_BYTES) throw new Error('desktop package is unreadable');
  const mimetype = files[MIME_PATH] ? strFromU8(files[MIME_PATH]).trim() : '';
  const kind = mimetype === JYT_MIMETYPE ? 'jyt' : mimetype === JYM_MIMETYPE ? 'jym' : null;
  if (kind === null || !files[MANIFEST_PATH] || !files[DATA_PATH]) {
    throw new Error('desktop package is unreadable');
  }
  const media = new Map<string, Uint8Array>();
  const attachments = new Map<string, Uint8Array>();
  const sources = new Map<string, Uint8Array>();
  const archivedProxies = new Map<string, Uint8Array>();
  for (const name of Object.keys(files)) {
    if (name === MIME_PATH || name === MANIFEST_PATH || name === DATA_PATH) continue;
    if (name.startsWith(MEDIA_PREFIX)) {
      const id = name.slice(MEDIA_PREFIX.length);
      if (kind !== 'jym' || !MEDIA_ID.test(id) || name !== `${MEDIA_PREFIX}${id}`) {
        throw new Error('desktop package is unreadable');
      }
      media.set(id, files[name]!);
      continue;
    }
    if (name.startsWith(ATTACHMENT_PREFIX)) {
      const digest = name.slice(ATTACHMENT_PREFIX.length);
      if (kind !== 'jym' || !SHA256_HEX.test(digest) || name !== `${ATTACHMENT_PREFIX}${digest}`) {
        throw new Error('desktop package is unreadable');
      }
      attachments.set(digest, files[name]!);
      continue;
    }
    if (kind === 'jym' && isArchivedVideoProxy(name)) {
      archivedProxies.set(name, files[name]!);
      continue;
    }
    if (name.startsWith(SOURCE_PREFIX)) {
      if (kind !== 'jym' || !SOURCE_PATH.test(name))
        throw new Error('desktop package is unreadable');
      sources.set(name, files[name]!);
      continue;
    }
    throw new Error('desktop package is unreadable');
  }
  const manifest = parseJson(files[MANIFEST_PATH]);
  const data = parseJson(files[DATA_PATH]);
  if (
    !isRecord(manifest) ||
    manifest.package !== kind ||
    manifest.payload !== 'desktop-sqlite' ||
    manifest.media !== (kind === 'jyt' ? 'excluded' : 'included')
  ) {
    throw new Error('desktop package is unreadable');
  }
  if (
    manifest.formatVersion !== DESKTOP_JYT_FORMAT_VERSION ||
    manifest.userVersion !== DESKTOP_PROJECT_USER_VERSION ||
    !isRecord(data) ||
    data.payload !== 'desktop-sqlite' ||
    data.userVersion !== DESKTOP_PROJECT_USER_VERSION ||
    !isRecord(data.tables)
  ) {
    throw new Error('desktop package version is unsupported');
  }
  const tables: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(data.tables)) {
    if (!IDENT.test(name) || !Array.isArray(rows) || rows.some((row) => !isRecord(row))) {
      throw new Error('desktop package is unreadable');
    }
    tables[name] = rows;
  }
  const selected = checkedSelection(manifest.manuscripts, tables, data.selection);
  const { files: videoProxies, recovered } = restoreBackupVideoProxies(
    tables,
    media,
    archivedProxies,
  );
  if (kind === 'jym') {
    checkMediaBytes(tables.media ?? [], media, recovered);
    checkAttachmentBytes(tables.attachment_files ?? [], attachments);
    const required = sourceReferences([
      ...(tables.project_source_files ?? []),
      ...(tables.unit_texts ?? []),
      ...(tables.lexemes ?? []),
    ]);
    for (const [relpath, digest] of required) {
      const original = sources.get(relpath);
      if (!original) throw new Error('source file is missing');
      if (sha256(original) !== digest) throw new Error('source hash does not match');
    }
    if (required.size !== sources.size) throw new Error('desktop package is unreadable');
  }
  return { kind, tables, media, attachments, sources, videoProxies, selected };
}

function checkAttachmentBytes(rows: Row[], files: Map<string, Uint8Array>): void {
  const seen = new Set<string>();
  for (const row of rows) {
    const digest = typeof row.sha256 === 'string' ? row.sha256 : '';
    const relpath = typeof row.relpath === 'string' ? row.relpath : '';
    if (!SHA256_HEX.test(digest) || relpath !== `${ATTACHMENT_PREFIX}${digest}`) {
      throw new Error('desktop package is unreadable');
    }
    const bytes = files.get(digest);
    if (bytes === undefined) throw new Error('attachment file is missing');
    if (sha256(bytes) !== digest) throw new Error('attachment hash does not match');
    seen.add(digest);
  }
  if (seen.size !== rows.length || seen.size !== files.size) {
    throw new Error('desktop package is unreadable');
  }
}

function checkMediaBytes(
  rows: Row[],
  media: Map<string, Uint8Array>,
  recovered: ReadonlySet<string>,
): void {
  const seen = new Set<string>();
  for (const row of rows) {
    const id = typeof row.id === 'string' ? row.id : '';
    const digest = typeof row.sha256 === 'string' ? row.sha256 : '';
    const bytes = media.get(id);
    if (!MEDIA_ID.test(id) || typeof row.relpath !== 'string') {
      throw new Error('desktop package is unreadable');
    }
    if (bytes === undefined && recovered.has(id)) continue;
    if (bytes === undefined) throw new Error('media file is missing');
    if (sha256(bytes) !== digest) throw new Error('media hash does not match');
    seen.add(id);
  }
  if (seen.size !== media.size) throw new Error('desktop package is unreadable');
}

function selectAll(db: SqliteDatabase, table: string): Row[] {
  const cols = projectColumnNames(db, table);
  const rows = db.prepare(`SELECT * FROM ${table}`).all() as Row[];
  return rows.map((row) => {
    const ordered: Row = {};
    for (const col of cols) ordered[col] = row[col] ?? null;
    return ordered;
  });
}

function readMediaFiles(
  folder: string,
  rows: Row[],
  unavailable?: Map<string, VideoOriginalProblem>,
): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  for (const row of rows) {
    const id = typeof row.id === 'string' ? row.id : '';
    if (!MEDIA_ID.test(id) || typeof row.relpath !== 'string' || typeof row.sha256 !== 'string') {
      throw new Error('desktop package is unreadable');
    }
    const target = containedMediaPath(folder, row.relpath);
    const root = realpathSync(path.resolve(folder));
    let bytes: Uint8Array;
    try {
      const real = realpathSync(target);
      if (real !== root && !real.startsWith(`${root}${path.sep}`)) {
        throw new Error('media path escapes the project folder');
      }
      if (!statSync(real).isFile()) throw new Error('media file is missing');
      bytes = readFileSync(real);
    } catch (error) {
      if (error instanceof Error && error.message === 'media path escapes the project folder')
        throw error;
      if (!unavailable) throw new Error('media file is missing');
      unavailable.set(id, 'missing');
      continue;
    }
    if (sha256(bytes) !== row.sha256) {
      if (!unavailable) throw new Error('media hash does not match');
      unavailable.set(id, 'damaged');
      continue;
    }
    out.set(id, bytes);
  }
  return out;
}

function readAttachmentFiles(folder: string, rows: Row[]): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  for (const row of rows) {
    const digest = typeof row.sha256 === 'string' ? row.sha256 : '';
    const relpath = typeof row.relpath === 'string' ? row.relpath : '';
    if (!SHA256_HEX.test(digest) || relpath !== `${ATTACHMENT_PREFIX}${digest}`) {
      throw new Error('desktop package is unreadable');
    }
    let target: string;
    try {
      target = managedAssetPath(folder, relpath);
    } catch {
      throw new Error('attachment file is missing');
    }
    const root = realpathSync(path.resolve(folder));
    let bytes: Uint8Array;
    try {
      const real = realpathSync(target);
      if (real !== root && !real.startsWith(`${root}${path.sep}`)) {
        throw new Error('attachment path escapes the project folder');
      }
      if (!statSync(real).isFile()) throw new Error('attachment file is missing');
      bytes = readFileSync(real);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'attachment path escapes the project folder'
      ) {
        throw error;
      }
      throw new Error('attachment file is missing');
    }
    if (sha256(bytes) !== digest) throw new Error('attachment hash does not match');
    out.set(digest, bytes);
  }
  return out;
}

function attachmentWrites(
  folder: string,
  rows: Row[],
  files: Map<string, Uint8Array>,
): Array<{ path: string; bytes: Uint8Array }> {
  return rows.map((row) => {
    const digest = typeof row.sha256 === 'string' ? row.sha256 : '';
    const bytes = files.get(digest);
    if (bytes === undefined || row.relpath !== `${ATTACHMENT_PREFIX}${digest}`) {
      throw new Error('attachment file is missing');
    }
    return { path: containedMediaPath(folder, String(row.relpath)), bytes };
  });
}

function sourceReferences(rows: Row[]): Map<string, string> {
  const references = new Map<string, string>();
  for (const row of rows) {
    const parsed: unknown =
      typeof row.provenance_json === 'string' ? JSON.parse(row.provenance_json) : row;
    if (
      !isRecord(parsed) ||
      typeof parsed.relpath !== 'string' ||
      !parsed.relpath.startsWith(SOURCE_PREFIX)
    )
      continue;
    if (
      !SOURCE_PATH.test(parsed.relpath) ||
      typeof parsed.sha256 !== 'string' ||
      !SHA256_HEX.test(parsed.sha256) ||
      !parsed.relpath.startsWith(`sources/${parsed.sha256}.`)
    )
      throw new Error('source file registration is invalid');
    const prior = references.get(parsed.relpath);
    if (prior !== undefined && prior !== parsed.sha256)
      throw new Error('source file registration is invalid');
    references.set(parsed.relpath, parsed.sha256);
  }
  return references;
}
function readSourceFiles(folder: string, rows: Row[]): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  for (const [relpath, digest] of sourceReferences(rows)) {
    let bytes: Uint8Array;
    try {
      bytes = readFileSync(managedAssetPath(folder, relpath));
    } catch {
      throw new Error('source file is missing');
    }
    if (sha256(bytes) !== digest) throw new Error('source hash does not match');
    out.set(relpath, bytes);
  }
  return out;
}

function sourceWrites(
  folder: string,
  files: Map<string, Uint8Array>,
): Array<{ path: string; bytes: Uint8Array }> {
  return [...files].map(([relpath, bytes]) => ({
    path: containedMediaPath(folder, relpath),
    bytes,
  }));
}

function mediaWrites(
  folder: string,
  rows: Row[],
  media: Map<string, Uint8Array>,
): Array<{ path: string; bytes: Uint8Array }> {
  return rows.flatMap((row) => {
    const target = containedMediaPath(folder, String(row.relpath));
    const bytes = media.get(String(row.id));
    return bytes === undefined ? [] : [{ path: target, bytes }];
  });
}

function containedMediaPath(folder: string, relpath: string): string {
  if (relpath.length === 0 || relpath.includes('\0') || path.isAbsolute(relpath)) {
    throw new Error('media path escapes the project folder');
  }
  const parts = relpath.split('\\').join('/').split('/');
  if (
    parts.some(
      (part) => part.length === 0 || part === '.' || part === '..' || part === '.jieyu.lock',
    ) ||
    parts[parts.length - 1] === 'project.sqlite'
  ) {
    throw new Error('media path escapes the project folder');
  }
  const root = path.resolve(folder);
  const target = path.resolve(root, ...parts);
  const rel = path.relative(root, target);
  if (rel.length === 0 || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error('media path escapes the project folder');
  }
  return target;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function idsWhere(rows: Row[] | undefined, keep: (row: Row) => boolean): Set<string> {
  return new Set((rows ?? []).filter(keep).map((row) => String(row.id)));
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(strFromU8(bytes)) as unknown;
  } catch {
    throw new Error('desktop package is unreadable');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
