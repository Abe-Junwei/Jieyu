import { useState, type ReactNode } from 'react';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { PanelButton } from '../components/ui/PanelButton';
import { useLocale, t } from '../i18n';
import {
  educationChoices,
  genderChoices,
  participantAge,
  fieldLabel,
  type FieldLabel,
  type FieldProps,
  type Fields,
} from './ParticipantFieldsModel';
import { DraftChoice, DraftNumber, DraftText } from './ParticipantFieldsControls';

function Basic({ data, detail, onChange, error }: FieldProps) {
  const locale = useLocale();
  const [visible, setVisible] = useState(false);
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const f = data.fields;
  const update = (patch: Fields) => onChange({ ...data, fields: { ...f, ...patch } });
  const saved = detail.data.fields;
  const mask = !!(
    saved.name &&
    (saved.pseudonym || (saved.consentStatus && saved.consentStatus !== 'granted'))
  );
  const other = f.gender != null && !genderChoices.some((choice) => choice === f.gender);
  const age = participantAge(locale, f);
  return (
    <FormDisclosure title={label('basic')} initial>
      <div className="form-grid">
        <DraftText
          label={label('name')}
          readOnly={mask && !visible}
          value={mask && !visible ? '••••' : f.name}
          onChange={(name) => update({ name })}
          action={
            mask && (
              <PanelButton
                variant="subtle"
                size="compact"
                aria-pressed={visible}
                onClick={() => setVisible(!visible)}
              >
                {label(visible ? 'mask' : 'reveal')}
              </PanelButton>
            )
          }
        />
        <DraftText
          label={t(locale, 'app.projectInfo.alias')}
          value={f.pseudonym}
          onChange={(pseudonym) => update({ pseudonym })}
        />
        <DraftText
          label={label('code')}
          value={f.code}
          placeholder={detail.nextCode ?? label('auto')}
          error={error === 'code' ? 'codeError' : undefined}
          onChange={(code) => {
            if (code === null && detail.id === null) {
              const fields = { ...f };
              delete fields.code;
              onChange({ ...data, fields });
            } else update({ code: code ?? '' });
          }}
        />
        <DraftChoice
          label={t(locale, 'app.projectInfo.gender')}
          value={other ? 'other' : f.gender}
          choices={['male', 'female', 'other', 'preferNotToSay', 'unknown']}
          onChange={(gender) => update({ gender: gender === 'other' ? '' : gender })}
        />
        {other && (
          <DraftText
            label={label('genderOther')}
            value={f.gender}
            onChange={(gender) => update({ gender: gender ?? '' })}
            error={error === 'genderOther' ? 'required' : undefined}
          />
        )}
        <DraftText
          label={label('birth')}
          value={f.birthYear != null ? String(f.birthYear).padStart(4, '0') : f.birthDate}
          onChange={(value) => {
            const year = value && /^\d{4}$/.test(value) ? Number(value) : null;
            update({ birthYear: year, birthDate: year === null ? value : null });
          }}
          error={error === 'birth' ? 'birthdayError' : undefined}
          placeholder={label('yearOrDay')}
        />
        <div className="dialog-field">
          <span className="dialog-field-label">{label('age')}</span>
          <output className="participant-age">{age || '—'}</output>
        </div>
      </div>
    </FormDisclosure>
  );
}

export function ParticipantFieldsBasic({
  children,
  ...props
}: FieldProps & { children: ReactNode }) {
  const locale = useLocale();
  const { data, onChange, error } = props;
  const f = data.fields;
  const label = (key: FieldLabel) => fieldLabel(locale, key);
  const update = (patch: Fields) => onChange({ ...data, fields: { ...f, ...patch } });
  function text(key: Extract<FieldLabel, keyof Fields>, multiline = false) {
    const value = f[key];
    return (
      <DraftText
        label={label(key)}
        value={typeof value === 'string' ? value : null}
        onChange={(next) => update({ [key]: next })}
        multiline={multiline}
        error={error === key ? 'required' : undefined}
      />
    );
  }
  const years = (key: 'residenceYears' | 'schoolYears') => (
    <DraftNumber
      label={label(key)}
      value={f[key]}
      onChange={(next) => update({ [key]: next })}
      error={error === key ? 'numberError' : undefined}
    />
  );
  return (
    <>
      <Basic {...props} />
      {children}
      <FormDisclosure
        title={label('region')}
        caption={[f.raisedIn, f.residence].filter(Boolean).join(' · ')}
      >
        <div className="form-grid">
          {text('origin')}
          {text('birthplace')}
          <DraftText
            label={label('raisedIn')}
            value={f.raisedIn}
            onChange={(raisedIn) => update({ raisedIn })}
            action={
              <PanelButton
                size="compact"
                variant="subtle"
                disabled={!f.birthplace}
                onClick={() => update({ raisedIn: f.birthplace ?? null })}
              >
                {label('copy')}
              </PanelButton>
            }
          />
          {text('residence')}
          {years('residenceYears')}
        </div>
      </FormDisclosure>
      <FormDisclosure
        title={label('social')}
        caption={[f.ethnicity, f.occupation].filter(Boolean).join(' · ')}
      >
        <div className="form-grid">
          {text('ethnicity')}
          {text('occupation')}
          <DraftChoice
            label={label('education')}
            value={f.education}
            choices={educationChoices}
            onChange={(education) => update({ education, educationOther: null })}
          />
          {f.education === 'other' && text('educationOther')}
          {years('schoolYears')}
          {text('communityRole')}
          {text('backgroundNote', true)}
        </div>
      </FormDisclosure>
    </>
  );
}

export function Contacts({ data, onChange }: FieldProps) {
  const locale = useLocale();
  return (
    <FormDisclosure title={fieldLabel(locale, 'contacts')} caption={data.fields.institution ?? ''}>
      <div className="participant-field-hint">{fieldLabel(locale, 'contactHint')}</div>
      <div className="form-grid">
        {(
          [
            'institution',
            'department',
            'position',
            'phone',
            'email',
            'otherContact',
            'address',
          ] as const
        ).map((key) => (
          <DraftText
            key={key}
            label={fieldLabel(locale, key)}
            value={data.fields[key]}
            onChange={(next) => onChange({ ...data, fields: { ...data.fields, [key]: next } })}
            multiline={key === 'address'}
          />
        ))}
      </div>
    </FormDisclosure>
  );
}
