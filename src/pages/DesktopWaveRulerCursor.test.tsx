/** @vitest-environment jsdom */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type WaveSurfer from 'wavesurfer.js';
import { TimeRuler } from '../components/TimeRuler';
import { LocaleProvider } from '../i18n';
import { DesktopWaveRulerCursor } from './DesktopWaveRulerCursor';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function fixture(width = 800, glyphWidth = 8, duration = 2) {
  const host = document.createElement('div');
  const shadow = host.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
  const scroll = document.createElement('div');
  scroll.setAttribute('part', 'scroll');
  const cursor = scroll.appendChild(document.createElement('div'));
  cursor.setAttribute('part', 'cursor');
  shadow.append(scroll);
  const wave = { current: host };
  Object.defineProperties(host, { clientWidth: { value: width }, clientHeight: { value: 224 } });
  let cursorX = 160;
  cursor.getBoundingClientRect = () => new DOMRect(148 + cursorX - 1, 0, 2, 224);
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: SVGElement,
  ) {
    if (this.classList.contains('time-ruler-glyph')) return new DOMRect(0, 0, glyphWidth, 18);
    return new DOMRect(148, 0, width, 224);
  });
  const tier = document.createElement('div');
  const seek = vi.fn(),
    browse = vi.fn();
  let offset = 0;
  const ws = {
    getWidth: () => width,
    getScroll: () => offset,
    setScroll: vi.fn((x: number) => {
      offset = x;
    }),
  };
  const view = (start: number, end: number, disabled = false) => (
    <LocaleProvider locale="zh-CN">
      <TimeRuler
        duration={duration}
        documentSpanSec={duration}
        waveformCursor={<DesktopWaveRulerCursor wave={wave} />}
        disabled={disabled}
        rulerView={{ start, end }}
        zoomPxPerSec={width / (end - start)}
        isLaneHeaderCollapsed={false}
        onToggleLaneHeader={() => undefined}
        onViewportBrowse={browse}
        seekTo={seek}
        instanceRef={{ current: ws as unknown as WaveSurfer }}
        waveCanvasRef={wave}
        tierContainerRef={{ current: tier }}
      />
    </LocaleProvider>
  );
  const { container, rerender } = render(view(0, 1));
  const inner = container.querySelector<HTMLElement>('.time-ruler-inner')!;
  inner.getBoundingClientRect = () => new DOMRect(148, 224, width, 30);
  const overview = inner.querySelector<HTMLElement>('.time-ruler-overview')!;
  overview.getBoundingClientRect = () => new DOMRect(148, 250, width, 4);
  const labels = () =>
    Array.from(inner.querySelectorAll('.time-ruler-label-text'), (n) => n.textContent);
  return {
    inner,
    overview,
    seek,
    browse,
    tier,
    ws,
    labels,
    moveCursor(x: number) {
      cursorX = x;
      fireEvent.scroll(scroll);
    },
    update(start: number, end: number, disabled = false) {
      offset = (start * width) / (end - start);
      rerender(view(start, end, disabled));
    },
  };
}

it('keeps the 200 ms playhead inside the wave and the complete tick below it during scroll and zoom', () => {
  const f = fixture();
  const marker = f.inner.querySelector('.time-ruler-cursor-line')!;
  expect(marker.parentElement?.classList.contains('desktop-tx-wave-playhead')).toBe(true);
  expect(marker.getAttribute('y1')).toBe('0');
  expect(marker.getAttribute('y2')).toBe('224');
  expect(marker.getAttribute('x1')).toBe('160');
  expect(f.labels()).toEqual(['0:00.0', '0:00.2', '0:00.4', '0:00.6', '0:00.8']);
  expect(f.inner.querySelectorAll('.time-ruler-tick-line-major')).toHaveLength(6);
  const at200 = f.inner.querySelectorAll('.time-ruler-label-text')[1]!;
  expect(at200.getAttribute('x')).toBe('20%');
  expect(at200.getAttribute('dx')).toBe('4');
  expect(at200.parentElement?.querySelector('line')?.getAttribute('y2')).toBe('8');
  expect(
    f.inner
      .querySelector('.time-ruler-tick-line:not(.time-ruler-tick-line-major)')
      ?.getAttribute('y2'),
  ).toBe('4');
  f.update(0.1, 0.6);
  f.moveCursor(160);
  expect(f.labels()[0]).toBe('0:00.1');
  expect(
    Number.parseFloat(f.inner.querySelectorAll('.time-ruler-label-text')[1]!.getAttribute('x')!),
  ).toBeCloseTo(20);
  fireEvent.click(f.inner, { clientX: 148 + 160 });
  expect(f.seek).toHaveBeenCalledWith(0.2);
  f.moveCursor(320);
  expect(marker.getAttribute('x2')).toBe('320');
});

