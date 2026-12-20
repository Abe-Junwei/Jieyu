// P04 isolation only. Compare fixed-width civil bounds without converting to UTC.
import assert from 'node:assert/strict';
function exact(x, keys) {
  assert(x && typeof x === 'object' && !Array.isArray(x));
  assert.deepEqual(Object.keys(x).sort(), keys.split(' ').sort());
}
function endpoint(x, last) {
  exact(x, 'date time');
  const { date, time } = x;
  if (time !== null) {
    assert.equal(typeof time, 'string');
    assert.match(time, /^(?:[01]\d|2[0-3])(?::[0-5]\d(?::[0-5]\d)?)?$/);
  }
  if (date === null) return null;
  exact(date, 'value precision');
  assert.equal(typeof date.value, 'string');
  assert.match(date.value, /^(?!0000)\d{4}(-(?:0[1-9]|1[0-2])(-(?:0[1-9]|[12]\d|3[01]))?)?$/);
  const parts = date.value.split('-');
  assert.equal(date.precision, ['year', 'month', 'day'][parts.length - 1]);
  const [y, m = last ? '12' : '01'] = parts;
  const year = Number(y);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const max = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(m) - 1];
  const d = parts[2] ?? (last ? String(max) : '01');
  assert(Number(d) <= max);
  const clock = time?.split(':') ?? [];
  const bound = last ? ['23', '59', '59'] : ['00', '00', '00'];
  return y + m + d + clock.concat(bound.slice(clock.length)).join('');
}
export function capture(x, read = false) {
  exact(x, 'start end estimated timeZone');
  assert.equal(typeof x.estimated, 'boolean');
  const start = endpoint(x.start, false),
    end = x.end === null ? null : endpoint(x.end, true);
  if (start && end) assert(start <= end);
  const zone = x.timeZone;
  let unresolved = false;
  if (zone !== null) {
    assert.equal(typeof zone, 'string');
    if (/^[+-]/.test(zone)) {
      assert.match(zone, /^[+-](?:[01]\d|2[0-3]):[0-5]\d$/);
      assert.notEqual(zone, '-00:00');
    } else {
      assert.match(zone, /^[A-Za-z_][A-Za-z_0-9+-]*(\/[A-Za-z_][A-Za-z_0-9+-]*)*$/);
      try {
        new Intl.DateTimeFormat('en', { timeZone: zone });
      } catch {
        assert(read);
        unresolved = true;
      }
    }
  }
  const point = (p) => ({
    date: p.date && { value: p.date.value, precision: p.date.precision },
    time: p.time,
  });
  const empty = !x.start.date && !x.start.time && !x.end && !x.estimated && !zone;
  return {
    raw: empty
      ? null
      : JSON.stringify({
          start: point(x.start),
          end: x.end && point(x.end),
          estimated: x.estimated,
          timeZone: zone,
        }),
    unresolved,
  };
}
export function checkStored(raw) {
  if (raw !== null) assert.equal(capture(JSON.parse(raw), true).raw, raw);
}
export function probeCapture() {
  let count = 0;
  const check = (input, verify) => {
    try {
      verify();
      console.log('P04 pass', ++count, JSON.stringify(input));
    } catch (error) {
      console.error('P04 failed', JSON.stringify(input));
      throw error;
    }
  };
  const roundTrip = (x) =>
    check(x, () => {
      const raw = capture(x).raw;
      assert.equal(raw, JSON.stringify(x));
      checkStored(raw);
    });
  const reject = (x) => check(x, () => assert.throws(() => capture(x)));
  const point = (value, time = null) => ({
    date: value
      ? { value, precision: ['year', 'month', 'day'][value.split('-').length - 1] }
      : null,
    time,
  });
  const sample = (start, end = null, timeZone = null) => ({
    start,
    end,
    estimated: false,
    timeZone,
  });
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
  check(unknown, () =>
    assert.deepEqual(capture(unknown, true), { raw: JSON.stringify(unknown), unresolved: true }),
  );
  const invalid = sample(p, null, '../Invalid zone');
  check(invalid, () => assert.throws(() => capture(invalid, true)));
  const blank = point(null);
  check(sample(blank), () => assert.equal(capture(sample(blank)).raw, null));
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
  const raw = capture(x).raw;
  for (const bad of [
    ' ' + raw,
    raw.replace('"estimated":', '"estimated":false,"estimated":'),
    JSON.stringify(sample(blank)),
  ])
    check(bad, () => assert.throws(() => checkStored(bad)));
  console.log(
    'P04 civil dates, ranges, canonical JSON and zones OK',
    count,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    process.versions.icu,
    process.versions.tz,
  );
}
