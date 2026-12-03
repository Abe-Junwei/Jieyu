import { describe, expect, it } from 'vitest';
import { playbackFollowScrollTarget } from './timelinePlaybackFollow';

const base = { time: 20, pxPerSec: 100, width: 1000, scrollLeft: 1500, maxScroll: 9000 };
describe('playback follow geometry', () => {
  it('centers, pages in both directions, and preserves off', () => {
    expect(playbackFollowScrollTarget({ ...base, mode: 'center', time: 30 })).toBe(2500);
    expect(playbackFollowScrollTarget({ ...base, mode: 'off', time: 30 })).toBe(1500);
    expect(playbackFollowScrollTarget({ ...base, mode: 'page' })).toBe(1500);
    expect(playbackFollowScrollTarget({ ...base, mode: 'page', time: 24 })).toBe(2250);
    expect(playbackFollowScrollTarget({ ...base, mode: 'page', time: 5 })).toBe(0);
    expect(playbackFollowScrollTarget({ ...base, mode: 'page', time: 16 })).toBe(750);
    expect(playbackFollowScrollTarget({ ...base, mode: 'page', time: 23.5 })).toBe(1500);
    expect(playbackFollowScrollTarget({ ...base, mode: 'page', time: 16.5 })).toBe(1500);
    expect(playbackFollowScrollTarget({ ...base, mode: 'page', time: 60 })).toBe(5850);
  });
  it('clamps start, end, fit-all and invalid clocks', () => {
    expect(playbackFollowScrollTarget({ ...base, mode: 'center', time: 0 })).toBe(0);
    expect(playbackFollowScrollTarget({ ...base, mode: 'center', time: 100 })).toBe(9000);
    expect(playbackFollowScrollTarget({ ...base, mode: 'center', maxScroll: -500 })).toBe(0);
    expect(playbackFollowScrollTarget({ ...base, mode: 'center', time: NaN })).toBe(1500);
  });
});
