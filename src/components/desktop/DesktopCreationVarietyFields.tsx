import { useId, useRef } from 'react';
import { t, useLocale } from '../../i18n';
import type { CreationVariety } from '../../pages/desktopProjectCreationDraft';
import { FormField } from '../ui/FormField';
import { CreationInputTag } from './CreationInputTag';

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
            <div
              className="creation-variety-values"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  event.preventDefault();
                  inputs.current[kind]?.focus();
                }
              }}
            >
              {group.map(({ draftId, name }) => (
                <CreationInputTag
                  key={draftId}
                  name={name}
                  disabled={disabled}
                  removeLabel={t(locale, 'app.dashboard.remove')}
                  onRemove={() => {
                    onRemove(draftId);
                    inputs.current[kind]?.focus({ preventScroll: true });
                  }}
                />
              ))}
              <input
                id={inputId}
                ref={(element) => {
                  inputs.current[kind] = element;
                }}
                disabled={disabled}
                placeholder={group.length ? '' : t(locale, 'app.creation.addVarietyName')}
                onBlur={(event) => add(event.currentTarget)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Backspace' && !event.currentTarget.value && group.length) {
                    event.preventDefault();
                    if (!event.repeat)
                      event.currentTarget.previousElementSibling?.querySelector('button')?.focus();
                    return;
                  }
                  if (event.key !== 'Enter') return;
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
