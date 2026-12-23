import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, useLocale } from '../i18n';
import { assetIcons, assetSize } from './desktopAssetDisplay';

export function NamingFileLine({
  filename,
  mimeType,
  byteSize,
}: {
  filename: string;
  mimeType: string;
  byteSize?: number;
}) {
  const locale = useLocale();
  const group = mimeType.split('/')[0];
  const icon =
    group === 'image' || group === 'audio' || group === 'video'
      ? assetIcons[group]
      : assetIcons.document;
  return (
    <div className="import-naming">
      <div className="naming-file-line">
        <JieyuIcon name={icon} />
        <span dir="auto">{filename}</span>
        {byteSize !== undefined && <small>{assetSize(byteSize, locale)}</small>}
      </div>
      {byteSize !== undefined && (
        <span className="dialog-field-hint">{t(locale, 'app.assets.originalKept')}</span>
      )}
    </div>
  );
}
