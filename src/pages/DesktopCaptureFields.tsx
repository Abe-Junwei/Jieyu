import { useState } from 'react';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { type CaptureDraft, parseCapture, formatCaptureDate } from './desktopCaptureDraft';

export function DesktopCaptureFields({
  draft,
  onChange,
  disabled,
  attempted,
}: {
  draft: CaptureDraft;
  onChange: (value: CaptureDraft) => void;
  disabled: boolean;
  attempted: number;
}) {
  const locale = useLocale();
  const [blocked, setBlocked] = useState(false);
  const [feedback, setFeedback] = useState<{ attempt: number; field: keyof CaptureDraft | null }>({
    attempt: 0,
    field: null,
  });
  const result = parseCapture(draft);
  const issue = result.field ?? null;
  const visible = attempted !== feedback.attempt || feedback.field === issue;
  function field(
    key: Exclude<keyof CaptureDraft, 'range'>,
    label: keyof CaptureDraft | 'date' | 'time' = key,
  ) {
    const bad = 'error' in result && result.field === key && visible;
    const id = 'capture-' + key;
    const hint = key.endsWith('Date')
      ? 'YYYY / YYYY-MM / YYYY-MM-DD'
      : key.endsWith('Time')
        ? 'HH / HH:mm / HH:mm:ss'
        : undefined;
    return (
      <FormField
        label={t(locale, `app.metadata.${label === 'locationText' ? 'place' : label}`)}
        htmlFor={id}
        hint={hint && <span id={id + '-hint'}>{hint}</span>}
        error={
          bad ? (
            <span id={id + '-error'} role="alert">
              {t(locale, `app.metadata.${result.error}`)}
            </span>
          ) : null
        }
      >
        <input
          id={id}
          value={draft[key]}
          disabled={disabled}
          aria-invalid={!!bad}
          aria-describedby={bad ? id + '-error' : hint ? id + '-hint' : undefined}
          onBlur={() => {
            if (key === 'latitude' || key === 'longitude') return;
            if (
              issue === key ||
              (key === 'startDate' && 'error' in result && result.error === 'reversed')
            )
              setFeedback({ attempt: attempted, field: issue });
            if (key === 'startDate' || key === 'endDate') {
              const value = formatCaptureDate(draft[key]);
              if (value !== draft[key]) onChange({ ...draft, [key]: value });
            }
          }}
          onChange={(event) => {
            setBlocked(false);
            setFeedback({ attempt: attempted, field: visible ? issue : null });
            onChange({ ...draft, [key]: event.target.value });
          }}
        />
      </FormField>
    );
  }
  return (
    <fieldset className="metadata-capture">
      <legend>{t(locale, 'app.metadata.capture')}</legend>
      <div className="metadata-pair">
        {field('startDate', draft.range ? 'startDate' : 'date')}
        {field('startTime', draft.range ? 'startTime' : 'time')}
      </div>
      <label className="panel-checkbox metadata-range">
        <input
          type="checkbox"
          aria-invalid={blocked}
          aria-describedby={blocked ? 'capture-range-error' : undefined}
          checked={draft.range}
          disabled={disabled}
          onChange={(event) => {
            if (!event.target.checked && (draft.endDate || draft.endTime)) {
              setBlocked(true);
              return;
            }
            setBlocked(false);
            onChange({ ...draft, range: event.target.checked });
          }}
        />
        {t(locale, 'app.metadata.range')}
      </label>
      {blocked && (
        <p id="capture-range-error" className="dialog-field-error" role="alert">
          {t(locale, 'app.metadata.clearEnd')}
        </p>
      )}
      {draft.range && (
        <div className="metadata-pair">
          {field('endDate')}
          {field('endTime')}
        </div>
      )}
      {field('locationText')}
      <div role="group" aria-label={t(locale, 'app.metadata.coords')}>
        <div className="dialog-field-label">{t(locale, 'app.metadata.coords')}</div>
        <div
          className="metadata-pair metadata-coordinates"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget))
              if (issue === 'latitude' || issue === 'longitude')
                setFeedback({ attempt: attempted, field: issue });
          }}
        >
          {field('latitude')}
          {field('longitude')}
        </div>
      </div>
    </fieldset>
  );
}
