import { publicFileName, publicLabel, publicSearchMatch } from './formalText';
import type Database from 'better-sqlite3';
import { InvalidReadScope } from './formalRead';
import { getManuscript } from './manuscripts';
import {
  readAssetUses,
  searchAssetTargets,
  type AssetTargetView,
} from './projectAssetAssociations';
import {
  readAssetCatalog,
  readManuscriptAttachments,
  readProjectAssetDetails,
  type AssetCatalogItem,
} from './projectAssetContent';
import { listAssetReminders } from './projectAssetLifecycle';
import { readAssetSensitivity } from './projectAssetSensitivity';
import type { ProjectAssetRow } from './projectAssets';

type Db = InstanceType<typeof Database>;

function identity(asset: ProjectAssetRow) {
  return {
    id: asset.id,
    displayName: asset.display_name,
    revision: asset.metadata_revision,
    lifecycleGeneration: asset.lifecycle_generation,
    createdAt: asset.created_at,
    updatedAt: asset.updated_at,
  };
}
// Match desktopAssetDisplay.assetTypeGroup, including video held in the media store.
function summary({ asset, content }: AssetCatalogItem) {
  const { mimeType, status, byteSize, durationSec } = content;
  const kind = mimeType.startsWith('video/')
    ? 'video'
    : content.kind === 'audio' || mimeType.startsWith('audio/')
      ? 'audio'
      : content.kind === 'image' || mimeType.startsWith('image/')
        ? 'image'
        : content.kind;
  return { ...identity(asset), kind, status, byteSize, durationSec };
}
function location(row: AssetTargetView) {
  return {
    kind: row.target.kind,
    id: row.target.id,
    manuscriptId: row.manuscriptId,
    layerId: row.layerId,
    startMs: row.startMs,
    endMs: row.endMs,
  };
}
function targets(db: Db, kind: string | undefined, query: string) {
  if (kind !== 'project' && kind !== 'manuscript' && kind !== 'unit') throw new InvalidReadScope();
  const result = [];
  let offset = 0;
  for (;;) {
    const page = searchAssetTargets(db, { kind, query, offset });
    for (const row of page.entries) {
      const label = row.label.und ?? '';
      if (row.available && publicLabel.test(label) && publicSearchMatch(row, query))
        result.push({ ...location(row), label });
    }
    if (page.next === null) return result;
    offset = page.next;
  }
}

// The caller owns the read-only transaction and project grant. Do not run media
// requalification, verify file bytes, mark reminders shown or emit file handles.
export function formalAssets(
  db: Db,
  command: string,
  args: Record<string, string>,
  folder: string,
) {
  const { query = '', kind, assetId, manuscriptId } = args;
  const allowed =
    command === 'assets.catalog' || command === 'assets.targets'
      ? ['kind', 'query']
      : command === 'assets.manuscriptAttachments'
        ? ['manuscriptId']
        : command === 'assets.get' || command === 'assets.uses'
          ? ['assetId']
          : [];
  if (
    Object.entries(args).some(
      ([key, value]) =>
        !allowed.includes(key) ||
        typeof value !== 'string' ||
        value.trim() === '' ||
        value.length > 500 ||
        value.includes('\0'),
    )
  )
    throw new InvalidReadScope();
  if (command === 'assets.targets') return targets(db, kind, query);
  const sensitive = readAssetSensitivity(db);
  const visible = (asset: ProjectAssetRow) =>
    !sensitive.has(asset.id) &&
    asset.deleted_at === null &&
    publicFileName.test(asset.display_name);
  if (command === 'assets.reminders')
    return listAssetReminders(db)
      .filter((asset) => !sensitive.has(asset.id))
      .map((asset) => ({
        id: asset.id,
        retainUntil: asset.retain_until,
        reminderShownAt: asset.reminder_shown_at,
        revision: asset.metadata_revision,
        generation: asset.lifecycle_generation,
      }));
  if (command === 'assets.catalog') {
    if (kind !== undefined && !['audio', 'video', 'document', 'image', 'other'].includes(kind))
      throw new InvalidReadScope();
    return readAssetCatalog(db, folder, { query, deleted: false })
      .filter(({ asset }) => visible(asset))
      .map(summary)
      .filter((row) => kind === undefined || row.kind === kind);
  }
  if (command === 'assets.manuscriptAttachments') {
    if (manuscriptId === undefined || getManuscript(db, manuscriptId)?.deletedAt !== null)
      throw new InvalidReadScope();
    return readManuscriptAttachments(db, folder, manuscriptId)
      .entries.filter(({ item }) => visible(item.asset))
      .map(({ link, item }) => ({
        linkId: link.id,
        manuscriptId,
        asset: summary(item),
        hasAdditionalRestriction: link.additional_restriction !== null,
      }));
  }
  if (
    assetId === undefined ||
    !['assets.get', 'assets.uses'].includes(command) ||
    sensitive.has(assetId)
  )
    throw new InvalidReadScope();
  let details;
  try {
    details = readProjectAssetDetails(db, assetId);
  } catch {
    throw new InvalidReadScope();
  }
  const { asset, languages, relations } = details;
  if (!visible(asset)) throw new InvalidReadScope();
  if (command === 'assets.get')
    return [
      {
        ...identity(asset),
        description: asset.description,
        license: asset.license_text,
        access: asset.access_text,
        sharingAllowed: asset.sharing_allowed === 1,
        languages: languages ?? [],
        relations: relations ?? { people: [], genres: [], keywords: [] },
      },
    ];
  return readAssetUses(db, assetId)
    .entries.filter(
      (row) =>
        row.origin !== 'lexemeSource' &&
        (!row.location || (row.location.available && row.location.target.kind !== 'lexeme')),
    )
    .map((row) => ({
      id: row.id,
      origin: row.origin,
      location: row.location ? location(row.location) : null,
      hasAdditionalRestriction: row.link?.additional_restriction != null,
    }));
}
