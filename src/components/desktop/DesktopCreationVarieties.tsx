import { useId, useState } from 'react';
import { t, useLocale } from '../../i18n';
import type { SelectedCreationLanguage } from '../../pages/desktopProjectCreationDraft';
import { PanelButton } from '../ui/PanelButton';
import { JieyuIcon } from '../ui/JieyuIcon';

export const varietyKinds = ['dialects', 'vernaculars'] as const;

export function DesktopCreationVarieties({
  row,
  disabled,
  onChange,
}: {
  row: SelectedCreationLanguage;
  disabled: boolean;
  onChange: (row: SelectedCreationLanguage) => void;
}) {
  const locale = useLocale();
  return (
    <details className="creation-varieties">
      <summary aria-label={`${row.language.label} ${t(locale, 'app.creation.varieties')}`}>
        <JieyuIcon name="ChevronRight" />
        {t(locale, 'app.creation.varieties')}
      </summary>
      {varietyKinds.map((kind) => (
        <VarietyField
          key={kind}
          label={t(locale, `app.creation.${kind}`)}
          values={row[kind] ?? []}
          candidates={row.language[kind] ?? []}
          disabled={disabled}
          onChange={(names) => onChange({ ...row, [kind]: names })}
        />
      ))}
    </details>
  );
}

function VarietyField({
  label,
  values,
  candidates,
  disabled,
  onChange,
}: {
  label: string;
  values: string[];
  candidates: string[];
  disabled: boolean;
  onChange: (values: string[]) => void;
}) {
  const locale = useLocale();
  const id = useId();
  const [input, setInput] = useState('');
  const name = input.trim().normalize('NFC');
  const add = () => {
    if (!name || values.includes(name)) return;
    onChange([...values, name]);
    setInput('');
  };
  return (
    <div className="creation-variety-field">
      <label htmlFor={id}>
        {label}
        {t(locale, 'app.creation.varietyOptional')}
      </label>
      {values.length > 0 && (
        <div className="creation-variety-values">
          {values.map((value) => (
            <PanelButton
              key={value}
              type="button"
              disabled={disabled}
              aria-label={`${t(locale, 'app.creation.removeVariety')} ${value}`}
              onClick={() => onChange(values.filter((item) => item !== value))}
            >
              {value} ×
            </PanelButton>
          ))}
        </div>
      )}
      <div className="creation-variety-input">
        <input
          id={id}
          list={`${id}-choices`}
          value={input}
          disabled={disabled}
          placeholder={t(locale, 'app.creation.varietyInput')}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              add();
            }
          }}
        />
        <datalist id={`${id}-choices`}>
          {candidates
            .filter((value) => !values.includes(value))
            .map((value) => (
              <option key={value} value={value} />
            ))}
        </datalist>
        {name && !values.includes(name) && (
          <PanelButton type="button" disabled={disabled} onClick={add}>
            {t(locale, 'app.creation.addVariety')}
          </PanelButton>
        )}
      </div>
    </div>
  );
}
