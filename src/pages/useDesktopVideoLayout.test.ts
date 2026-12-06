import { describe, expect, it } from 'vitest';
import { videoSplitRatio } from './useDesktopVideoLayout';
describe('video split constraints', () => {
  it('keeps video/editor minima and gives identical width to either side', () => {
    for (const side of ['left', 'right'] as const) {
      expect(videoSplitRatio(side, 0, 1000)).toBe(0.22);
      expect(videoSplitRatio(side, 1, 1000)).toBe(0.64);
    }
    expect(videoSplitRatio('top', 0, 800)).toBe(0.2);
    expect(videoSplitRatio('top', 1, 800)).toBe(0.6);
    expect(videoSplitRatio('left', 0.36, 200)).toBe(0.5);
  });
});
