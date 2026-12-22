import { useMemo } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { desktopPlaybackRegions, type DesktopPlaybackUnit } from './desktopPlaybackPreferences';
import { waveRegionWindow } from './desktopTimeWindow';

export function useDesktopWaveRegions(
  input: {
    units: readonly DesktopPlaybackUnit[];
    selectedUnitIds?: readonly string[];
    selectedUnitId: string | null;
  },
  waveWidth: number,
  requestedZoom: number,
  scrollLeftPx: number,
) {
  const regions = useMemo(() => desktopPlaybackRegions(input.units), [input.units]);
  const windowRegions = useMemo(
    () =>
      featureFlags.desktopDenseTimelineEnabled && regions.length > 100
        ? waveRegionWindow(regions, waveWidth, requestedZoom)
        : undefined,
    [regions, waveWidth, requestedZoom],
  );
  const activeRegionIds = useMemo(
    () => new Set(input.selectedUnitIds ?? (input.selectedUnitId ? [input.selectedUnitId] : [])),
    [input.selectedUnitId, input.selectedUnitIds],
  );
  return {
    regions,
    activeRegionIds,
    ...(windowRegions ? { regionWindow: { at: windowRegions, left: scrollLeftPx } } : {}),
  };
}
