import { useEffect, useState } from 'react';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { sample, type Draft, type usePresetManager } from './NamingPresetManagerModel';
type Model = ReturnType<typeof usePresetManager>;
export function PresetEditor({ model, extension }: { model: Model; extension: string }) {
  const locale = useLocale();
  const [touched, setTouched] = useState<Partial<Record<keyof Draft, boolean>>>({});
  const { view, errors, serverErrors, locked, submit, update } = model;
  useEffect(() => {
    const first = Object.keys(serverErrors)[0];
    if (first) document.getElementById('preset-' + first)?.focus();
  }, [serverErrors]);
  if (view.kind !== 'editor') return null;
  const { draft, preset } = view;
  function field(key: keyof Draft, label: string, placeholder?: string) {
    const id = 'preset-' + key;
    const error = touched[key] || draft[key] ? errors[key] : undefined;
    return (
      <FormField
        htmlFor={id}
        label={
          <>
            {label}
            <span className="preset-required" aria-hidden="true">
              *
            </span>
          </>
        }
        error={
          error ? (
            <span role="alert" id={id + '-error'}>
              {error}
            </span>
          ) : null
        }
      >
        <input
          id={id}
          data-preset-focus={key === 'name' ? true : undefined}
          disabled={locked}
          required
          aria-required="true"
          aria-invalid={!!error}
          aria-describedby={error ? id + '-error' : undefined}
          inputMode={key === 'number' ? 'numeric' : undefined}
          placeholder={placeholder}
          value={draft[key]}
          onChange={(e) => {
            setTouched({ ...touched, [key]: true });
            update(key, e.target.value);
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, [key]: true }))}
        />
      </FormField>
    );
  }
  return (
    <form
      id="naming-preset-edit"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {field(
        'name',
        t(locale, 'app.naming.manager.presetName'),
        t(locale, 'app.naming.manager.example'),
      )}
      <div className="preset-split">
        {field(
          'prefix',
          t(locale, 'app.naming.manager.prefix'),
          t(locale, 'app.naming.manager.prefixExample'),
        )}
        {field(
          'number',
          t(locale, preset ? 'app.naming.manager.nextNumber' : 'app.naming.manager.start'),
        )}
      </div>
      <p className="preset-secondary">
        {t(locale, preset ? 'app.naming.manager.editHint' : 'app.naming.manager.createHint')}
      </p>
      <div className="preset-preview">
        <span className="preset-secondary">{t(locale, 'app.naming.manager.preview')}</span>
        <output aria-live="polite">
          {Object.keys(errors).length ? '—' : sample(draft.prefix, Number(draft.number), extension)}
        </output>
      </div>
    </form>
  );
}
