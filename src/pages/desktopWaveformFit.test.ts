import { expect, it } from 'vitest';
import { desktopWaveformZoom } from './desktopWaveformFit';

it('keeps the last segment reachable at maximum zoom even after widening the window', () => {
  const duration = 13229.953125;
  const initial = desktopWaveformZoom(920, duration, 100);
  expect(initial.zoomPxPerSec * duration).toBeCloseTo(920);
  const originalMax = Math.ceil((2000 / initial.fitPxPerSec) * 100);
  expect(initial.fitPxPerSec * duration * (originalMax / 100)).toBeGreaterThan(16_777_216);
  const zoom = desktopWaveformZoom(920, duration, originalMax);
  expect(zoom.zoomPercent).toBe(initial.maxZoomPercent);
  expect(zoom.zoomPxPerSec * duration).toBeLessThanOrEqual(16_000_000);
  expect(zoom.zoomPxPerSec * duration).toBeGreaterThan(16_000_000 - 920);
  const resized = desktopWaveformZoom(1680, duration, zoom.zoomPercent);
  expect(resized.zoomPercent).toBeLessThan(zoom.zoomPercent);
  expect(resized.zoomPxPerSec * duration).toBeLessThanOrEqual(16_000_000);
});

it('preserves short recordings, unmeasured waveforms and text-only zoom', () => {
  expect(desktopWaveformZoom(1000, 2, 400).zoomPxPerSec).toBe(2000);
  expect(desktopWaveformZoom(0, 3600, 100).zoomPxPerSec).toBe(0);
  expect(desktopWaveformZoom(920, 0, 100).zoomPxPerSec).toBe(0);
  expect(desktopWaveformZoom(920, null, 200).zoomPxPerSec).toBe(160);
  expect(desktopWaveformZoom(920, 3660, 100).maxZoomPercent).toBe(
    Math.ceil((2000 * 3660 * 100) / 920),
  );
});
