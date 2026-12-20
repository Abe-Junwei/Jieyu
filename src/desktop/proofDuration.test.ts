import { expect, it } from 'vitest';
import { proofDurationMs } from './proofDuration';

it('matches the saved proof boundary even when multiplication rounds either way', () => {
  expect(proofDurationMs(0.11699999999999999)).toBe(116);
  expect(proofDurationMs(0.117)).toBe(117);
  expect(proofDurationMs(1.00099)).toBe(1000);
  expect(proofDurationMs(1.001)).toBe(1001);
});
