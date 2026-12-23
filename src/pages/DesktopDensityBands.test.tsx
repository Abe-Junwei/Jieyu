/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopDensityBands } from './DesktopDensityBands';
import { densityProjection } from './desktopDensity';

afterEach(cleanup);
function setup(coincident = false, atMaxZoom = false) {
  const range = { start: 0, end: 10 };
  const units = ['first', 'second', 'third'].map((id, i) => ({
    id,
    text: id,
    startTime: coincident ? 0 : i,
    endTime: coincident ? 1 : i + 1,
  }));
  const actions = {
    atMaxZoom,
    seek: vi.fn(),
    zoom: vi.fn(),
    choose: vi.fn(),
    leave: (next: () => void) => next(),
  };
  const { bands } = densityProjection(units, 4, range);
  render(
    <DesktopDensityBands
      layer="derived"
      bands={bands}
      range={range}
      selected={null}
      scale={4}
      actions={actions}
    />,
  );
  const trigger = screen.getByRole('button');
  const click = (detail = 1) => fireEvent.click(trigger, { detail, clientX: coincident ? 2 : 6 });
  return { actions, trigger, click };
}
it('seeks without zooming, returns focus on Escape and chooses the original segment in the active writing system', () => {
  const { actions, trigger, click } = setup();
  click();
  expect(actions.seek).toHaveBeenCalledWith(1.5);
  expect(actions.zoom).not.toHaveBeenCalled();
  const header = within(screen.getByRole('group')).getByRole('button');
  fireEvent.keyDown(header, { key: 'ArrowDown' });
  const middle = screen.getByText('second').closest('button')!;
  expect(document.activeElement).toBe(middle);
  fireEvent.keyDown(middle, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(screen.getByText('third').closest('button'));
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(document.activeElement).toBe(trigger);
  expect(screen.queryByRole('group')).toBeNull();
  click();
  fireEvent.click(within(screen.getByRole('group')).getByRole('button'));
  fireEvent.click(screen.getByText('2'));
  expect(actions.choose).toHaveBeenCalledWith('derived', 'second');
  expect(screen.queryByRole('group')).toBeNull();
});
it('zooms to the nearest segment on double click', () => {
  const { actions, click } = setup();
  click();
  click(2);
  expect(actions.zoom).toHaveBeenCalledWith(1, 2);
  expect(screen.queryByRole('group')).toBeNull();
});
it('keeps coincident segments individually selectable on double click', () => {
  const { actions, click } = setup(true);
  click(2);
  expect(actions.zoom).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('third'));
  expect(actions.choose).toHaveBeenCalledWith('derived', 'third');
});
it('offers candidates instead of trying to zoom beyond the limit', () => {
  const { actions, click } = setup(false, true);
  click(2);
  expect(actions.zoom).not.toHaveBeenCalled();
  expect(screen.getByText('third')).toBeTruthy();
});
