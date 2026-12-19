import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useLocale, tf } from '../i18n';
import { Contacts, ParticipantFieldsBasic } from './ParticipantFieldsBasic';
import { DraftText } from './ParticipantFieldsControls';
import { ParticipantLanguages } from './ParticipantFieldsLanguages';
import { ParticipantConsent } from './ParticipantFieldsConsent';
import { fieldLabel, type FieldProps } from './ParticipantFieldsModel';
export {
  participantAge,
  participantGender,
  validateParticipantFields,
} from './ParticipantFieldsModel';

export function ParticipantFields({
  host,
  sessionId,
  section,
  children,
  ...props
}: FieldProps & {
  host: DesktopReadHost;
  sessionId: string;
  section: 'main' | 'extra';
  children?: ReactNode;
}) {
  const { data, detail, onChange, error } = props;
  const locale = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!error) return;
    const input = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!input) return;
    for (
      let node = input.closest('details');
      node;
      node = node.parentElement?.closest('details') ?? null
    )
      node.open = true;
    input.focus();
  }, [error]);
  const definitions = detail.definitions;
  // Pin the displayed translation to the saved profile while editing, even after clearing it.
  const savedNotes = detail.data.fields.notes ?? {};
  const notesKey =
    [locale, locale.slice(0, 2), 'und'].find((key) => savedNotes[key] != null) ??
    Object.keys(savedNotes)[0] ??
    'und';
  return (
    <div className="form-layout-container participant-fields" ref={ref}>
      {section === 'main' ? (
        <>
          <ParticipantFieldsBasic {...props}>{children}</ParticipantFieldsBasic>
          <ParticipantLanguages {...props} />
          <Contacts {...props} />
        </>
      ) : (
        <>
          <ParticipantConsent {...props} host={host} sessionId={sessionId} />
          {definitions.length > 0 && (
            <FormDisclosure
              title={fieldLabel(locale, 'custom')}
              caption={tf(locale, 'app.projectInfo.complete', {
                done: definitions.filter((def) => data.fieldValues[def.id] != null).length,
                total: definitions.length,
              })}
            >
              <DesktopCustomFields
                host={host}
                sessionId={sessionId}
                definitions={definitions}
                values={data.fieldValues}
                onChange={(fieldValues) => onChange({ ...data, fieldValues })}
                disabled={detail.restricted}
                validationAttempt={error === 'custom' ? 1 : 0}
                inlineErrors
              />
            </FormDisclosure>
          )}
          <FormDisclosure title={fieldLabel(locale, 'notes')}>
            <DraftText
              label={fieldLabel(locale, 'notes')}
              multiline
              value={data.fields.notes?.[notesKey]}
              onChange={(value) => {
                const notes = { ...data.fields.notes };
                if (value === null) delete notes[notesKey];
                else notes[notesKey] = value;
                onChange({
                  ...data,
                  fields: { ...data.fields, notes: Object.keys(notes).length ? notes : null },
                });
              }}
            />
          </FormDisclosure>
        </>
      )}
    </div>
  );
}
