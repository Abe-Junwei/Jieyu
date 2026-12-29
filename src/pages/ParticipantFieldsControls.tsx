import { useId, type ReactNode } from 'react';
import { DateInput } from '../components/ui/DateInput';
import { FormField } from '../components/ui/FormField';
import { useLocale } from '../i18n';
import { fieldLabel, type FieldLabel } from './ParticipantFieldsModel';

interface ControlProps<T> {
  label: string;
  value: T | null | undefined;
  onChange: (value: T | null) => void;
  error?: FieldLabel | undefined;
}
export function DraftDate({
  label,
  value,
  onChange,
  error,
  precision,
}: ControlProps<string> & { precision: 'birth' | 'day' }) {
  const locale = useLocale();
  const id = useId();
  return (
    <FormField
      htmlFor={id}
      label={label}
      error={error && <span id={id + '-error'}>{fieldLabel(locale, error)}</span>}
    >
      <DateInput
        id={id}
        label={label}
        precision={precision}
        placeholder={precision === 'birth' ? fieldLabel(locale, 'yearOrDay') : 'YYYY-MM-DD'}
        value={value ?? ''}
        onChange={(next) => onChange(next || null)}
        aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}
      />
    </FormField>
  );
}

export function DraftText({
  label,
  value,
  onChange,
  error,
  multiline,
  placeholder,
  readOnly,
  action,
}: ControlProps<string> & {
  action?: ReactNode;
  multiline?: boolean;
  placeholder?: string;
  readOnly?: boolean;
}) {
  const locale = useLocale();
  const id = useId();
  const common = {
    id,
    value: value ?? '',
    readOnly,
    placeholder,
    'aria-invalid': !!error,
    'aria-describedby': error ? id + '-error' : undefined,
  };
  return (
    <FormField
      htmlFor={id}
      className={action ? 'participant-field-action' : undefined}
      label={label}
      {...(multiline ? { span: 'full' as const } : {})}
      error={error && <span id={id + '-error'}>{fieldLabel(locale, error)}</span>}
    >
      {action}
      {multiline ? (
        <textarea {...common} rows={3} onChange={(e) => onChange(e.target.value || null)} />
      ) : (
        <input {...common} onChange={(e) => onChange(e.target.value || null)} />
      )}
    </FormField>
  );
}
export function DraftNumber({ label, value, onChange, error }: ControlProps<number>) {
  const locale = useLocale();
  return (
    <FormField label={label} error={error && fieldLabel(locale, error)}>
      <input
        type="number"
        min="0"
        step="any"
        inputMode="decimal"
        value={value == null || Number.isNaN(value) ? '' : value}
        aria-invalid={!!error}
        onInput={({ currentTarget: input }) => {
          // Chromium exposes incomplete numbers as an empty value without a change event.
          if (input.validity.badInput) onChange(NaN);
          else if (input.value === '' && Number.isNaN(value)) onChange(null);
        }}
        onChange={({ currentTarget: input }) => {
          if (!input.validity.badInput) onChange(input.value === '' ? null : input.valueAsNumber);
        }}
      />
    </FormField>
  );
}
export function DraftChoice({
  label,
  value,
  onChange,
  choices,
}: ControlProps<string> & { choices: readonly FieldLabel[] }) {
  const locale = useLocale();
  return (
    <FormField label={label}>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">—</option>
        {value && !choices.some((item) => item === value) && <option value={value}>{value}</option>}
        {choices.map((key) => (
          <option key={key} value={key}>
            {fieldLabel(locale, key)}
          </option>
        ))}
      </select>
    </FormField>
  );
}
