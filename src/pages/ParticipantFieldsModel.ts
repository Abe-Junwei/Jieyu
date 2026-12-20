import { isParticipantYears } from '../desktop/participantYears';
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
export const educationChoices = [
  'none',
  'preschool',
  'primary',
  'lowerSecondary',
  'upperSecondary',
  'vocational',
  'associate',
  'bachelor',
  'master',
  'doctorate',
  'other',
  'unknown',
] as const;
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

function validDate(raw: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw.startsWith('0000')) return false;
  const time = Date.parse(raw + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === raw;
}
export function participantAge(locale: Locale, fields: Fields, now = new Date()) {
  const year = fields.birthYear;
  if (year != null) {
    if (!Number.isSafeInteger(year) || year < 1 || year > now.getFullYear()) return '';
    return tf(locale, 'app.participantField.approx', { age: now.getFullYear() - year });
  }
  const date = fields.birthDate;
  if (!date || !validDate(date)) return '';
  const month = Number(date.slice(5, 7)) - 1,
    day = Number(date.slice(8));
  const birthdayReached =
    now.getMonth() > month || (now.getMonth() === month && now.getDate() >= day);
  const age = now.getFullYear() - Number(date.slice(0, 4)) - (birthdayReached ? 0 : 1);
  return age < 0 ? '' : tf(locale, 'app.participantField.years', { age });
}

export const invalidYearCount = (value: number | null | undefined) =>
  value != null && !isParticipantYears(value);
export function validateParticipantFields(
  data: ParticipantData,
  detail: ParticipantDetail,
): string | null {
  const { fields, languages } = data;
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
    Object.entries(data.fields).map(([key, value]) => [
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
