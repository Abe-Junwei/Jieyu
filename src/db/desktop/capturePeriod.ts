/** Civil time, never an instant. Bounds are for comparisons only (ADR-0178, P04). */
export type CaptureDate = { value: string; precision: 'year' | 'month' | 'day' };
type Point = { date: CaptureDate | null; time: string | null };
export type CapturePeriod = {
  start: Point;
  end: Point | null;
  estimated: boolean;
  timeZone: string | null;
};

export class CaptureDateError extends Error {}

function exact(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  )
    throw new Error('invalid capture shape');
}

function endpoint(value: unknown, last: boolean): { point: Point; bound: string | null } {
  exact(value, ['date', 'time']);
  const { date, time } = value;
  if (
    time !== null &&
    (typeof time !== 'string' || !/^(?:[01]\d|2[0-3])(?::[0-5]\d(?::[0-5]\d)?)?$/.test(time))
  )
    throw new Error('invalid capture time');
  if (date === null) return { point: { date: null, time }, bound: null };
  exact(date, ['value', 'precision']);
  if (
    typeof date.value !== 'string' ||
    !/^(?!0000)\d{4}(-(?:0[1-9]|1[0-2])(-(?:0[1-9]|[12]\d|3[01]))?)?$/.test(date.value)
  )
    throw new CaptureDateError('invalid capture date');
  const parts = date.value.split('-');
  const precision = (['year', 'month', 'day'] as const)[parts.length - 1]!;
  if (date.precision !== precision) throw new CaptureDateError('invalid capture precision');
  const [y, m = last ? '12' : '01'] = parts;
  const year = Number(y);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const max = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(m) - 1]!;
  const d = parts[2] ?? (last ? String(max) : '01');
  if (Number(d) > max) throw new CaptureDateError('invalid capture day');
  const clock = time?.split(':') ?? [];
  const bound = last ? ['23', '59', '59'] : ['00', '00', '00'];
  return {
    point: { date: { value: date.value, precision }, time },
    bound: y + m + d + clock.concat(bound.slice(clock.length)).join(''),
  };
}

export function capturePeriod(value: unknown, allowUnknownZone = false): CapturePeriod | null {
  exact(value, ['start', 'end', 'estimated', 'timeZone']);
  const start = endpoint(value.start, false),
    end = value.end === null ? null : endpoint(value.end, true);
  if (start.bound !== null && end?.bound != null && start.bound > end.bound)
    throw new CaptureDateError('capture range is reversed');
  const { estimated, timeZone } = value;
  if (typeof estimated !== 'boolean') throw new Error('invalid capture estimate');
  if (timeZone !== null) {
    if (typeof timeZone !== 'string') throw new Error('invalid time zone');
    if (/^[+-]/.test(timeZone)) {
      if (!/^[+-](?:[01]\d|2[0-3]):[0-5]\d$/.test(timeZone) || timeZone === '-00:00')
        throw new Error('invalid time zone offset');
    } else {
      if (!/^[A-Za-z_][A-Za-z_0-9+-]*(\/[A-Za-z_][A-Za-z_0-9+-]*)*$/.test(timeZone))
        throw new Error('invalid time zone');
      if (!allowUnknownZone) new Intl.DateTimeFormat('en', { timeZone });
    }
  }
  if (!start.point.date && start.point.time === null && !end && !estimated && timeZone === null)
    return null;
  return { start: start.point, end: end?.point ?? null, estimated, timeZone };
}

export function readCapturePeriod(raw: string | null) {
  if (raw === null) return null;
  const value = capturePeriod(JSON.parse(raw), true);
  if (!value || JSON.stringify(value) !== raw) throw new Error('noncanonical capture period');
  return value;
}
