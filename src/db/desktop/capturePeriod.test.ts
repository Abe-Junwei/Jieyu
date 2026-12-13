import { expect, it } from 'vitest';
import { capturePeriod, readCapturePeriod } from './capturePeriod';

const point = (date: string | null, time: unknown = null) => ({
  date:
    date !== null
      ? { value: date, precision: ['year', 'month', 'day'][date.split('-').length - 1] }
      : null,
  time,
});
const sample = (start: unknown, end: unknown = null, timeZone: string | null = null) => ({
  start,
  end,
  estimated: false,
  timeZone,
});
const roundTrip = (x: unknown) => {
  const raw = JSON.stringify(capturePeriod(x));
  expect(raw).toBe(JSON.stringify(x));
  expect(readCapturePeriod(raw)).toEqual(x);
};
const reject = (x: unknown) => expect(() => capturePeriod(x)).toThrow();
it('preserves partial dates and times without padding or DST conversion', () => {
  for (const date of ['0001', '0099-12-31', '1985', '1985-06', '2000-02-29', '9999-12-31'])
    for (const time of [null, '03', '03:05', '03:05:07']) {
      const x = sample(point(date, time));
      roundTrip(x);
    }
  for (const d of [
    '26',
    '10000',
    '0000',
    '1900-02-29',
    '1985-13',
    '2024-04-31',
    '2024-00',
    '2024-02-00',
  ])
    reject(sample(point(d)));
  for (const t of ['24', '24:00', '12:60', '12:01:60', '3', '12:', '12:01:1', 3])
    reject(sample(point(null, t)));
  for (const t of ['00', '23', '12:30', '23:59:59']) roundTrip(sample(point(null, t)));
  roundTrip(sample(point('2026-03-08', '02:30'), null, 'America/New_York'));
  const p = point('2024-11-03', '01:30');
  for (const z of [
    '+00:00',
    '+08:00',
    '-05:30',
    '+23:59',
    '-23:59',
    'America/New_York',
    'Asia/Shanghai',
    'Pacific/Chatham',
    'UTC',
  ])
    roundTrip(sample(p, null, z));
  for (const z of ['-00:00', '+24:00', '+01:60', 'Example/Unknown', '../test', ''])
    reject(sample(p, null, z));
  const unknown = sample(p, null, 'Example/Unknown');
  expect(readCapturePeriod(JSON.stringify(unknown))).toEqual(unknown);
  expect(() => readCapturePeriod(JSON.stringify(sample(p, null, '../Invalid zone')))).toThrow();
  const blank = point(null);
  expect(capturePeriod(sample(blank))).toBeNull();
  roundTrip(sample(blank, blank));
  for (const x of [
    sample(point(null, '23'), point(null, '01')),
    sample(p, blank),
    sample(point('0001', '12'), point('0001-01-02', '01')),
    sample(point('2024-02-29', '23:59:59'), point('2024-02')),
  ])
    roundTrip(x);
  const x = sample(p);
  for (const bad of [
    sample(point('0001', '12'), point('0001-01-01', '01')),
    sample(point('2025'), point('2024')),
    { ...x, estimated: 1 },
    { ...x, extra: 1 },
    { ...x, start: {} },
    { ...x, start: { date: { value: '1985', precision: 'day' }, time: null } },
  ])
    reject(bad);
  const raw = JSON.stringify(x);
  for (const bad of [
    ' ' + raw,
    raw.replace('"estimated":', '"estimated":false,"estimated":'),
    JSON.stringify(sample(blank)),
  ])
    expect(() => readCapturePeriod(bad)).toThrow();
});
