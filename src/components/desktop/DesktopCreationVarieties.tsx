import { useId, useRef, useState } from 'react';
import { t, useLocale } from '../../i18n';
import type { SelectedCreationLanguage } from '../../pages/desktopProjectCreationDraft';
import { PanelButton } from '../ui/PanelButton';
import { JieyuIcon } from '../ui/JieyuIcon';

export const varietyKinds = ['dialects', 'vernaculars'] as const;

export function DesktopCreationVarieties({
  row,
  disabled,
  onChange,
  onRename,
}: {
  row: SelectedCreationLanguage;
  disabled: boolean;
  onChange: (row: SelectedCreationLanguage) => void;
  onRename?: ((kind: (typeof varietyKinds)[number], from: string, to: string) => void) | undefined;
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
          onRename={onRename ? (from, to) => onRename(kind, from, to) : undefined}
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
  onRename,
}: {
  label: string;
  values: string[];
  candidates: string[];
  disabled: boolean;
  onChange: (values: string[]) => void;
  onRename?: ((from: string, to: string) => void) | undefined;
}) {
  const locale = useLocale();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const name = input.trim().normalize('NFC');
  const add = () => {
    if (!name || values.includes(name)) return;
    if (renaming && onRename) onRename(renaming, name);
    else onChange([...values, name]);
    inputRef.current?.setCustomValidity('');
    setRenaming(null);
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
            <span key={value}>
              <PanelButton
                type="button"
                disabled={disabled}
                aria-label={`${t(locale, 'app.creation.removeVariety')} ${value}`}
                onClick={() => onChange(values.filter((item) => item !== value))}
              >
                {value} ×
              </PanelButton>
              {onRename ? (
                <PanelButton
                  type="button"
                  disabled={disabled}
                  aria-label={`${t(locale, 'app.desktopTranscription.layerRename')} ${value}`}
                  onClick={() => {
                    setRenaming(value);
                    setInput(value);
                  }}
                >
                  {t(locale, 'app.desktopTranscription.layerRename')}
                </PanelButton>
              ) : null}
            </span>
          ))}
        </div>
      )}
      <div className="creation-variety-input">
        <input
          id={id}
          ref={inputRef}
          list={`${id}-choices`}
          data-pending-variety={name && !values.includes(name) ? 'true' : undefined}
          onInput={(event) => event.currentTarget.setCustomValidity('')}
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
        {renaming ? (
          <PanelButton
            type="button"
            disabled={disabled}
            onClick={() => {
              setRenaming(null);
              setInput('');
            }}
          >
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
        ) : null}
        {name && !values.includes(name) && (
          <PanelButton type="button" disabled={disabled} onClick={add}>
            {t(
              locale,
              renaming ? 'app.desktopTranscription.layerRename' : 'app.creation.addVariety',
            )}
          </PanelButton>
        )}
      </div>
    </div>
  );
}
