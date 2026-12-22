import { DesktopSingleReference } from './DesktopSingleReference';
import { useEffect, useId, useRef, useState } from 'react';
import type { CustomFieldDefinition } from '../../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import {
  DESKTOP_FIELD_TARGET_LABEL,
  desktopReferenceDraft,
  validDesktopField,
} from '../../pages/desktopCustomFieldDraft';
import { dashboardTitle } from '../../pages/desktopDashboardDisplay';
import { DesktopCustomReferenceDialog } from './DesktopCustomReferenceDialog';
import { FormField } from '../ui/FormField';
import { PanelButton } from '../ui/PanelButton';
import { t, tf, useLocale } from '../../i18n';

export function DesktopCustomFields({
  host,
  sessionId,
  definitions,
  values,
  onChange,
  disabled,
  validationAttempt,
  inlineErrors = false,
  disclosureErrors,
}: {
  host: Pick<DesktopReadHost, 'desktopCall'>;
  sessionId: string;
  definitions: readonly CustomFieldDefinition[];
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  disabled: boolean;
  validationAttempt: number;
  inlineErrors?: boolean;
  disclosureErrors?: readonly string[];
}) {
  const locale = useLocale();
  const prefix = useId();
  const [reference, setReference] = useState<CustomFieldDefinition | null>(null);
  const returnTo = useRef<string | null>(null);
  useEffect(() => {
    if (reference !== null || returnTo.current === null) return;
    const id = returnTo.current;
    returnTo.current = null;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [reference]);
  const change = (id: string, value: unknown) => {
    const next = { ...values };
    if (value === undefined) delete next[id];
    else next[id] = value;
    onChange(next);
  };
  if (definitions.length === 0) return null;
  return (
    <section className="creation-custom-fields">
      {!disclosureErrors && (
        <h3>
          {tf(locale, 'app.customFields.section', {
            name: t(locale, DESKTOP_FIELD_TARGET_LABEL[definitions[0]!.targetType]),
          })}
        </h3>
      )}
      {definitions.map((definition) => {
        const id = `${prefix}-${definition.id}`,
          value = values[definition.id];
        const label = tf(
          locale,
          definition.required ? 'app.customFields.requiredName' : 'app.customFields.optionalName',
          { name: dashboardTitle(definition.name, locale) },
        );
        const invalid = disclosureErrors
          ? disclosureErrors.includes(definition.id)
          : validationAttempt > 0 && !validDesktopField(definition, value);
        const error = inlineErrors && invalid;
        const common = {
          id,
          disabled,
          'aria-invalid': invalid,
          'aria-describedby': error ? `${id}-error` : undefined,
          'aria-required': definition.required,
        };
        return (
          <FormField
            key={definition.id}
            htmlFor={id}
            error={
              error ? (
                <span id={`${id}-error`}>
                  {t(
                    locale,
                    value === undefined
                      ? 'app.metadata.fieldRequired'
                      : 'app.metadata.fieldInvalid',
                  )}
                </span>
              ) : undefined
            }
            label={label}
            hint={definition.helpText ? dashboardTitle(definition.helpText, locale) : undefined}
          >
            {definition.fieldType === 'ref' &&
            disclosureErrors &&
            definition.cardinality !== 'many' ? (
              <DesktopSingleReference
                host={host}
                sessionId={sessionId}
                definition={definition}
                value={value}
                control={common}
                onChange={(next) => change(definition.id, next)}
                onBrowse={() => {
                  returnTo.current = id;
                  setReference(definition);
                }}
              />
            ) : definition.fieldType === 'ref' ? (
              <PanelButton
                {...common}
                aria-haspopup="dialog"
                onClick={() => {
                  returnTo.current = id;
                  setReference(definition);
                }}
              >
                {desktopReferenceDraft(value).length
                  ? tf(locale, 'app.customFields.editReferences', {
                      count: desktopReferenceDraft(value).length,
                    })
                  : t(locale, 'app.customFields.chooseReferences')}
              </PanelButton>
            ) : definition.fieldType === 'boolean' ? (
              <select
                {...common}
                value={value === true ? 'true' : value === false ? 'false' : ''}
                onChange={(event) =>
                  change(
                    definition.id,
                    event.target.value === '' ? undefined : event.target.value === 'true',
                  )
                }
              >
                <option value="">
                  {t(locale, disclosureErrors ? 'app.conversion.choose' : 'app.customFields.unset')}
                </option>
                <option value="false">{t(locale, 'app.customFields.no')}</option>
                <option value="true">{t(locale, 'app.customFields.yes')}</option>
              </select>
            ) : definition.fieldType === 'select' || definition.fieldType === 'multiselect' ? (
              <select
                {...common}
                multiple={definition.fieldType === 'multiselect'}
                value={
                  definition.fieldType === 'multiselect'
                    ? Array.isArray(value)
                      ? value
                      : []
                    : typeof value === 'string'
                      ? value
                      : ''
                }
                onChange={(event) => {
                  const selected =
                    definition.fieldType === 'multiselect'
                      ? Array.from(event.target.selectedOptions, (option) => option.value)
                      : event.target.value;
                  change(definition.id, selected.length ? selected : undefined);
                }}
              >
                {definition.fieldType === 'select' && (
                  <option value="">
                    {t(
                      locale,
                      disclosureErrors ? 'app.conversion.choose' : 'app.customFields.unset',
                    )}
                  </option>
                )}
                {definition.options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {dashboardTitle(option.label, locale)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...common}
                type={
                  definition.fieldType === 'number'
                    ? 'number'
                    : definition.fieldType === 'url'
                      ? 'url'
                      : 'text'
                }
                step={definition.fieldType === 'number' ? 'any' : undefined}
                min={definition.minValue}
                max={definition.maxValue}
                pattern={definition.pattern}
                placeholder={
                  definition.placeholder
                    ? dashboardTitle(definition.placeholder, locale)
                    : undefined
                }
                value={typeof value === 'string' || typeof value === 'number' ? value : ''}
                onChange={(event) =>
                  change(
                    definition.id,
                    event.target.value === ''
                      ? undefined
                      : definition.fieldType === 'number'
                        ? event.target.valueAsNumber
                        : event.target.value,
                  )
                }
              />
            )}
          </FormField>
        );
      })}
      {reference && (
        <DesktopCustomReferenceDialog
          host={host}
          sessionId={sessionId}
          definition={reference}
          value={values[reference.id]}
          onChange={(value) => change(reference.id, value)}
          onClose={() => setReference(null)}
        />
      )}
    </section>
  );
}
