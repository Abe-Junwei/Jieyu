import { useId, useRef } from 'react';
import { t, useLocale } from '../../i18n';
import type { CreationVariety } from '../../pages/desktopProjectCreationDraft';
import { FormField } from '../ui/FormField';
import { JieyuIcon } from '../ui/JieyuIcon';

export const creationVarietyGroups = [
  ['dialect', 'app.directory.dialects'],
  ['vernacular', 'app.directory.vernaculars'],
] as const;

export function DesktopCreationVarietyFields({
  id,
  entries,
  disabled,
  onAdd,
  onRemove,
}: {
  id: string;
  entries: CreationVariety[];
  disabled: boolean;
  onAdd: (kind: CreationVariety['kind'], name: string) => void;
  onRemove: (draftId: string) => void;
}) {
  const locale = useLocale();
  const prefix = useId();
  const inputs = useRef<Partial<Record<CreationVariety['kind'], HTMLInputElement | null>>>({});
  return (
    <div id={id} className="creation-variety-fields">
      {creationVarietyGroups.map(([kind, key]) => {
        const inputId = `${prefix}-${kind}`;
        const group = entries.filter((entry) => entry.kind === kind);
        const add = (input: HTMLInputElement) => {
          onAdd(kind, input.value);
          input.value = '';
        };
        return (
          <FormField
            key={kind}
            className="creation-variety-field"
            label={t(locale, key)}
            htmlFor={inputId}
          >
            <div className="creation-variety-values">
              {group.length > 0 && (
                <div className="creation-variety-tags">
                  {group.map(({ draftId, name }) => (
                    <button
                      key={draftId}
                      type="button"
                      className="creation-pending-language"
                      disabled={disabled}
                      aria-label={`${t(locale, 'app.dashboard.remove')} ${name}`}
                      onClick={() => {
                        onRemove(draftId);
                        inputs.current[kind]?.focus({ preventScroll: true });
                      }}
                    >
                      <span>{name}</span>
                      <JieyuIcon name="X" />
                    </button>
                  ))}
                </div>
              )}
              <input
                id={inputId}
                ref={(element) => {
                  inputs.current[kind] = element;
                }}
                disabled={disabled}
                placeholder={t(locale, 'app.creation.addVarietyName')}
                onBlur={(event) => add(event.currentTarget)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  add(event.currentTarget);
                }}
              />
            </div>
          </FormField>
        );
      })}
    </div>
  );
}
