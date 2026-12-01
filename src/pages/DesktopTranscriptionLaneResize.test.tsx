// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DesktopTranscriptionLaneResize } from './DesktopTranscriptionLaneResize';

beforeEach(() => vi.stubGlobal('PointerEvent', MouseEvent));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(scriptTag = 'Latn', rows = 1) {
  const commit = vi.fn();
  const view = render(
    <div
      className="desktop-tx-lane"
      style={
        { '--lane-height': `${54 * rows}px`, '--tx-speaker-rows': rows } as React.CSSProperties
      }
    >
      <DesktopTranscriptionLaneResize label="Resize lane" scriptTag={scriptTag} onCommit={commit} />
    </div>,
  );
  const lane = view.container.firstElementChild as HTMLElement;
  vi.spyOn(lane, 'getBoundingClientRect').mockReturnValue({ height: 54 * rows } as DOMRect);
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Resize lane' }), { clientY: 100 });
  return { lane, commit, view };
}

it('previews the existing height-to-font conversion and commits once on release', () => {
  const { lane, commit } = setup();
  fireEvent.pointerMove(window, { clientY: 154 });
  expect(lane.style.getPropertyValue('--lane-height')).toBe('108px');
  expect(lane.style.getPropertyValue('--tx-widget-preview-font')).toBe('26px');
  expect(commit).not.toHaveBeenCalled();
  fireEvent.pointerUp(window, { clientY: 154 });
  expect(commit).toHaveBeenCalledWith(108);
  expect(lane.style.getPropertyValue('--tx-widget-preview-font')).toBe('');
  fireEvent.pointerUp(window, { clientY: 200 });
  expect(commit).toHaveBeenCalledTimes(1);
});

it('accounts for script height once and restores both previews on Escape', () => {
  const { lane, commit } = setup('Tibt');
  fireEvent.pointerMove(window, { clientY: 154 });
  expect(lane.style.getPropertyValue('--tx-widget-preview-font')).toBe('21px');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(lane.style.getPropertyValue('--lane-height')).toBe('54px');
  expect(lane.style.getPropertyValue('--tx-widget-preview-font')).toBe('');
  fireEvent.pointerUp(window, { clientY: 154 });
  expect(commit).not.toHaveBeenCalled();
});

it('cleans up pointer cancellation and unmount without committing', () => {
  const { lane, commit, view } = setup();
  fireEvent.pointerMove(window, { clientY: 20 });
  expect(lane.style.getPropertyValue('--lane-height')).toBe('28px');
  fireEvent.pointerCancel(window);
  expect(lane.style.getPropertyValue('--lane-height')).toBe('54px');
  expect(lane.style.getPropertyValue('--tx-widget-preview-font')).toBe('');
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Resize lane' }), { clientY: 100 });
  fireEvent.pointerMove(window, { clientY: 150 });
  view.unmount();
  fireEvent.pointerUp(window, { clientY: 150 });
  expect(commit).not.toHaveBeenCalled();
});

it('resizes the whole stack but previews and commits the per-row height', () => {
  const { lane, commit } = setup('Latn', 3);
  fireEvent.pointerMove(window, { clientY: 154 });
  expect(lane.style.getPropertyValue('--lane-height')).toBe('216px');
  expect(lane.style.getPropertyValue('--tx-widget-preview-font')).toBe('17px');
  fireEvent.pointerUp(window, { clientY: 154 });
  expect(commit).toHaveBeenCalledWith(72);
});
