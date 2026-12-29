import { capturePeriod, type AssetSnapshot } from '../app/desktopProjectReadPageAccess';

import { parseCaptureDate } from '../components/ui/dateValue';
export { parseCaptureDate } from '../components/ui/dateValue';
// The editor accepts decimal notation only. Preserve round-trip precision even below 1e-6.
const coordinateFormat = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  maximumSignificantDigits: 17,
});

export function captureDraft(value: AssetSnapshot['capture']) {
  const period = value?.capturePeriod;
  return {
    startDate: period?.start.date?.value ?? '',
    endDate: period?.end?.date?.value ?? '',
    range: period?.end != null,
    locationText: value?.locationText ?? '',
    latitude: value?.coordinates ? coordinateFormat.format(value.coordinates.latitude) : '',
    longitude: value?.coordinates ? coordinateFormat.format(value.coordinates.longitude) : '',
  };
}
export type CaptureDraft = ReturnType<typeof captureDraft>;
const base = { end: null, estimated: false, timeZone: null };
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
  const start = { date: first.date, time: null };
  const end = d.range ? { date: last.date, time: null } : null;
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
        range: d.range,
        endDate: end?.date ?? null,
      },
      locationText: d.locationText.trim() ? d.locationText : null,
      coordinates: coords.coordinates,
    },
  };
}
