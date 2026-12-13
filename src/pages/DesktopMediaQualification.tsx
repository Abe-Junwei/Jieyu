import { isQualifiedMedia, qualificationDictKey } from '../desktop/mediaQualification';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-media-qualification.css';

export function DesktopMediaQualification({
  status,
  live = false,
}: {
  status: string;
  live?: boolean;
}) {
  const locale = useLocale();
  return (
    <p
      role={live ? 'status' : undefined}
      className="desktop-asset-qualification"
      data-status={status}
      data-qualified={isQualifiedMedia(status)}
    >
      {t(locale, qualificationDictKey(status))}
    </p>
  );
}
