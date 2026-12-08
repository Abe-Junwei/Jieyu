import { useCallback } from 'react';
import { clampMediaRange, clampMediaSeconds } from './desktopSourceAlignment';

/** One bounds guard shared by once, loop and legacy playback while a source alignment is pending. */
export function useGuardedRegionPlay(input: {
  clamp: boolean | undefined;
  durationSec: number;
  playRegion: (start: number, end: number, flag?: boolean) => void;
  seekTo: (time: number) => void;
  setAuditionRange: (range: { start: number; end: number }) => void;
  setRangeMode: (mode: null) => void;
}) {
  const { clamp, durationSec, playRegion, seekTo, setAuditionRange, setRangeMode } = input;
  return useCallback(
    (start: number, end: number, flag?: boolean) => {
      const range = clamp ? clampMediaRange(start, end, durationSec) : { start, end };
      if (range) {
        setAuditionRange(range);
        if (flag === undefined) playRegion(range.start, range.end);
        else playRegion(range.start, range.end, flag);
      } else {
        seekTo(clampMediaSeconds(start, durationSec));
        setRangeMode(null);
      }
    },
    [clamp, durationSec, playRegion, seekTo, setAuditionRange, setRangeMode],
  );
}
