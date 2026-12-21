import { Link } from 'react-router-dom';
import { QingEmpty, useQingEmpty } from '../components/QingEmpty';
import { t, useLocale } from '../i18n';

export function DesktopClosedProject() {
  const locale = useLocale();
  const link = <Link to="/desktop-project">{t(locale, 'app.desktopRead.openFolder')}</Link>;
  return useQingEmpty() ? (
    <QingEmpty scene="closed" copy>
      {link}
    </QingEmpty>
  ) : (
    link
  );
}

export function DesktopNoUnits({
  hasManuscripts,
  pendingOrFailed,
  message,
}: {
  hasManuscripts: boolean;
  pendingOrFailed: boolean;
  message: string;
}) {
  if (!useQingEmpty()) return <p>{message}</p>;
  if (pendingOrFailed) return null;
  return <QingEmpty scene={hasManuscripts ? 'segments' : 'transcript'} copy />;
}
