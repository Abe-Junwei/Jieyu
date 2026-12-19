import { useId, type ReactNode } from 'react';
import { FormField } from '../components/ui/FormField';
import { useLocale } from '../i18n';
import { fieldLabel, type FieldLabel } from './ParticipantFieldsModel';

interface ControlProps<T> {
  label: string;
  value: T | null | undefined;
  onChange: (value: T | null) => void;
  error?: FieldLabel | undefined;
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
        step="1"
        value={value ?? ''}
        aria-invalid={!!error}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.valueAsNumber)}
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
