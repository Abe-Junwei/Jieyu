import { QingEmpty } from '../components/QingEmpty';
import { PanelButton } from '../components/ui/PanelButton';
import { t, type Locale } from '../i18n';
import { DesktopEmptyState } from './DesktopCollectionState';

export function DesktopEmptyLayers({
  mode,
  locale,
  showIllustration,
  onCreate,
}: {
  mode: 'audio' | 'text';
  locale: Locale;
  showIllustration: boolean;
  onCreate: () => void;
}) {
  if (mode === 'text') {
    const create = (
      <PanelButton variant="primary" onClick={onCreate}>
        {t(locale, 'app.desktopTranscription.createTranscriptionLayer')}
      </PanelButton>
    );
    return (
      <div className="desktop-tx-no-audio">
        {showIllustration ? (
          <QingEmpty scene="layers" variant="text" copy>
            {create}
          </QingEmpty>
        ) : (
          create
        )}
      </div>
    );
  }
  return (
    <div className="desktop-tx-no-layers" data-testid="desktop-no-layers">
      <div className="desktop-tx-no-layers__body">
        <DesktopEmptyState
          icon={showIllustration ? <QingEmpty scene="layers" /> : null}
          title={t(
            locale,
            showIllustration
              ? 'app.qingEmpty.layers.title'
              : 'app.desktopTranscription.contextEmptyLayers',
          )}
          description={t(
            locale,
            showIllustration
              ? 'app.qingEmpty.layers.hint'
              : 'app.desktopTranscription.noLayerMessage',
          )}
        >
          <PanelButton variant="primary" onClick={onCreate}>
            {t(locale, 'transcription.laneHeader.layer.createTranscription')}
          </PanelButton>
        </DesktopEmptyState>
      </div>
    </div>
  );
}
