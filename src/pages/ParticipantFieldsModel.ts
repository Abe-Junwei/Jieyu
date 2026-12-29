import { isParticipantYears } from '../desktop/participantYears';
import { participantBirthAge, validDate } from '../desktop/participantProfileRules';
import { normalizeDate } from '../components/ui/dateValue';
import type {
  ParticipantData,
  ParticipantDetail,
  ParticipantLanguage,
} from '../app/desktopProjectReadPageAccess';
import { t, tf, type Locale } from '../i18n';
import type { participantFieldZh } from '../i18n/dictionaries/participantFields';
import { validDesktopFields } from './desktopCustomFieldDraft';

export type FieldLabel =
  keyof typeof participantFieldZh extends `app.participantField.${infer Name}` ? Name : never;
export function fieldLabel(locale: Locale, key: FieldLabel) {
  return t(locale, `app.participantField.${key}`);
}
export type Fields = ParticipantData['fields'];
export interface FieldProps {
  data: ParticipantData;
  detail: ParticipantDetail;
  error: string | null;
  onChange: (next: ParticipantData) => void;
}
export const genderChoices = ['male', 'female', 'preferNotToSay', 'unknown'] as const;
export { educationChoices } from '../desktop/participantProfileRules';
export const consentChoices = ['granted', 'refused', 'withdrawn'] as const;
export function choiceLabel(
  locale: Locale,
  choices: readonly FieldLabel[],
  value: string | null | undefined,
) {
  const key = choices.find((item) => item === value);
  return key ? fieldLabel(locale, key) : (value ?? '');
}
export function participantGender(locale: Locale, fields: Fields) {
  return choiceLabel(locale, genderChoices, fields.gender);
}

// A save shortcut can submit while the date field still has focus.
function normalizedDates(input: Fields): Fields {
  const fields = { ...input };
  if (input.birthDate) {
    const value = normalizeDate(input.birthDate);
    if (input.birthYear == null && /^\d{4}$/.test(value)) {
      fields.birthYear = Number(value);
      fields.birthDate = null;
    } else fields.birthDate = value || null;
  }
  if (input.consentDate) fields.consentDate = normalizeDate(input.consentDate) || null;
  return fields;
}
export function participantAge(locale: Locale, fields: Fields, now = new Date()) {
  const age = participantBirthAge(fields, now);
  if (age === null) return '';
  return fields.birthYear != null
    ? tf(locale, 'app.participantField.approx', { age })
    : tf(locale, 'app.participantField.years', { age });
}

export const invalidYearCount = (value: number | null | undefined) =>
  value != null && !isParticipantYears(value);
export function validateParticipantFields(
  data: ParticipantData,
  detail: ParticipantDetail,
): string | null {
  const { languages } = data;
  const fields = normalizedDates(data.fields);
  if (
    (detail.id !== null && !fields.code?.trim()) ||
    (fields.code !== undefined && !fields.code.trim())
  )
    return 'code';
  if (fields.gender != null && !fields.gender.trim()) return 'genderOther';
  if (
    (fields.birthYear != null && fields.birthDate != null) ||
    ((fields.birthYear != null || fields.birthDate != null) && !participantAge('en-US', fields))
  )
    return 'birth';
  if (invalidYearCount(fields.residenceYears)) return 'residenceYears';
  if (fields.education === 'other' && !fields.educationOther?.trim()) return 'educationOther';
  if (invalidYearCount(fields.schoolYears)) return 'schoolYears';
  const seen = new Set<string>();
  for (const row of languages) {
    if (
      row.languageId === null
        ? !row.externalLabel?.trim()
        : seen.has(row.languageId) ||
          !detail.languages.some((option) => option.id === row.languageId)
    )
      return 'language-' + row.id;
    if (row.languageId !== null) seen.add(row.languageId);
    if (invalidYearCount(row.acquiredAge)) return 'acquisition-' + row.id;
  }
  if (fields.consentDate != null && !validDate(fields.consentDate)) return 'consentDate';
  if (!validDesktopFields(detail.definitions, data.fieldValues)) return 'custom';
  return null;
}

export function newLanguage(): ParticipantLanguage {
  return {
    id: globalThis.crypto.randomUUID(),
    languageId: null,
    externalLabel: null,
    relationship: null,
    fromChildhood: false,
    acquiredAge: null,
    proficiency: null,
    frequency: null,
    contexts: null,
    listening: null,
    speaking: null,
    reading: null,
    writing: null,
  };
}

export function normalizeParticipantFields(data: ParticipantData): ParticipantData {
  const fields: Fields = Object.fromEntries(
    Object.entries(normalizedDates(data.fields)).map(([key, value]) => [
      key,
      typeof value === 'string' && !value.trim() ? null : value,
    ]),
  );
  if (fields.notes) {
    fields.notes = Object.fromEntries(
      Object.entries(fields.notes).filter(([, text]) => text.trim()),
    );
    if (!Object.keys(fields.notes).length) fields.notes = null;
  }
  const languages = data.languages.map((row) => ({
    ...row,
    externalLabel: row.externalLabel?.trim() ? row.externalLabel : null,
    contexts: row.contexts?.trim() ? row.contexts : null,
  }));
  return { ...data, fields, languages };
}
