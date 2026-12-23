import { expect, it } from 'vitest';
import { densityBins, densityProjection, nearby } from './desktopDensity';
const all = { start: 0, end: 501 };
const units = Array.from({ length: 5000 }, (_, i) => ({
  id: String(i),
  startTime: i / 10,
  endTime: i / 10 + 0.095,
}));
it('groups a whole recording by projection and keeps long segments and gaps independent', () => {
  const whole = densityProjection(units, 1.6, all);
  expect(whole.bands).toHaveLength(1);
  expect(whole.hidden.size).toBe(5000);
  expect(nearby(whole.bands[0]!, 250, 1.6).map((u) => u.id)).toContain('2500');
  expect(densityProjection(units, 2000, all).hidden.size).toBe(0);
  expect(densityProjection(units, 1.6).hidden.size).toBe(0);
  const mixed = densityProjection(
    [...units.slice(0, 3), { id: 'long', startTime: 0.3, endTime: 15 }, ...units.slice(200, 202)],
    10,
    all,
  );
  expect(mixed.bands.map((b) => b.items.length)).toEqual([3, 2]);
  expect(mixed.hidden.has('long')).toBe(false);
});
it('deduplicates associated text, respects exact bin boundaries and leaves empty bins blank', () => {
  const span = { id: 'a', startTime: 0, endTime: 1 };
  expect(Array.from(densityBins([span, span, { ...span, id: 'b', endTime: 2 }], 4, 0, 3))).toEqual([
    2, 1, 0,
  ]);
});
