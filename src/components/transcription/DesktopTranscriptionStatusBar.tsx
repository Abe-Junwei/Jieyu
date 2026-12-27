import { createContext, useContext, useState, type ReactNode } from 'react';
import { t, tf, type Locale } from '../../i18n';
import '../../styles/panels/desktop-transcription-status.css';

export const DesktopTranscriptionStatusHost = createContext<{
  target: HTMLDivElement | null;
  setTarget: (target: HTMLDivElement | null) => void;
  waveformTarget?: HTMLSpanElement | null;
  setWaveformTarget?: (target: HTMLSpanElement | null) => void;
} | null>(null);

export function DesktopTranscriptionStatusProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [waveformTarget, setWaveformTarget] = useState<HTMLSpanElement | null>(null);
  return (
    <DesktopTranscriptionStatusHost.Provider
      value={{ target, setTarget, waveformTarget, setWaveformTarget }}
    >
      {children}
    </DesktopTranscriptionStatusHost.Provider>
  );
}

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
  endAction?: ReactNode;
}) {
  const { locale, status } = props;
  const statusKey = status === 'refresh-failed' ? 'refreshFailed' : status;
  const host = useContext(DesktopTranscriptionStatusHost);
  return (
    <div className="pnl-transcription-status" data-testid="desktop-transcription-status">
      <div
        className={`pnl-transcription-status__save${status === 'failed' || status === 'unknown' || status === 'conflict' ? ' is-error' : ''}`}
      >
        <span role="status">
          <span key={statusKey}>{t(locale, `app.transcriptionStatus.${statusKey}`)}</span>
        </span>
        {status === 'failed' || status === 'unknown' ? (
          <button type="button" className="btn btn-ghost" onClick={props.onRetry}>
            {t(locale, 'transcription.timeline.audio.retrySave')}
          </button>
        ) : null}
      </div>
      <div className="pnl-transcription-status__controls" ref={host?.setTarget} />
      <span className="pnl-transcription-status__hint" role="status">
        {props.hint ??
          (props.selectedCount > 1
            ? tf(locale, 'app.transcriptionStatus.selection', { count: props.selectedCount })
            : '')}
      </span>
      <span className="pnl-transcription-status__waveform" ref={host?.setWaveformTarget} />
      <span className="pnl-transcription-status__position">
        {props.index > 0
          ? tf(locale, 'app.desktopTranscription.segmentPlace', {
              index: props.index,
              total: props.total,
            })
          : props.total === 1
            ? t(locale, 'app.transcriptionStatus.single')
            : tf(locale, 'app.transcriptionStatus.total', { total: props.total })}
      </span>
      {props.endAction}
    </div>
  );
}
