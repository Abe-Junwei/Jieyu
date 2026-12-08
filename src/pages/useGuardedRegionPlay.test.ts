/** @vitest-environment jsdom */
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useGuardedRegionPlay } from './useGuardedRegionPlay';

function setup(clamp: boolean) {
  const io = {
    playRegion: vi.fn(),
    seekTo: vi.fn(),
    setAuditionRange: vi.fn(),
    setRangeMode: vi.fn(),
  };
  const { result } = renderHook(() => useGuardedRegionPlay({ clamp, durationSec: 10, ...io }));
  return { play: result.current, ...io };
}

describe('useGuardedRegionPlay', () => {
  it('clamps a partly outside range into the recording', () => {
    const { play, playRegion } = setup(true);
    play(-2, 4, true);
    expect(playRegion).toHaveBeenCalledWith(0, 4, true);
  });

  it('never plays a range that is entirely outside and leaves range mode', () => {
    const { play, playRegion, seekTo, setRangeMode } = setup(true);
    play(12, 15);
    expect(playRegion).not.toHaveBeenCalled();
    expect(seekTo).toHaveBeenCalledWith(10);
    expect(setRangeMode).toHaveBeenCalledWith(null);
  });

  it('passes the range through untouched when no alignment is pending', () => {
    const { play, playRegion } = setup(false);
    play(-2, 4);
    expect(playRegion).toHaveBeenCalledWith(-2, 4);
  });
});
