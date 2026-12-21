import { QingEmpty, QingEmptyLayout } from '../components/QingEmpty';
import { t, useLocale } from '../i18n';
import '../styles/pages/participant-empty.css';

export function ParticipantEmpty({
  narrow = false,
  readOnly = false,
  search,
}: {
  narrow?: boolean;
  readOnly?: boolean;
  search: boolean;
}) {
  const locale = useLocale();
  const width = narrow ? 160 : 184;
  return (
    <div className={narrow ? 'participant-empty-single' : 'participant-empty-detail'}>
      {search ? (
        <QingEmpty scene="search" variant="people" width={width} copy />
      ) : readOnly ? (
        <QingEmptyLayout
          art={<QingEmpty scene="people" width={width} />}
          title={t(locale, 'app.projectInfo.empty')}
        />
      ) : narrow ? (
        <QingEmpty scene="people" width={width} variant="narrow" copy />
      ) : (
        <QingEmpty scene="people" width={width} copy />
      )}
    </div>
  );
}
