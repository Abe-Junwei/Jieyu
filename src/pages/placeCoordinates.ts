export type Axis = 'latitude' | 'longitude';
export type Dms = [string, string, string, string];
export const directions = { latitude: ['N', 'S'], longitude: ['E', 'W'] } as const;
export function parts(value: number | null, axis: Axis): Dms {
  const [positive, negative] = directions[axis];
  if (value === null) return ['', '', '', positive];
  // Round once before splitting so 59.995 seconds carries through minutes and degrees.
  const ticks = Math.round(Math.abs(value) * 360000);
  return [
    String(Math.floor(ticks / 360000)),
    String(Math.floor(ticks / 6000) % 60).padStart(2, '0'),
    ((ticks % 6000) / 100).toFixed(2).padStart(5, '0'),
    value < 0 || Object.is(value, -0) ? negative : positive,
  ];
}
export function coordinate(value: number, axis: Axis) {
  const [d, m, s, h] = parts(value, axis);
  return d + '° ' + m + '′ ' + s + '″ ' + h;
}
export function parseDms([d, m, s, h]: Dms, axis: Axis, origin?: number | null) {
  if (!d && !m && !s) return null;
  const limit = axis === 'latitude' ? 90 : 180;
  if (
    !/^\d{1,3}$/.test(d) ||
    Number(d) > limit ||
    !/^\d{0,2}$/.test(m) ||
    Number(m) >= 60 ||
    !/^(?:\d{1,2}(?:\.\d{1,2})?)?$/.test(s) ||
    Number(s) >= 60 ||
    (Number(d) === limit && (Number(m) || Number(s)))
  )
    return undefined;
  const sign = h === directions[axis][1] ? -1 : 1;
  if (origin != null) {
    const base = parts(origin, axis);
    if ([d, m, s].every((field, i) => Number(field) === Number(base[i])))
      return sign * Math.abs(origin);
  }
  return (sign * (Number(d) * 360000 + Number(m) * 6000 + Math.round(Number(s) * 100))) / 360000;
}
