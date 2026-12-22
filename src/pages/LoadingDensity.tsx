import { useEffect, useState } from 'react';
import { desktopPeakOverviewUrl, DESKTOP_PEAK_MAX_DURATION_SEC } from '../utils/desktopWaveform';
import { densityProjection } from './desktopDensity';
import { bars } from './DesktopDensityBands';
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
  const { bands } = densityProjection(units, scale, { start: 0, end: duration });
  return (
    <>
      {bands.map((b) => {
        const left = Math.max(0, b.start) * scale,
          right = Math.min(duration, b.end) * scale;
        return right > left ? (
          <span
            key={b.start}
            data-overview-preview=""
            aria-hidden="true"
            className="desktop-tx-density"
            style={{
              pointerEvents: 'none',
              left,
              width: Math.max(1, right - left),
              backgroundImage: bars(b, scale, left, right),
            }}
          />
        ) : null;
      })}
    </>
  );
}
