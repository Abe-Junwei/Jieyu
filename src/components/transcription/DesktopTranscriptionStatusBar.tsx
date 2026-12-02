import { t, tf, type Locale } from '../../i18n';
import '../../styles/panels/desktop-transcription-status.css';

export type TextSaveStatus =
  'saved' | 'pending' | 'saving' | 'failed' | 'unknown' | 'refresh-failed' | 'conflict';
export function DesktopTranscriptionStatusBar(props: {
  locale: Locale;
  status: TextSaveStatus;
  index: number;
  total: number;
  selectedCount: number;
  hint?: string | null;
  onRetry: () => void;
}) {
  const { locale, status } = props;
  return (
    <div className="pnl-transcription-status" data-testid="desktop-transcription-status">
      <div
        className={`pnl-transcription-status__save${status === 'failed' || status === 'unknown' || status === 'conflict' ? ' is-error' : ''}`}
      >
        <span role="status">{t(locale, `app.transcriptionStatus.${status}`)}</span>
        {status === 'failed' || status === 'unknown' ? (
          <button type="button" className="btn btn-ghost" onClick={props.onRetry}>
            {t(locale, 'transcription.timeline.audio.retrySave')}
          </button>
        ) : null}
      </div>
      <span className="pnl-transcription-status__hint" role="status">
        {props.hint ??
          (props.selectedCount > 1
            ? tf(locale, 'app.transcriptionStatus.selection', { count: props.selectedCount })
            : '')}
      </span>
      <span className="pnl-transcription-status__position">
        {props.index > 0
          ? tf(locale, 'app.desktopTranscription.segmentPlace', {
              index: props.index,
              total: props.total,
            })
          : tf(locale, 'app.transcriptionStatus.total', { total: props.total })}
      </span>
    </div>
  );
}
