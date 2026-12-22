import { TEXT_AXIS_PX_PER_SEC } from './desktopUntimedPlacement';
import type { RefObject } from 'react';
import type { DesktopPlaybackUnit } from './desktopPlaybackPreferences';

// The desktop renderer clipped both tracks at 16,777,216 CSS pixels.
// Leave layout headroom and round down because the zoom slider uses whole percentages.
const MAX_TRACK_WIDTH = 16_000_000;
export function desktopWaveformZoom(
  width: number,
  mediaDuration: number | null,
  requested: number,
) {
  const fitPxPerSec =
    mediaDuration === null
      ? TEXT_AXIS_PX_PER_SEC
      : mediaDuration > 0 && width > 0
        ? width / mediaDuration
        : 0;
  const normalMax = fitPxPerSec > 0 ? Math.max(200, Math.ceil((2000 / fitPxPerSec) * 100)) : 200;
  const maxZoomPercent =
    mediaDuration !== null && width > 0
      ? Math.min(normalMax, Math.max(100, Math.floor((MAX_TRACK_WIDTH / width) * 100)))
      : normalMax;
  const zoomPercent = Math.min(
    mediaDuration === null ? requested : Math.max(100, requested),
    maxZoomPercent,
  );
  return {
    fitPxPerSec,
    maxZoomPercent,
    zoomPercent,
    zoomPxPerSec: fitPxPerSec > 0 ? Math.max(1e-9, fitPxPerSec * (zoomPercent / 100)) : 0,
  };
}

export function fitWaveformUnit(
  id: string,
  units: readonly DesktopPlaybackUnit[],
  leave: (next: () => void) => void,
  select: (unit: DesktopPlaybackUnit, event?: undefined, center?: boolean, seek?: boolean) => void,
  playback: { zoomToUnit: (start: number, end: number) => void },
) {
  const unit = units.find((item) => item.id === id);
  if (!unit || unit.timed === false || !(unit.endTime > unit.startTime)) return;
  leave(() => {
    select(unit, undefined, false, false);
    playback.zoomToUnit(unit.startTime, unit.endTime);
  });
}

export function waveformRegionActions(
  units: RefObject<readonly DesktopPlaybackUnit[]>,
  selected: RefObject<string | null>,
  seek: RefObject<(time: number) => void>,
  input: {
    onSelectUnit: (id: string, event?: MouseEvent) => void;
    onRegionDblClick?: (id: string) => void;
  },
) {
  return {
    onRegionClick: (id: string, time: number, event: MouseEvent) => {
      const unit = units.current.find((item) => item.id === id);
      if (unit) seek.current(id === selected.current ? time : unit.startTime);
      input.onSelectUnit(id, event);
    },
    onRegionDblClick: (id: string) => input.onRegionDblClick?.(id),
  };
}

export function selectPlaybackUnitsAfterLeave(
  units: readonly DesktopPlaybackUnit[],
  leave: (next: () => void) => void,
  select: (units: readonly DesktopPlaybackUnit[]) => void,
) {
  if (units.length > 0) leave(() => select(units));
}

export function applyWaveSurferZoomWhenDecoded(
  ws: { zoom: (pxPerSec: number) => void; getDecodedData?: () => unknown },
  zoomPxPerSec: number,
  maxAttempts = 120,
): () => void {
  // A rebuilt waveform (view switch) can become ready before its decoded buffer exists;
  // retry per frame until decoded audio is available and zoom sticks.
  let raf = 0;
  let cancelled = false;
  const apply = (attempt: number) => {
    if (cancelled) return;
    let applied = false;
    try {
      if (typeof ws.getDecodedData !== 'function' || ws.getDecodedData()) {
        ws.zoom(zoomPxPerSec);
        applied = true;
      }
    } catch {
      // Decoded audio is not available yet.
    }
    if (!applied && attempt < maxAttempts) raf = requestAnimationFrame(() => apply(attempt + 1));
  };
  apply(0);
  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
  };
}

export function waveformTimeAtClientX(
  player: Pick<
    ReturnType<typeof import('../hooks/media/useWaveSurfer').useWaveSurfer>,
    'instanceRef' | 'waveformRef' | 'isReady'
  >,
  clientX: number,
): number | null {
  const ws = player.instanceRef.current,
    host = player.waveformRef.current;
  if (!player.isReady || !ws || !host) return null;
  const duration = ws.getDuration(),
    width = ws.getWrapper().scrollWidth;
  return duration > 0 && width > 0
    ? ((clientX - host.getBoundingClientRect().left + ws.getScroll()) / width) * duration
    : null;
}
