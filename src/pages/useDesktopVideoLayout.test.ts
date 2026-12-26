import { describe, expect, it } from 'vitest';
import { videoSplitRatio } from './useDesktopVideoLayout';
describe('video split constraints', () => {
  it('reserves the editor minimum even when it needs more than half the usable space', () => {
    for (const side of ['left', 'right'] as const) {
      expect(videoSplitRatio(side, 1, 600) * 600).toBeCloseTo(240);
      expect(videoSplitRatio(side, 1, 580) * 580).toBeCloseTo(220);
    }
    expect(videoSplitRatio('top', 0.42, 500) * 500).toBeCloseTo(180);
    expect(videoSplitRatio('top', 1, 480) * 480).toBeCloseTo(160);
  });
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
