import { t, tf, type Locale } from '../i18n';
import type {
  AssetCatalogItem,
  AssetInformation,
  ProjectAssetRow,
} from '../app/desktopProjectReadPageAccess';
export const assetKinds = ['audio', 'image', 'document', 'other'] as const;
export const assetIcons = {
  audio: 'FileHeadphone',
  image: 'Image',
  document: 'FileText',
  other: 'File',
};
export function assetSize(size: number | null, locale: Locale): string {
  if (size === null) return t(locale, 'app.assets.sizeUnknown');
  const unit = size >= 1048576 ? 'MB' : size >= 1024 ? 'KB' : 'B';
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(size / (unit === 'MB' ? 1048576 : unit === 'KB' ? 1024 : 1))} ${unit}`;
}
export function assetMetadata(
  content: Pick<AssetCatalogItem['content'], 'byteSize' | 'durationSec'>,
  locale: Locale,
): string {
  const duration = content.durationSec;
  return [
    assetSize(content.byteSize, locale),
    duration === null
      ? null
      : `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}`,
  ]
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
  };
}
