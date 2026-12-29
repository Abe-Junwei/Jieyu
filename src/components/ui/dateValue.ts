import { capturePeriod, type CaptureDate } from '../../app/desktopProjectReadPageAccess';

const base = { end: null, estimated: false, timeZone: null };
export function parseCaptureDate(
  raw: string,
): { date: CaptureDate | null } | { error: 'invalidDate' | 'dateFormat' } {
  let value = raw.trim();
  if (/^\d{4}年(?:\d{1,2}月(?:\d{1,2}日)?)?$/.test(value))
    value = value.replace(/[年月日]/g, '-').replace(/-$/, '');
  if (/^\d{4}([./])\d{1,2}(?:\1\d{1,2})?$/.test(value)) value = value.replace(/[./]/g, '-');
  if (!value) return { date: null };
  if (!/^\d{4}(?:-\d{1,2}(?:-\d{1,2})?)?$/.test(value)) return { error: 'dateFormat' };
  const parts = value.split('-');
  const date: CaptureDate = {
    value: parts.map((part) => part.padStart(2, '0')).join('-'),
    precision: parts.length === 1 ? 'year' : parts.length === 2 ? 'month' : 'day',
  };
  try {
    capturePeriod({ ...base, start: { date, time: null } });
    return { date };
  } catch {
    return { error: 'invalidDate' };
  }
}
export function normalizeDate(raw: string) {
  const parsed = parseCaptureDate(raw);
  return 'date' in parsed ? (parsed.date?.value ?? '') : raw;
}
