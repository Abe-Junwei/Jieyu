import { useState } from 'react';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { type CaptureDraft, parseCapture } from './desktopCaptureDraft';

export function DesktopCaptureFields({
  draft,
  onChange,
  disabled,
  attempted,
}: {
  draft: CaptureDraft;
  onChange: (value: CaptureDraft) => void;
  disabled: boolean;
  attempted: boolean;
}) {
  const locale = useLocale();
  const [blocked, setBlocked] = useState(false);
  const [blurred, setBlurred] = useState<Partial<Record<keyof CaptureDraft, boolean>>>({});
  const result = parseCapture(draft);
  function field(
    key: Exclude<keyof CaptureDraft, 'range'>,
    label: keyof CaptureDraft | 'date' | 'time' = key,
  ) {
    const bad = 'error' in result && result.field === key && (attempted || blurred[key]);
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
          onBlur={() => setBlurred((old) => ({ ...old, [key]: true }))}
          onChange={(event) => {
            setBlocked(false);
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
        <div className="metadata-pair metadata-coordinates">
          {field('latitude')}
          {field('longitude')}
        </div>
      </div>
    </fieldset>
  );
}
