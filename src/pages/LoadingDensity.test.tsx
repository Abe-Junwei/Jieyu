/** @vitest-environment jsdom */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LoadingDensity } from './LoadingDensity';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const units = ['a', 'b', 'c'].map((id, i) => ({ id, text: id, startTime: i, endTime: i + 1 }));
const url = 'jieyu-media://local/one?precomputed-waveform=1&overview-duration=500';
it('waits for matching metadata and never mounts interactive bands in the preview', () => {
  const probe = document.createElement('audio');
  probe.load = vi.fn();
  vi.stubGlobal(
    'Audio',
    class {
      constructor() {
        return probe;
      }
    },
  );
  const { container, rerender, unmount } = render(
    <LoadingDensity url={url} width={500} units={units} />,
  );
  const band = () => container.querySelector<HTMLElement>('.desktop-tx-density');
  expect(band()).toBeNull();
  Object.defineProperty(probe, 'duration', { value: 499, configurable: true });
  fireEvent.loadedMetadata(probe);
  expect(band()).toBeNull();
  Object.defineProperty(probe, 'duration', { value: 500 });
  fireEvent.loadedMetadata(probe);
  expect(band()?.style.width).toBe('3px');
  expect(band()?.getAttribute('aria-hidden')).toBe('true');
  expect(container.querySelector('button')).toBeNull();
  rerender(<LoadingDensity url={url} width={1000} units={units} />);
  expect(band()?.style.width).toBe('6px');
  unmount();
  expect(probe.hasAttribute('src')).toBe(false);
  expect(probe.onloadedmetadata).toBeNull();
});
it('ignores grants without a trusted duration hint', () => {
  const probe = vi.fn();
  vi.stubGlobal('Audio', probe);
  render(
    <LoadingDensity
      url="jieyu-media://local/old?precomputed-waveform=1"
      width={500}
      units={units}
    />,
  );
  expect(probe).not.toHaveBeenCalled();
});
