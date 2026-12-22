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
const base = { end: null, estimated: false, timeZone: null };
export function parseCaptureDate(
  raw: string,
): { date: CaptureDate | null } | { error: 'invalidDate' | 'dateFormat' } {
  const value = raw.trim();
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
export function formatCaptureDate(raw: string) {
  const parsed = parseCaptureDate(raw);
  return 'date' in parsed ? (parsed.date?.value ?? '') : raw;
}
export function parseCoordinates(
  d: Pick<CaptureDraft, 'latitude' | 'longitude'>,
):
  | { coordinates: { latitude: number; longitude: number } | null }
  | { field: 'latitude' | 'longitude'; error: 'invalidPair' } {
  const decimal = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
  const latitude = d.latitude.trim(),
    longitude = d.longitude.trim();
  if (!latitude && !longitude) return { coordinates: null };
  if (!decimal.test(latitude) || Math.abs(Number(latitude)) > 90)
    return { field: 'latitude', error: 'invalidPair' } as const;
  if (!decimal.test(longitude) || Math.abs(Number(longitude)) > 180)
    return { field: 'longitude', error: 'invalidPair' } as const;
  return { coordinates: { latitude: Number(latitude), longitude: Number(longitude) } };
}
export function parseCapture(d: CaptureDraft) {
  const first = parseCaptureDate(d.startDate);
  if ('error' in first) return { field: 'startDate', error: first.error } as const;
  const last = parseCaptureDate(d.range ? d.endDate : '');
  if ('error' in last) return { field: 'endDate', error: last.error } as const;
  const start = { date: first.date, time: d.startTime || null };
  const end = d.range ? { date: last.date, time: d.endTime || null } : null;
  for (const side of ['start', 'end'] as const) {
    const point = side === 'start' ? start : end;
    if (!point) continue;
    try {
      capturePeriod({ ...base, start: point });
    } catch {
      return { field: side === 'start' ? 'startTime' : 'endTime', error: 'invalidTime' } as const;
    }
  }
  try {
    capturePeriod({ ...base, start, end });
  } catch {
    return { field: 'endDate', error: 'reversed' } as const;
  }
  const coords = parseCoordinates(d);
  if ('error' in coords) return coords;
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
      coordinates: coords.coordinates,
    },
  };
}
