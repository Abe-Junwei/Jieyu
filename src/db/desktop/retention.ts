export function plusUtcDays(iso: string, days: number): string {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

export function earliestPurgeAt(retainUntil: string, reminderShownAt: string): string {
  const afterReminder = plusUtcDays(reminderShownAt, 7);
  return retainUntil > afterReminder ? retainUntil : afterReminder;
}
