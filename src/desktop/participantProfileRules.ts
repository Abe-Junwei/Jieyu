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

export function validDate(raw: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw.startsWith('0000')) return false;
  const time = Date.parse(raw + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === raw;
}
export function participantBirthAge(
  fields: { birthYear?: number | null; birthDate?: string | null },
  now = new Date(),
): number | null {
  if (fields.birthYear != null && fields.birthDate != null) return null;
  const year = fields.birthYear;
  if (year != null) {
    if (!Number.isSafeInteger(year) || year < 1 || year > now.getFullYear()) return null;
    return now.getFullYear() - year;
  }
  const date = fields.birthDate;
  if (date == null || !validDate(date)) return null;
  const month = Number(date.slice(5, 7)) - 1,
    day = Number(date.slice(8));
  const birthdayReached =
    now.getMonth() > month || (now.getMonth() === month && now.getDate() >= day);
  const age = now.getFullYear() - Number(date.slice(0, 4)) - (birthdayReached ? 0 : 1);
  return age < 0 ? null : age;
}