it('drops both cut-off edge labels at large text without removing their major ticks', () => {
  const f = fixture(800, 10);
  f.update(0.07, 1.07);
  expect(f.labels()).toEqual(['0:00.2', '0:00.4', '0:00.6', '0:00.8']);
  expect(f.inner.querySelectorAll('.time-ruler-tick-line-major')).toHaveLength(5);
  f.update(0.01, 1.01);
  expect(f.labels()).toEqual(['0:00.2', '0:00.4', '0:00.6', '0:00.8']);
  expect(f.inner.querySelectorAll('.time-ruler-tick-line-major')).toHaveLength(6);
});

it('distinguishes a pan, an overview seek, and a click on the visible interval', () => {
  const f = fixture();
  f.update(0.5, 1.5);
  fireEvent.mouseDown(f.inner, { clientX: 548 });
  fireEvent.mouseMove(window, { clientX: 628 });
  fireEvent.mouseUp(window);
  fireEvent.click(f.inner, { clientX: 628 });
  expect(f.seek).not.toHaveBeenCalled();
  expect(f.browse).toHaveBeenCalledOnce();
  expect(f.ws.setScroll).toHaveBeenCalledWith(320);
  expect(f.tier.scrollLeft).toBe(320);
  fireEvent.mouseDown(f.overview, { clientX: 548 });
  fireEvent.mouseMove(window, { clientX: 348 });
  fireEvent.mouseUp(window);
  fireEvent.click(f.overview, { clientX: 348 });
  expect(f.ws.setScroll).toHaveBeenCalledOnce();
  expect(f.seek).toHaveBeenCalledWith(0.5);
  f.update(0.4, 1.4);
  fireEvent.mouseDown(f.inner, { clientX: 348 });
  fireEvent.mouseUp(window);
  fireEvent.click(f.inner, { clientX: 348 });
  expect(f.seek.mock.calls.at(-1)?.[0]).toBeCloseTo(0.65);
});

it('keeps separate 50 ms labels at high zoom and sparse ticks for a long recording', () => {
  const f = fixture(800, 10, 14400);
  f.update(0, 0.25);
  expect(f.labels().slice(0, 3)).toEqual(['0:00:00.00', '0:00:00.05', '0:00:00.10']);
  f.update(0, 14400);
  expect(f.labels().length).toBeGreaterThan(1);
  expect(f.labels().length).toBeLessThanOrEqual(7);
  expect(f.inner.querySelectorAll('.time-ruler-tick-line').length).toBeLessThanOrEqual(29);
});

it('keeps a silent document ruler while the renderer is unavailable and restores the cursor on readiness', () => {
  const f = fixture();
  f.update(0, 2, true);
  expect(f.inner.hasAttribute('inert')).toBe(true);
  expect(f.inner.querySelector('.time-ruler-cursor-line')).toBeNull();
  expect(f.labels().length).toBeGreaterThan(0);
  f.update(0, 1);
  expect(f.inner.hasAttribute('inert')).toBe(false);
  expect(f.inner.querySelector('.time-ruler-cursor-line')?.getAttribute('x1')).toBe('160');
});
