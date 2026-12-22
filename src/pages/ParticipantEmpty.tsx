import { PanelButton } from '../components/ui/PanelButton';
import { QingEmpty, QingEmptyLayout } from '../components/QingEmpty';
import { t, useLocale } from '../i18n';
import '../styles/pages/participant-empty.css';

export function ParticipantCreateButton({
  onCreate,
  disabled = false,
}: {
  onCreate: () => void;
  disabled?: boolean;
}) {
  const locale = useLocale();
  return (
    <PanelButton variant="subtle" icon="Plus" disabled={disabled} onClick={onCreate}>
      {t(locale, 'app.participant.create')}
    </PanelButton>
  );
}

export function ParticipantEmpty({
  narrow = false,
  onCreate,
  search,
}: {
  narrow?: boolean;
  search: boolean;
} & ({ readOnly: true; onCreate?: never } | { readOnly?: false; onCreate: () => void })) {
  const locale = useLocale();
  const action = onCreate && <ParticipantCreateButton onCreate={onCreate} />;
  const width = narrow ? 160 : 184;
  return (
    <div className={narrow ? 'participant-empty-single' : 'participant-empty-detail'}>
      {search ? (
        <QingEmpty scene="search" variant="people" width={width} copy>
          {action}
        </QingEmpty>
      ) : !onCreate ? (
        <QingEmptyLayout
          art={<QingEmpty scene="people" width={width} />}
          title={t(locale, 'app.projectInfo.empty')}
        />
      ) : narrow ? (
        <QingEmpty scene="people" width={width} variant="narrow" copy>
          {action}
        </QingEmpty>
      ) : (
        <QingEmpty scene="people" width={width} copy>
          {action}
        </QingEmpty>
      )}
    </div>
  );
}
