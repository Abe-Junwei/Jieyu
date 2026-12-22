import { QingEmpty } from '../components/QingEmpty';
import { DesktopEmptyState } from './DesktopCollectionState';
import { PanelFeedback } from '../components/ui/PanelFeedback';
import { PanelButton } from '../components/ui/PanelButton';
import { useDesktopHelpUpdatesController } from './useDesktopHelpUpdatesController';
import { featureFlags } from '../ai/config/featureFlags';
import { t, useLocale } from '../i18n';
import { useDesktopHelpController } from './useDesktopHelpController';

/** Start with a recording or an untimed text manuscript. */
export function DesktopNoAudioState(props: {
  onImport: () => void;
  onNewText?: () => void;
  busy?: boolean;
  hideIllustration?: boolean;
}) {
  const locale = useLocale();
  const help = useDesktopHelpController(locale);
  const updates = useDesktopHelpUpdatesController(featureFlags.desktopHelpEnabled);
  return (
    <div className="desktop-tx-no-audio" data-testid="desktop-no-audio">
      <DesktopEmptyState
        icon={
          props.hideIllustration ? null : (
            <QingEmpty scene={props.onNewText ? 'transcript' : 'recording'} />
          )
        }
        title={t(
          locale,
          props.onNewText
            ? 'app.desktopTranscription.startTitle'
            : 'app.desktopTranscription.noAudioTitle',
        )}
        description={t(
          locale,
          props.onNewText
            ? 'app.desktopTranscription.startMessage'
            : 'app.desktopTranscription.noAudioMessage',
        )}
      >
        <PanelButton type="button" variant="primary" onClick={props.onImport}>
          {t(locale, 'app.desktopTranscription.importAudio')}
        </PanelButton>
        {props.onNewText ? (
          <PanelButton type="button" disabled={props.busy} onClick={props.onNewText}>
            {t(locale, 'app.desktopTranscription.newTextManuscript')}
          </PanelButton>
        ) : null}
        {featureFlags.desktopHelpEnabled ? (
          <PanelButton
            type="button"
            disabled={help.opening}
            onClick={() => void help.open('import-recording')}
          >
            {t(locale, 'app.help.quickStart')}
            {updates.quickStartIsNew ? (
              <span className="desktop-help-new-label">{t(locale, 'app.help.new')}</span>
            ) : null}
          </PanelButton>
        ) : null}
      </DesktopEmptyState>
      {help.error ? (
        <PanelFeedback level="error" role="alert">
          {help.error}
        </PanelFeedback>
      ) : null}
    </div>
  );
}
