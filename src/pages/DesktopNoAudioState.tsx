import { featureFlags } from '../ai/config/featureFlags';
import { t, useLocale } from '../i18n';
import { useDesktopHelpController } from './useDesktopHelpController';

/** Empty project: import a recording, or read the quick start first. */
export function DesktopNoAudioState(props: { onImport: () => void }) {
  const locale = useLocale();
  const help = useDesktopHelpController(locale);
  return (
    <div className="desktop-tx-no-audio" data-testid="desktop-no-audio">
      <h2>{t(locale, 'app.desktopTranscription.noAudioTitle')}</h2>
      <p>{t(locale, 'app.desktopTranscription.noAudioMessage')}</p>
      <button type="button" className="btn btn-primary" onClick={props.onImport}>
        {t(locale, 'app.desktopTranscription.importAudio')}
      </button>
      {featureFlags.desktopHelpEnabled ? (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={help.opening}
          onClick={() => void help.open('import-recording')}
        >
          {t(locale, 'app.help.quickStart')}
        </button>
      ) : null}
      {help.error ? <p role="alert">{help.error}</p> : null}
    </div>
  );
}
