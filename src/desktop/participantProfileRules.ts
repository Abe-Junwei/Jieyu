export const relationships = ['native', 'second', 'heritage', 'other'] as const;
export const proficiency = [
  'noProficiency',
  'beginner',
  'intermediate',
  'advanced',
  'fluent',
  'unknown',
  'inapplicable',
] as const;
export const frequency = ['daily', 'weekly', 'occasionally', 'rarely', 'never', 'unknown'] as const;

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

/** Stored civil dates retain the precision supplied by the speaker. */
export function validParticipantDate(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !/^(?!0000)\d{4}(-(0[1-9]|1[0-2])(-\d{2})?)?$/.test(raw))
    return false;
  if (raw.length !== 10) return true;
  const time = Date.parse(raw + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === raw;
}

export function participantBirthAge(
  fields: { birthDate?: string | null },
  now = new Date(),
): number | null {
  const date = fields.birthDate;
  if (!validParticipantDate(date)) return null;
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8));
  const currentMonth = now.getMonth() + 1;
  const years = now.getFullYear() - year;
  // Compare only known components. The UI marks partial ages as approximate.
  const pending =
    (date.length >= 7 && month > currentMonth) ||
    (date.length === 10 && month === currentMonth && day > now.getDate());
  const age = years - (pending ? 1 : 0);
  return age < 0 ? null : age;
}

// A date saved yesterday on another clock must still round-trip today.
// Only a new or changed birthday is compared to the local calendar.
export function validBirthInput(value: string | null | undefined, saved?: string | null) {
  if (value == null) return true;
  return value === saved
    ? validParticipantDate(value)
    : participantBirthAge({ birthDate: value }) !== null;
}
