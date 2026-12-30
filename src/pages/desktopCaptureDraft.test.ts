import { expect, it } from 'vitest';
import { captureDraft, parseCapture } from './desktopCaptureDraft';

it('keeps partial precision and zero coordinates without submitting hidden fields', () => {
  const draft = {
    ...captureDraft(null),
    startDate: '1985-06',
    latitude: '0',
    longitude: '0',
  };
  expect(parseCapture(draft)).toEqual({
    patch: {
      capturePeriod: {
        startDate: { value: '1985-06', precision: 'month' },
        range: false,
        endDate: null,
      },
      locationText: null,
      coordinates: { latitude: 0, longitude: 0 },
    },
  });
  expect(parseCapture({ ...draft, startDate: '1900-02-29' })).toEqual({
    field: 'startDate',
    error: 'invalidDate',
  });
  expect(parseCapture({ ...draft, range: true, endDate: '1984' })).toEqual({
    field: 'endDate',
    error: 'reversed',
  });
});

it('keeps tiny coordinates editable when only the place changes after reopening', () => {
  const coordinates = { latitude: 1e-7, longitude: -5.123456789123456e-7 };
  const draft = captureDraft({ id: 'a', capturePeriod: null, locationText: 'A', coordinates });
  expect(draft.latitude).toBe('0.0000001');
  expect(draft.longitude).toBe('-0.0000005123456789123456');
  expect(parseCapture({ ...draft, locationText: 'B' })).toMatchObject({
    patch: { locationText: 'B', coordinates },
  });
  expect(parseCapture({ ...draft, latitude: '1e-7' })).toEqual({
    field: 'latitude',
    error: 'invalidPair',
  });
});

it.each([
  ['2024', '2024', 'year'],
  ['2024年', '2024', 'year'],
  ['2024年2月', '2024-02', 'month'],
  ['2024年2月9日', '2024-02-09', 'day'],
  ['2024/2/9', '2024-02-09', 'day'],
  ['2024.2.9', '2024-02-09', 'day'],
  ['2024-2', '2024-02', 'month'],
  ['2024-2-9', '2024-02-09', 'day'],
  ['2024-2-29', '2024-02-29', 'day'],
])(
  'normalizes both endpoints for %s without altering precision',
  (value, normalized, precision) => {
    const draft = { ...captureDraft(null), startDate: value!, endDate: value!, range: true };
    const date = { value: normalized, precision };
    expect(parseCapture(draft)).toMatchObject({
      patch: { capturePeriod: { startDate: date, endDate: date } },
    });
  },
);
it.each([
  ['2024/02-03', 'dateFormat'],
  ['2024-06-01 12:00', 'dateFormat'],
  ['2-9', 'dateFormat'],
  ['2024-', 'dateFormat'],
  ['0000', 'invalidDate'],
  ['2024-0', 'invalidMonth'],
  ['1987年13月', 'invalidMonth'],
  ['1987/13/1', 'invalidMonth'],
  ['2024-2-0', 'invalidDate'],
  ['2023-2-29', 'invalidDate'],
  ['2024-2-30', 'invalidDate'],
])('distinguishes invalid date %s', (value, error) => {
  expect(parseCapture({ ...captureDraft(null), startDate: value! })).toEqual({
    field: 'startDate',
    error,
  });
});
