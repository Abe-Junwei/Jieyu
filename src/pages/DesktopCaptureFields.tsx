import { useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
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
  attempted: number;
}) {
  const locale = useLocale();
  const [blocked, setBlocked] = useState(false);
  const [feedback, setFeedback] = useState<{
    attempt: number;
    field: keyof CaptureDraft | null;
    checkRange?: boolean;
  }>({
    attempt: 0,
    field: null,
  });
  const result = parseCapture(draft);
  const issue = result.field ?? null;
  const visible =
    attempted !== feedback.attempt ||
    feedback.field === issue ||
    (feedback.checkRange && result.error === 'reversed');
  function field(
    key: Exclude<keyof CaptureDraft, 'range'>,
    label: keyof CaptureDraft | 'date' = key,
  ) {
    const bad = 'error' in result && result.field === key && visible;
    const id = 'capture-' + key;
    const title = t(locale, `app.metadata.${label === 'locationText' ? 'place' : label}`);
    const props = {
      id,
      value: draft[key],
      disabled,
      'aria-invalid': !!bad,
      'aria-describedby': bad ? id + '-error' : undefined,
    };
    function update(value: string) {
      setBlocked(false);
      setFeedback({
        attempt: attempted,
        field:
          visible && (key !== issue || (key !== 'startDate' && key !== 'endDate')) ? issue : null,
      });
      onChange({ ...draft, [key]: value });
    }
    return (
      <FormField
        label={title}
        htmlFor={id}
        error={
          bad ? (
            <span id={id + '-error'} role="alert">
              {t(locale, `app.metadata.${result.error}`)}
            </span>
          ) : null
        }
      >
        {key === 'startDate' || key === 'endDate' ? (
          <DateInput
            {...props}
            label={title}
            onChange={update}
            onValidate={() =>
              setFeedback((old) => ({
                attempt: attempted,
                field:
                  key === 'endDate' && old.field === 'startDate' && issue === 'startDate'
                    ? old.field
                    : key,
                checkRange: true,
              }))
            }
            onCalendarSelect={() => setFeedback((old) => ({ ...old, checkRange: true }))}
          />
        ) : (
          <input {...props} onChange={(event) => update(event.target.value)} />
        )}
      </FormField>
    );
  }
  return (
    <fieldset className="metadata-capture" aria-label={t(locale, 'app.metadata.capture')}>
      <div className="metadata-dates">
        <label className="panel-checkbox metadata-range">
          <input
            type="checkbox"
            aria-invalid={blocked}
            aria-describedby={blocked ? 'capture-range-error' : undefined}
            checked={draft.range}
            disabled={disabled}
            onChange={(event) => {
              if (!event.target.checked && draft.endDate.trim()) {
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
        <div className={draft.range ? 'metadata-pair' : undefined}>
          {field('startDate', draft.range ? 'startDate' : 'date')}
          {draft.range && field('endDate')}
        </div>
      </div>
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
