import {
  capturePeriod,
  type CaptureDate,
  type AssetSnapshot,
} from '../app/desktopProjectReadPageAccess';

// The editor accepts decimal notation only. Preserve round-trip precision even below 1e-6.
const coordinateFormat = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  maximumSignificantDigits: 17,
});

export function captureDraft(value: AssetSnapshot['capture']) {
  const period = value?.capturePeriod;
  return {
    startDate: period?.start.date?.value ?? '',
    startTime: period?.start.time ?? '',
    endDate: period?.end?.date?.value ?? '',
    endTime: period?.end?.time ?? '',
    range: period?.end != null,
    locationText: value?.locationText ?? '',
    latitude: value?.coordinates ? coordinateFormat.format(value.coordinates.latitude) : '',
    longitude: value?.coordinates ? coordinateFormat.format(value.coordinates.longitude) : '',
  };
}
export type CaptureDraft = ReturnType<typeof captureDraft>;
type Field = Exclude<keyof CaptureDraft, 'range'>;
type Failure = { field: Field; error: 'invalidPair' | 'invalidDate' | 'invalidTime' | 'reversed' };
function date(value: string): CaptureDate | null {
  if (!value) return null;
  return { value, precision: value.length === 4 ? 'year' : value.length === 7 ? 'month' : 'day' };
}
export function parseCapture(d: CaptureDraft) {
  const start = { date: date(d.startDate), time: d.startTime || null };
  const end = d.range ? { date: date(d.endDate), time: d.endTime || null } : null;
  const base = { end: null, estimated: false, timeZone: null };
  const invalid = (field: Field, error: Failure['error']) => ({ field, error }) as const;
  for (const side of ['start', 'end'] as const) {
    const point = side === 'start' ? start : end;
    if (!point) continue;
    try {
      capturePeriod({ ...base, start: point });
    } catch {
      try {
        capturePeriod({ ...base, start: { ...point, time: null } });
      } catch {
        return invalid(side === 'start' ? 'startDate' : 'endDate', 'invalidDate');
      }
      return invalid(side === 'start' ? 'startTime' : 'endTime', 'invalidTime');
    }
  }
  try {
    capturePeriod({ ...base, start, end });
  } catch {
    return invalid('endDate', 'reversed');
  }
  const decimal = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
  const latitude = Number(d.latitude),
    longitude = Number(d.longitude);
  if (d.latitude || d.longitude) {
    if (!decimal.test(d.latitude) || Math.abs(latitude) > 90)
      return invalid('latitude', 'invalidPair');
    if (!decimal.test(d.longitude) || Math.abs(longitude) > 180)
      return invalid('longitude', 'invalidPair');
  }
  return {
    patch: {
      capturePeriod: {
        startDate: start.date,
        startTime: start.time,
        range: d.range,
        endDate: end?.date ?? null,
        endTime: end?.time ?? null,
      },
      locationText: d.locationText.trim() ? d.locationText : null,
      coordinates: d.latitude ? { latitude, longitude } : null,
    },
  };
}
