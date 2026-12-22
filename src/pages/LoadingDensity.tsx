import { useEffect, useState } from 'react';
import { desktopPeakOverviewUrl, DESKTOP_PEAK_MAX_DURATION_SEC } from '../utils/desktopWaveform';
import { densityProjection } from './desktopDensity';
import { DensityTrack } from './DesktopDensityBands';
import type { DesktopPlaybackUnit } from './desktopPlaybackPreferences';

// Mounted only for the current grant while the waveform is pending. The duration
// hint cannot authorize playback, seeking, or editing.
export function LoadingDensity({
  url,
  width,
  units,
}: {
  url: string;
  width: number;
  units: readonly DesktopPlaybackUnit[];
}) {
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    const expected = Number(desktopPeakOverviewUrl(url)?.searchParams.get('overview-duration'));
    if (
      !(expected > 0 && expected <= DESKTOP_PEAK_MAX_DURATION_SEC) ||
      typeof Audio === 'undefined'
    )
      return;
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      if (Math.abs(audio.duration - expected) <= 0.001) setDuration(expected);
    };
    audio.src = url;
    return () => {
      audio.onloadedmetadata = null;
      audio.removeAttribute('src');
      audio.load();
    };
  }, [url]);
  if (!duration || !(width > 0)) return null;
  const scale = width / duration;
  const range = { start: 0, end: duration };
  const { bands } = densityProjection(units, scale, range);
  return <DensityTrack bands={bands} scale={scale} range={range} />;
}
