import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';
export function retainedTimeLabel(unit: { startMs?: number | null; endMs?: number | null }) {
  return unit.startMs != null && unit.endMs != null
    ? `${formatPlaybackTime(unit.startMs / 1000)}–${formatPlaybackTime(unit.endMs / 1000)}`
    : undefined;
}
