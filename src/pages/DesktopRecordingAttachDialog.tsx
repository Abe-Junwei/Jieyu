import { ModalPanel } from '../components/ui/ModalPanel';
import { t, type Locale } from '../i18n';
import type { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';

type Client = ReturnType<typeof createDesktopClient>;
export function DesktopRecordingAttachDialog(props: {
  locale: Locale;
  media: Awaited<ReturnType<Client['listMedia']>>;
  preview: Awaited<ReturnType<Client['previewAttachMedia']>> | null;
  busy: boolean;
  frozen: boolean;
  canImport: boolean;
  canConfirm: boolean;
  error: string;
  onCancel: () => void;
  onChoose: (id: string) => void;
  onImport: () => void;
  onConfirm: () => void;
}) {
  const { locale, preview } = props;
  return (
    <ModalPanel
      isOpen
      compact
      closeDisabled={props.busy || props.frozen}
      className="desktop-tx-recording-dialog"
      bodyClassName="desktop-tx-recording-form"
      title={t(locale, 'app.desktopTranscription.attachRecording')}
      closeLabel={t(locale, 'app.desktopTranscription.cancel')}
      onClose={props.onCancel}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={props.busy || props.frozen}
            onClick={props.onCancel}
          >
            {t(locale, 'app.desktopTranscription.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={props.busy || !props.canConfirm}
            onClick={props.onConfirm}
          >
            {t(locale, 'app.desktopTranscription.attachRecording')}
          </button>
        </>
      }
    >
      <label className="desktop-tx-recording-field">
        {t(locale, 'app.desktopTranscription.chooseRecording')}
        <select
          aria-label={t(locale, 'app.desktopTranscription.chooseRecording')}
          value={preview?.mediaId ?? ''}
          disabled={props.busy || props.frozen}
          onChange={(event) => props.onChoose(event.target.value)}
        >
          <option value="" disabled>
            {t(locale, 'app.desktopTranscription.recordingPlaceholder')}
          </option>
          {props.media.map((row) => (
            <option key={row.id} value={row.id}>
              {row.filename} · {formatPlaybackTime(row.duration)}
            </option>
          ))}
        </select>
      </label>
      <div className="desktop-tx-recording-import">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={props.busy || props.frozen || !props.canImport}
          onClick={props.onImport}
        >
          {t(locale, 'app.desktopTranscription.importAudio')}
        </button>
        <span>{t(locale, 'app.desktopTranscription.recordingImportHint')}</span>
      </div>
      <div className="desktop-tx-recording-note">
        <strong>{t(locale, 'app.desktopTranscription.recordingPreserve')}</strong>
        <p>{t(locale, 'app.desktopTranscription.recordingTimingHint')}</p>
      </div>
      {preview && preview.issues.length > 0 ? (
        <div role="alert">
          <p>{t(locale, 'app.desktopTranscription.attachOutOfBounds')}</p>
          <ul>
            {preview.issues.map((row) => (
              <li key={row.id}>
                {row.layerId} · {row.id}: {formatPlaybackTime(row.startMs / 1000)} —{' '}
                {formatPlaybackTime(row.endMs / 1000)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {props.error ? <p role="alert">{props.error}</p> : null}
    </ModalPanel>
  );
}
