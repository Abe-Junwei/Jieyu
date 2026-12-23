import { describe, expect, it } from 'vitest';
import { countToastGraphemes, toastDismissDelayMs } from './toastDuration';

describe('toastDismissDelayMs', () => {
  it('uses 2500ms for a single ordinary grapheme and adds 60ms each extra', () => {
    expect(toastDismissDelayMs('A', false)).toBe(2500);
    expect(toastDismissDelayMs('auto', false)).toBe(2680);
  });

  it('clamps ordinary toasts to 2.5–6s and error or action toasts to 4–6s', () => {
    expect(toastDismissDelayMs('error', true)).toBe(4000);
    expect(toastDismissDelayMs('x'.repeat(80), false)).toBe(6000);
    expect(toastDismissDelayMs('x'.repeat(80), true)).toBe(6000);
  });

  it('counts graphemes rather than UTF-16 units', () => {
    expect(countToastGraphemes('木雅')).toBe(2);
    expect(toastDismissDelayMs('木雅', false)).toBe(2560);
    expect(countToastGraphemes('e\u0301')).toBe(1);
    expect(countToastGraphemes('👨‍👩‍👧‍👦')).toBe(1);
    expect(toastDismissDelayMs('e\u0301', false)).toBe(2500);
    expect(toastDismissDelayMs('👨‍👩‍👧‍👦', true)).toBe(4000);
  });

  it.each([
    [1, 2500, 4000],
    [10, 3040, 4000],
    [20, 3640, 4000],
    [30, 4240, 4240],
    [40, 4840, 4840],
    [50, 5440, 5440],
    [60, 6000, 6000],
  ] as const)('maps %i graphemes to ordinary %i ms and error %i ms', (count, ordinary, error) => {
    const text = '字'.repeat(count);
    expect(countToastGraphemes(text)).toBe(count);
    expect(toastDismissDelayMs(text, false)).toBe(ordinary);
    expect(toastDismissDelayMs(text, true)).toBe(error);
  });
});
