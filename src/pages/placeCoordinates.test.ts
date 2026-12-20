import { describe, expect, it } from 'vitest';
import { coordinate, parseDms, parts } from './placeCoordinates';

describe('distribution coordinates', () => {
  it('rounds through minutes, pads seconds and shows hemispheres', () => {
    expect(coordinate(-24.584336, 'latitude')).toBe('24° 35′ 03.61″ S');
    expect(coordinate(-179.99999999, 'longitude')).toBe('180° 00′ 00.00″ W');
    expect(coordinate(-0, 'latitude')).toBe('0° 00′ 00.00″ S');
  });
  it('keeps original precision when reversing direction or restoring the same digits', () => {
    const original = 24.56328716;
    const fields = parts(original, 'latitude');
    fields[3] = 'S';
    expect(parseDms(fields, 'latitude', original)).toBe(-original);
    fields[3] = 'N';
    expect(parseDms(fields, 'latitude', original)).toBe(original);
    fields[2] = '48.00';
    expect(parseDms(fields, 'latitude', original)).toBeCloseTo(24.56333333);
  });
  it('distinguishes blank, invalid and valid coordinates', () => {
    expect(parseDms(['', '', '', 'N'], 'latitude')).toBeNull();
    expect(parseDms(['28', '12', '', 'S'], 'latitude')).toBe(-28.2);
    expect(parseDms(['180', '', '', 'W'], 'longitude')).toBe(-180);
    for (const [d, m, s] of [
      ['91', '', ''],
      ['90', '0', '0.01'],
      ['', '12', ''],
      ['28', '123', ''],
      ['28', '60', ''],
      ['28', '0', '60'],
      ['28', '00', '12.345'],
    ] as const)
      expect(parseDms([d, m, s, 'N'], 'latitude')).toBeUndefined();
  });
});
