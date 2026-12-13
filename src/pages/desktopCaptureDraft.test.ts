import { expect, it } from 'vitest';
import { captureDraft, parseCapture } from './desktopCaptureDraft';

it('keeps partial precision and zero coordinates without submitting hidden fields', () => {
  const draft = {
    ...captureDraft(null),
    startDate: '1985-06',
    startTime: '09',
    latitude: '0',
    longitude: '0',
  };
  expect(parseCapture(draft)).toEqual({
    patch: {
      capturePeriod: {
        startDate: { value: '1985-06', precision: 'month' },
        startTime: '09',
        range: false,
        endDate: null,
        endTime: null,
      },
      locationText: null,
      coordinates: { latitude: 0, longitude: 0 },
    },
  });
  expect(parseCapture({ ...draft, startDate: '1900-02-29' })).toEqual({
    field: 'startDate',
    error: 'invalidDate',
  });
  expect(parseCapture({ ...draft, range: true, endTime: '24:00' })).toEqual({
    field: 'endTime',
    error: 'invalidTime',
  });
});
