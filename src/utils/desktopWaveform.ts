const PEAK_QUERY = 'precomputed-waveform';

export function desktopPeakOverviewUrl(mediaUrl: string | null | undefined): URL | null {
  if (mediaUrl == null || !mediaUrl.startsWith('jieyu-media://')) return null;
  const url = new URL(mediaUrl);
  return url.searchParams.get(PEAK_QUERY) === '1' ? url : null;
}

export function markDesktopPeakOverview(mediaUrl: string, previewDuration?: number): string {
  const url = new URL(mediaUrl);
  url.searchParams.set(PEAK_QUERY, '1');
  if (previewDuration !== undefined)
    url.searchParams.set('overview-duration', String(previewDuration));
  return url.href;
}

export const DESKTOP_PCM_SAMPLE_RATE = 16000;
export const DESKTOP_PCM_DURATION_TOLERANCE_SEC = 0.25;
export const DESKTOP_PEAK_BUCKETS_PER_SEC = 20;
export const DESKTOP_PEAK_MAX_DURATION_SEC = 3600;

export interface DesktopWaveformPeaks {
  durationSec: number;
  peaks: number[];
}

export async function loadDesktopWaveformPeaks(url: URL, signal: AbortSignal) {
  url.searchParams.set('waveform-peaks', '1');
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Desktop waveform peaks unavailable');
  const { durationSec, peaks } = (await response.json()) as DesktopWaveformPeaks;
  return { durationSec, peaks: Float32Array.from(peaks) };
}
