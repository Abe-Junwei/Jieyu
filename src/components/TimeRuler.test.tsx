/** @vitest-environment jsdom */
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../i18n';
import { TimeRuler } from './TimeRuler';

describe('TimeRuler', () => {
  it('draws a tick label for the visible span', () => {
    const { container } = render(
      <LocaleProvider locale="zh-CN">
        <TimeRuler
          duration={10}
          rulerView={{ start: 0, end: 10 }}
          zoomPxPerSec={100}
          documentSpanSec={10}
          isLaneHeaderCollapsed={false}
          onToggleLaneHeader={() => undefined}
          seekTo={vi.fn()}
          instanceRef={{ current: null }}
          waveCanvasRef={{ current: null }}
          tierContainerRef={{ current: null }}
        />
      </LocaleProvider>,
    );
    expect(container.querySelector('.time-ruler-label-text')?.textContent).toBe('0:00');
    expect(container.querySelector('.time-ruler-overview')).toBeTruthy();
    expect(container.querySelector('.time-ruler-cursor-line')?.getAttribute('y2')).toBe('100%');
  });
});

it('uses the supplied viewport and observes only the glyph for font changes', () => {
  const wave = document.createElement('div');
  const width = vi.spyOn(wave, 'clientWidth', 'get');
  const observe = vi.fn();
  const disconnect = vi.fn();
  let update!: (entries: Partial<ResizeObserverEntry>[]) => void;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: typeof update) {
        update = cb;
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
  try {
    const { container, unmount } = render(
      <LocaleProvider locale="zh-CN">
        <TimeRuler
          viewportWidth={800}
          duration={2}
          waveformCursor={<span />}
          rulerView={{ start: 0, end: 2 }}
          zoomPxPerSec={400}
          documentSpanSec={2}
          isLaneHeaderCollapsed={false}
          onToggleLaneHeader={() => undefined}
          seekTo={vi.fn()}
          instanceRef={{ current: null }}
          waveCanvasRef={{ current: wave }}
          tierContainerRef={{ current: null }}
        />
      </LocaleProvider>,
    );
    const glyph = container.querySelector('.time-ruler-glyph')!;
    expect(observe).toHaveBeenCalledWith(glyph);
    expect(observe).not.toHaveBeenCalledWith(wave);
    expect(width).not.toHaveBeenCalled();
    const labels = () => container.querySelectorAll('.time-ruler-label-text').length;
    const before = labels();
    act(() => update([{ target: glyph, contentRect: new DOMRect(0, 0, 50, 24) }]));
    expect(labels()).toBeLessThan(before);
    unmount();
    expect(disconnect).toHaveBeenCalled();
  } finally {
    width.mockRestore();
    vi.unstubAllGlobals();
  }
});
