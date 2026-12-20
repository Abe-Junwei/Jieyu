import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { useId, useState } from 'react';
import { t, type Locale } from '../i18n';
import type { PointView } from './desktopTranscriptionPointOps';
import type { DesktopPointTrackApi } from './useDesktopTranscriptionPointController';
import { formatPointReadout } from './DesktopTranscriptionPointTrack';
export function DesktopRetainedPoints(props: {
  locale: Locale;
  points: readonly PointView[];
  api: DesktopPointTrackApi;
}) {
  return (
    <ul
      className="desktop-tx-retained-points"
      aria-label={t(props.locale, 'app.desktopTranscription.retainedPoints')}
    >
      {props.points.map((point) => (
        <PointRow key={point.id} {...props} point={point} />
      ))}
    </ul>
  );
}
function PointRow({
  locale,
  point,
  api,
}: {
  locale: Locale;
  point: PointView;
  api: DesktopPointTrackApi;
}) {
  const timeId = useId();
  const [time, setTime] = useState(String(point.timeMs));
  const [invalid, setInvalid] = useState(false);
  const editing = api.editingId === point.id;
  async function commitTime() {
    const ms = Number(time);
    if (time.trim() === '' || !Number.isSafeInteger(ms) || ms < 0) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (ms !== point.timeMs) await api.movePoint(point.id, ms);
  }
  return (
    <li data-point-id={point.id}>
      <span>{formatPointReadout(point.timeMs)}</span>
      <FormField
        htmlFor={timeId}
        label={t(locale, 'app.desktopTranscription.pointTimeMs')}
        error={
          invalid ? (
            <span role="alert" id={timeId + '-error'}>
              {t(locale, 'app.desktopTranscription.pointTimeInvalid')}
            </span>
          ) : null
        }
      >
        <input
          id={timeId}
          aria-describedby={invalid ? timeId + '-error' : undefined}
          type="number"
          min={0}
          step={1}
          value={time}
          aria-invalid={invalid}
          onChange={(event) => setTime(event.target.value)}
          onBlur={() => void commitTime()}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              void commitTime();
            }
            if (event.key === 'Escape') {
              setTime(String(point.timeMs));
              setInvalid(false);
            }
          }}
        />
      </FormField>
      {editing ? (
        <input
          className="input"
          autoFocus
          aria-label={t(locale, 'app.desktopTranscription.pointLabel')}
          value={api.draft}
          onChange={(event) => api.setDraft(event.target.value)}
          onBlur={() => void api.commitLabel()}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape') api.cancelEdit();
            if (event.key === 'Enter') {
              event.preventDefault();
              void api.commitLabel();
            }
          }}
        />
      ) : (
        <PanelButton type="button" onClick={() => api.editPoint(point.id, point.label)}>
          {point.label || t(locale, 'app.desktopTranscription.pointUntitled')}
        </PanelButton>
      )}
      <PanelButton
        variant="danger-subtle"
        size="compact"
        type="button"
        onClick={() => void api.deletePoint(point.id)}
      >
        {t(locale, 'app.desktopTranscription.pointDelete')}
      </PanelButton>
    </li>
  );
}
