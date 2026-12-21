import { Link } from 'react-router-dom';
import { QingEmpty } from '../components/QingEmpty';
import { t, useLocale } from '../i18n';

export function DesktopClosedProject() {
  const locale = useLocale();
  const link = <Link to="/desktop-project">{t(locale, 'app.desktopRead.openFolder')}</Link>;
  return (
    <QingEmpty scene="closed" copy>
      {link}
    </QingEmpty>
  );
}

export function DesktopNoUnits({
  hasManuscripts,
  pendingOrFailed,
}: {
  hasManuscripts: boolean;
  pendingOrFailed: boolean;
}) {
  if (pendingOrFailed) return null;
  return <QingEmpty scene={hasManuscripts ? 'segments' : 'transcript'} copy />;
}
