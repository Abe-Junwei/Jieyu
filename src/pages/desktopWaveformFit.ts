import type { RefObject } from 'react';
import type { DesktopPlaybackUnit } from './desktopPlaybackPreferences';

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
