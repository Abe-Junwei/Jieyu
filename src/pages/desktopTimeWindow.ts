import { densityProjection } from './desktopDensity';
import type { WaveSurferRegion } from '../hooks/media/useWaveSurfer';
import { desktopWaveformZoom } from './desktopWaveformFit';

export interface TimeWindow {
  start: number;
  end: number;
}
// Avoid mounting a full long recording between linking the source and receiving
// its first valid scale. Keep the existing fallback if decoding failed.
export function loadingWindow(player: { isReady: boolean; loadError: unknown }, count: number) {
  return !player.isReady && !player.loadError && count > 100 ? { start: 0, end: 0 } : undefined;
}
export function timeWindow(width: number, left: number, scale: number): TimeWindow | undefined {
  if (!(width > 0 && scale > 0)) return;
  const step = Math.max(64, Math.ceil(width / 4));
  const x = Math.floor(Math.max(0, left) / step) * step;
  return { start: Math.max(0, x - step) / scale, end: (x + width + 2 * step) / scale };
}

export function keepTimed(
  range: TimeWindow | undefined,
  unit: { id: string; startTime: number; endTime: number },
  pinned?: string | null,
  preview?: { unitId: string | null; otherId: string | null } | null,
) {
  return (
    !range ||
    unit.id === pinned ||
    unit.id === preview?.unitId ||
    unit.id === preview?.otherId ||
    (unit.startTime <= range.end && unit.endTime >= range.start)
  );
}

// Prefix maxima include an early long segment even if later segments already ended.
export function regionIndex(regions: WaveSurferRegion[]) {
  const ordered = regions.slice().sort((a, b) => a.start - b.start);
  let max = -Infinity;
  const ends = ordered.map((r) => (max = Math.max(max, r.end)));
  return (range: TimeWindow) => {
    let lo = 0,
      hi = ends.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (ends[mid]! < range.start) lo = mid + 1;
      else hi = mid;
    }
    const visible: WaveSurferRegion[] = [];
    for (let i = lo; i < ordered.length; i++) {
      const item = ordered[i]!;
      if (item.start > range.end) break;
      if (item.end >= range.start) visible.push(item);
    }
    return visible;
  };
}

export function waveRegionWindow(regions: WaveSurferRegion[], width: number, zoom: number) {
  const query = regionIndex(regions);
  let last: TimeWindow | undefined;
  let visible: WaveSurferRegion[] = [];
  return (duration: number, left: number) => {
    const scale = desktopWaveformZoom(width, duration, zoom).zoomPxPerSec;
    const range = timeWindow(width, left, scale);
    if (!range) return [];
    if (last?.start !== range.start || last.end !== range.end) {
      last = range;
      const candidates = range.start === 0 && range.end >= duration ? regions : query(range);
      const { hidden } = densityProjection(
        candidates.map((r) => ({ id: r.id, startTime: r.start, endTime: r.end })),
        scale,
        range,
      );
      visible = hidden.size ? candidates.filter((r) => !hidden.has(r.id)) : candidates;
    }
    return visible;
  };
}
