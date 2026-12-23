import { featureFlags } from '../ai/config/featureFlags';
import { isQualifiedMedia } from '../desktop/mediaQualification';
import { t, tf, type Locale } from '../i18n';
import type {
  AssetCatalogItem,
  AssetInformation,
  ProjectAssetRow,
} from '../app/desktopProjectReadPageAccess';
import { sortDashboardItems, type DashboardSort } from './dashboardSortOrder';
export const assetTypeGroups = ['audio', 'video', 'image', 'document', 'other'] as const;
export type AssetTypeGroup = (typeof assetTypeGroups)[number];
export function assetTypeGroup(item: AssetCatalogItem): AssetTypeGroup {
  const mime = item.content.mimeType;
  if (mime.startsWith('video/')) return 'video';
  if (item.content.kind === 'audio' || mime.startsWith('audio/')) return 'audio';
  if (item.content.kind === 'image' || mime.startsWith('image/')) return 'image';
  if (item.content.kind === 'document') return 'document';
  return 'other';
}
export const assetIcons = {
  audio: 'AudioLines',
  video: 'Video',
  image: 'Image',
  document: 'FileText',
  other: 'File',
};
export function assetSize(size: number | null, locale: Locale): string {
  if (size === null) return t(locale, 'app.assets.sizeUnknown');
  const unit = size >= 1048576 ? 'MB' : size >= 1024 ? 'KB' : 'B';
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(size / (unit === 'MB' ? 1048576 : unit === 'KB' ? 1024 : 1))} ${unit}`;
}
export function assetDuration(duration: number | null): string | null {
  return duration === null
    ? null
    : `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}`;
}

export function assetMetadata(
  content: Pick<AssetCatalogItem['content'], 'byteSize' | 'durationSec'>,
  locale: Locale,
): string {
  return [assetSize(content.byteSize, locale), assetDuration(content.durationSec)]
    .filter(Boolean)
    .join(' · ');
}
export function assetModified(asset: ProjectAssetRow, locale: Locale): string {
  return tf(locale, 'app.assets.modified', {
    date: new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(asset.updated_at),
    ),
  });
}
export function assetInformation(asset: ProjectAssetRow): AssetInformation {
  return {
    displayName: asset.display_name,
    description: asset.description,
    sourceText: asset.source_text,
    licenseText: asset.license_text,
    accessText: asset.access_text,
    ...(asset.sharing_allowed === undefined ? {} : { sharingAllowed: asset.sharing_allowed }),
  };
}

export function dashboardAssets(
  items: readonly AssetCatalogItem[],
  kind: AssetTypeGroup | '',
  sort: DashboardSort,
  locale: Locale,
): AssetCatalogItem[] {
  return sortDashboardItems(
    kind ? items.filter((item) => assetTypeGroup(item) === kind) : items,
    sort,
    locale,
    ({ asset }, field) => {
      if (field === 'name') return asset.display_name;
      return field === 'created' ? asset.created_at : asset.updated_at;
    },
    ({ asset }) => asset.id,
  );
}

export function assetListSummary(
  content: Pick<AssetCatalogItem['content'], 'mimeType' | 'durationSec' | 'byteSize'>,
  locale: Locale,
): string {
  const format =
    content.mimeType === 'application/octet-stream'
      ? null
      : content.mimeType.split('/')[1]?.toUpperCase();
  return [
    format,
    assetDuration(content.durationSec),
    content.byteSize === null ? null : assetSize(content.byteSize, locale),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function transcriptionAssetAvailable(item: AssetCatalogItem): boolean {
  // The vendor SDK can qualify a silent RAW file without native Chromium playback.
  const needsProxy = ['video/x-blackmagic-raw', 'video/x-red-r3d'].includes(item.content.mimeType);
  return (
    item.asset.deleted_at === null &&
    item.asset.media_id !== null &&
    isQualifiedMedia(item.asset.media_qualification_status) &&
    (item.asset.media_qualification_status !== 'ready-video-only' ||
      (featureFlags.desktopSilentVideoEnabled &&
        (!needsProxy || featureFlags.desktopVideoAnnotationEnabled))) &&
    item.content.status === 'present'
  );
}
