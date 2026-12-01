import { useDesktopHelpUpdatesController } from './useDesktopHelpUpdatesController';
import { featureFlags } from '../ai/config/featureFlags';
import { t, useLocale } from '../i18n';
import { useDesktopHelpController } from './useDesktopHelpController';

/** Start with a recording or an untimed text manuscript. */
export function DesktopNoAudioState(props: {
  onImport: () => void;
  onNewText?: () => void;
  busy?: boolean;
}) {
  const locale = useLocale();
  const help = useDesktopHelpController(locale);
  const updates = useDesktopHelpUpdatesController(featureFlags.desktopHelpEnabled);
  return (
    <div className="desktop-tx-no-audio" data-testid="desktop-no-audio">
      <h2>
        {t(
          locale,
          props.onNewText
            ? 'app.desktopTranscription.startTitle'
            : 'app.desktopTranscription.noAudioTitle',
        )}
      </h2>
      <p>
        {t(
          locale,
          props.onNewText
            ? 'app.desktopTranscription.startMessage'
            : 'app.desktopTranscription.noAudioMessage',
        )}
      </p>
      <button type="button" className="btn btn-primary" onClick={props.onImport}>
        {t(locale, 'app.desktopTranscription.importAudio')}
      </button>
      {props.onNewText ? (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={props.busy}
          onClick={props.onNewText}
        >
          {t(locale, 'app.desktopTranscription.newTextManuscript')}
        </button>
      ) : null}
      {featureFlags.desktopHelpEnabled ? (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={help.opening}
          onClick={() => void help.open('import-recording')}
        >
          {t(locale, 'app.help.quickStart')}
          {updates.quickStartIsNew ? (
            <span className="desktop-help-new-label">{t(locale, 'app.help.new')}</span>
          ) : null}
        </button>
      ) : null}
      {help.error ? <p role="alert">{help.error}</p> : null}
    </div>
  );
}
