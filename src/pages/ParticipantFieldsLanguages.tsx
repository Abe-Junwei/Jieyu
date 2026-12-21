import { useLanguageFilter } from '../components/desktop/useLanguageFilter';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ParticipantLanguage } from '../app/desktopProjectReadPageAccess';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
import { tf, useLocale } from '../i18n';
import {
  choiceLabel,
  fieldLabel,
  newLanguage,
  type FieldLabel,
  type FieldProps,
} from './ParticipantFieldsModel';
import { DraftChoice, DraftNumber, DraftText } from './ParticipantFieldsControls';

const relationships = ['native', 'second', 'heritage', 'other'] as const;
const proficiency = [
  'noProficiency',
  'beginner',
  'intermediate',
  'advanced',
  'fluent',
  'unknown',
  'inapplicable',
] as const;
const frequency = ['daily', 'weekly', 'occasionally', 'rarely', 'never', 'unknown'] as const;
const abilities = ['listening', 'speaking', 'reading', 'writing'] as const;

function LanguageRow({
  data,
  detail,
  onChange,
  error,
  row,
}: FieldProps & { row: ParticipantLanguage }) {
  const locale = useLocale();
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const [specific, setSpecific] = useState(row.acquiredAge != null);
  const external = row.externalLabel !== null;
  const update = (patch: Partial<ParticipantLanguage>) =>
    onChange({
      ...data,
      languages: data.languages.map((item) => (item.id === row.id ? { ...row, ...patch } : item)),
    });
  const languageId = useId();
  const filter = useLanguageFilter(detail.languages);
  const invalid = error === 'language-' + row.id;
  const name =
    detail.languages.find((item) => item.id === row.languageId)?.label ?? row.externalLabel;
  const summary = [
    choiceLabel(locale, relationships, row.relationship),
    choiceLabel(locale, proficiency, row.proficiency),
    choiceLabel(locale, frequency, row.frequency),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <FormDisclosure
      compact
      title={name || label('language')}
      caption={summary}
      initial={!detail.data.languages.some((item) => item.id === row.id)}
    >
      <div className="form-grid">
        {filter.search}
        <FormField
          label={label('language')}
          htmlFor={languageId}
          className="participant-field-action"
          span="full"
          error={
            !external && invalid ? (
              <span id={languageId + '-error'}>{label('languageError')}</span>
            ) : undefined
          }
        >
          <PanelButton
            variant="subtle"
            size="compact"
            aria-label={[label('remove'), name].filter(Boolean).join(' ')}
            onClick={() =>
              onChange({ ...data, languages: data.languages.filter((item) => item.id !== row.id) })
            }
          >
            {label('remove')}
          </PanelButton>
          <select
            id={languageId}
            aria-describedby={!external && invalid ? languageId + '-error' : undefined}
            aria-invalid={!external && invalid}
            value={external ? 'external' : (row.languageId ?? '')}
            onChange={(e) => {
              const value = e.target.value;
              update(
                value === 'external'
                  ? { languageId: null, externalLabel: '' }
                  : { languageId: value || null, externalLabel: null },
              );
            }}
          >
            <option value="">—</option>
            {detail.languages
              .filter((item) => filter.visible(item.id, row.languageId))
              .map((item) => (
                <option
                  value={item.id}
                  key={item.id}
                  disabled={data.languages.some(
                    (other) => other.id !== row.id && other.languageId === item.id,
                  )}
                >
                  {item.label}
                </option>
              ))}
            <option value="external">{label('external')}</option>
          </select>
        </FormField>
        {external && (
          <DraftText
            label={label('external')}
            value={row.externalLabel}
            error={invalid ? 'languageError' : undefined}
            onChange={(value) => update({ externalLabel: value ?? '' })}
          />
        )}
        <DraftChoice
          label={label('relationship')}
          choices={relationships}
          value={row.relationship}
          onChange={(relationship) => update({ relationship })}
        />
        <DraftChoice
          label={label('acquisition')}
          choices={['childhood', 'specificAge']}
          value={row.fromChildhood ? 'childhood' : specific ? 'specificAge' : null}
          onChange={(value) => {
            setSpecific(value === 'specificAge');
            update({ fromChildhood: value === 'childhood', acquiredAge: null });
          }}
        />
        {specific && (
          <DraftNumber
            label={label('specificAge')}
            value={row.acquiredAge}
            error={error === 'acquisition-' + row.id ? 'numberError' : undefined}
            onChange={(acquiredAge) => update({ acquiredAge })}
          />
        )}
        <DraftChoice
          label={label('proficiency')}
          choices={proficiency}
          value={row.proficiency}
          onChange={(value) => update({ proficiency: value })}
        />
        <DraftChoice
          label={label('frequency')}
          choices={frequency}
          value={row.frequency}
          onChange={(value) => update({ frequency: value })}
        />
        <DraftText
          label={label('contexts')}
          value={row.contexts}
          onChange={(contexts) => update({ contexts })}
        />
      </div>
      <FormDisclosure compact title={label('abilities')}>
        <div className="form-grid">
          {abilities.map((key) => (
            <DraftChoice
              key={key}
              label={label(key)}
              choices={proficiency}
              value={row[key]}
              onChange={(value) => update({ [key]: value })}
            />
          ))}
        </div>
      </FormDisclosure>
    </FormDisclosure>
  );
}

export function ParticipantLanguages(props: FieldProps) {
  const { data, onChange } = props;
  const locale = useLocale();
  const latest = useRef<HTMLDivElement>(null);
  const adding = useRef(false);
  useLayoutEffect(() => {
    if (!adding.current) return;
    adding.current = false;
    const select = latest.current?.querySelector('select');
    if (select) {
      const group = select.closest('details');
      if (group) group.open = true;
      select.focus();
    }
  }, [data.languages.length]);
  return (
    <FormDisclosure
      title={fieldLabel(locale, 'languages')}
      caption={
        !data.languages.length
          ? ''
          : tf(locale, 'app.participantField.languageCount', {
              count: data.languages.length,
              native: data.languages.filter((item) => item.relationship === 'native').length,
            })
      }
    >
      {data.languages.map((row, index) => (
        <div key={row.id} ref={index === data.languages.length - 1 ? latest : null}>
          <LanguageRow {...props} row={row} />
        </div>
      ))}
      <PanelButton
        className="form-disclosure-action"
        variant="subtle"
        icon="Plus"
        onClick={() => {
          adding.current = true;
          onChange({ ...data, languages: [...data.languages, newLanguage()] });
        }}
      >
        {fieldLabel(locale, 'addLanguage')}
      </PanelButton>
    </FormDisclosure>
  );
}
