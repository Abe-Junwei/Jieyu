// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { desktopWaveformZoom } from './desktopWaveformFit';
import { useDesktopWaveWidth } from './useDesktopWaveWidth';

afterEach(() => vi.unstubAllGlobals());

it.each(['custom', 'fit-selection', 'fit-all'] as const)(
  'keeps the time basis through animated resizes in %s mode',
  (mode) => {
    let notify: () => void;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: typeof notify) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const viewport = { current: document.createElement('div') };
    let width = 1000;
    Object.defineProperty(viewport.current, 'clientWidth', { get: () => width });
    const { result, unmount } = renderHook(() => {
      const [zoom, setZoom] = useState(mode === 'fit-all' ? 100 : 105);
      const [measured, setMeasured] = useState(0);
      useDesktopWaveWidth(setMeasured, viewport, 'clip.wav', 30, mode, setZoom);
      return { track: desktopWaveformZoom(measured, 30, zoom).zoomPxPerSec * 30, setZoom };
    });
    for (width of [1100, 1000, 970, 825, 971, 1179, 1000]) {
      act(() => notify());
      expect(result.current.track).toBeCloseTo(
        mode === 'fit-all' ? width : Math.max(width, 1050),
        8,
      );
    }
    if (mode !== 'fit-all') {
      width = 1100;
      act(() => notify());
      act(() => result.current.setZoom(120));
      width = 1000;
      act(() => notify());
      expect(result.current.track).toBeCloseTo(1320, 8);
    }
    unmount();
  },
);
