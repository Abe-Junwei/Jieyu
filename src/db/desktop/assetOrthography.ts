import { dirname } from 'node:path';
import type Database from 'better-sqlite3';
import { assetContentFile, previewFormat, type AssetContentFile } from './projectAssetContent';
import { assetMime } from './projectAssetCandidates';
import { hashAssetFileSync, managedAssetPath } from './projectAssetFiles';

export interface PackageFiles {
  media: ReadonlyMap<string, Uint8Array>;
  attachments: ReadonlyMap<string, Uint8Array>;
  sources: ReadonlyMap<string, Uint8Array>;
}

export function assertSchemeAllowed(
  file: AssetContentFile,
  source: string | Uint8Array | undefined,
  mode: 'write' | 'inspect' | 'verified' = 'write',
) {
  const kind = source === undefined ? null : previewFormat(source, file.mimeType).previewKind;
  // Media descriptors use "audio" for both audio and video. A missing original
  // (JYT or a proxy-only backup) cannot establish a container's track types.
  const audioHint =
    file.mimeType.toLowerCase().startsWith('audio/') ||
    (file.file.kind === 'media'
      ? assetMime(file.filename ?? '').startsWith('audio/')
      : file.kind === 'audio');
  if (
    kind === 'audio' ||
    (kind !== 'video' && (audioHint || (mode === 'write' && file.file.kind === 'media')))
  ) {
    // A damaged replacement cannot classify the registered original. Only hash
    // on a possible rejection. Package bytes have already passed digest checks.
    if (
      mode === 'inspect' &&
      typeof source === 'string' &&
      hashAssetFileSync(source) !== file.sha256
    ) {
      assertSchemeAllowed(file, undefined, 'inspect');
      return;
    }
    throw Error('audio does not accept orthography');
  }
}

function original(db: InstanceType<typeof Database>, file: AssetContentFile, files?: PackageFiles) {
  if (files) {
    switch (file.file.kind) {
      case 'media':
        return files.media.get(file.file.id);
      case 'attachment':
        return files.attachments.get(file.sha256);
      case 'source':
        return files.sources.get(file.relpath);
    }
  }
  const { file: database } = db.prepare('PRAGMA database_list').get() as { file: string };
  return database !== '' ? managedAssetPath(dirname(database), file.relpath) : undefined;
}

export function assertAssetOrthographies(db: InstanceType<typeof Database>, files?: PackageFiles) {
  const ids = db
    .prepare(
      'SELECT DISTINCT asset_id FROM fieldwork_asset_languages WHERE orthography_id IS NOT NULL',
    )
    .all() as { asset_id: string }[];
  for (const { asset_id } of ids) assertAssetOrthography(db, asset_id, files);
}
export function assertAssetOrthography(
  db: InstanceType<typeof Database>,
  id: string,
  files?: PackageFiles,
) {
  const file = assetContentFile(db, id);
  try {
    assertSchemeAllowed(file, original(db, file, files), 'inspect');
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    assertSchemeAllowed(file, undefined, 'inspect');
  }
}

// Several logical assets can share the original being reconnected.
export function assertReconnectOrthographies(
  db: InstanceType<typeof Database>,
  file: AssetContentFile,
  source: string,
) {
  const column = { attachment: 'file_id', source: 'source_file_id', media: 'media_id' }[
    file.file.kind
  ];
  const rows = db
    .prepare(
      `SELECT DISTINCT a.id FROM project_assets a JOIN fieldwork_asset_languages f ON f.asset_id=a.id WHERE a.${column}=? AND f.orthography_id IS NOT NULL`,
    )
    .all(file.file.id) as { id: string }[];
  for (const { id } of rows) assertSchemeAllowed(assetContentFile(db, id), source, 'verified');
}
