// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopWorkspaceZoom } from './DesktopTranscriptionWorkspaceControls';

const zoom = () => ({
  zoomPercent: 100,
  fitPxPerSec: 20,
  maxZoomPercent: 2000,
  zoomToPercent: vi.fn(),
  zoomToUnit: vi.fn(),
});
afterEach(cleanup);

it('opens the left control, routes slider and fit actions, and restores focus on Escape', () => {
  const state = zoom();
  render(<DesktopWorkspaceZoom locale="en-US" zoom={state} unit={null} folded={false} />);
  const details = screen.getByTestId('desktop-wave-zoom');
  const summary = details.querySelector('summary')!;
  expect(summary.textContent).toContain('Zoom');
  expect(details.hasAttribute('open')).toBe(false);
  fireEvent.click(summary);
  const slider = screen.getByRole('slider');
  const fitSelection = screen.getByRole('button', { name: /Fit selection/ });
  expect(fitSelection).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(fitSelection);
  expect(state.zoomToUnit).not.toHaveBeenCalled();
  fireEvent.focus(fitSelection);
  expect(screen.getAllByText(/select a segment first/).length).toBeGreaterThan(0);
  fireEvent.change(slider, { target: { value: '600' } });
  expect(state.zoomToPercent).toHaveBeenCalledWith(expect.any(Number), 0.5, 'custom');
  fireEvent.click(screen.getByRole('button', { name: 'Fit all' }));
  expect(state.zoomToPercent).toHaveBeenLastCalledWith(100, 0.5, 'fit-all');
  act(() => slider.focus());
  fireEvent.keyDown(slider, { key: 'Escape' });
  expect(details.hasAttribute('open')).toBe(false);
  expect(document.activeElement).toBe(summary);
});

it('keeps the folded trigger accessible and closes on outside clicks', () => {
  const { rerender } = render(
    <DesktopWorkspaceZoom locale="zh-CN" zoom={zoom()} unit={null} folded />,
  );
  const details = screen.getByTestId('desktop-wave-zoom');
  const summary = details.querySelector('summary')!;
  expect(summary.getAttribute('aria-label')).toBe('缩放');
  expect(summary.querySelector('.desktop-tx-wave-control-label')).toBeNull();
  fireEvent.click(summary);
  expect(screen.getByRole('slider')).toBeVisible();
  fireEvent.pointerDown(document.body);
  expect(details.hasAttribute('open')).toBe(false);
  rerender(<DesktopWorkspaceZoom locale="en-US" zoom={zoom()} unit={null} textAxis />);
  expect(screen.queryByTestId('desktop-wave-zoom')).toBeNull();
  expect(screen.getByRole('slider')).toBeVisible();
});

it('binds outside dismissal when audio becomes ready after the first render', () => {
  const state = zoom();
  const { rerender } = render(
    <DesktopWorkspaceZoom locale="en-US" zoom={{ ...state, fitPxPerSec: 0 }} unit={null} />,
  );
  expect(screen.queryByTestId('desktop-wave-zoom')).toBeNull();
  rerender(<DesktopWorkspaceZoom locale="en-US" zoom={state} unit={null} />);
  const control = screen.getByTestId('desktop-wave-zoom');
  fireEvent.click(control.querySelector('summary')!);
  expect(control.hasAttribute('open')).toBe(true);
  fireEvent.pointerDown(document.body);
  expect(control.hasAttribute('open')).toBe(false);
});
