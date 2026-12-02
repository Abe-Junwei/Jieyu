// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  DesktopRateControl,
  DesktopViewControls,
  DesktopZoomControls,
} from './DesktopTranscriptionWorkspaceControls';
afterEach(cleanup);

it('keeps disabled rate and view choices inert and exposes their reason', () => {
  const change = vi.fn();
  const { container } = render(
    <>
      <DesktopRateControl locale="en-US" rate={1} onChange={change} disabled />
      <DesktopViewControls locale="en-US" mode="waveform" onChange={change} disabled />
    </>,
  );
  for (const summary of container.querySelectorAll('summary')) {
    expect(summary.getAttribute('aria-description')).toBe('No recording linked');
    fireEvent.click(summary);
    expect(summary.closest('details')?.open).toBe(false);
  }
  for (const button of container.querySelectorAll('button')) {
    expect(button.hasAttribute('disabled')).toBe(true);
    fireEvent.click(button);
  }
  expect(change).not.toHaveBeenCalled();
});

it('keeps the fit-selection action name and describes why it is disabled', () => {
  const action = vi.fn();
  render(
    <DesktopZoomControls
      locale="en-US"
      zoomPercent={100}
      maxZoomPercent={1000}
      fitPxPerSec={10}
      canFitSelection={false}
      onFitAll={action}
      onFitSelection={action}
      onZoomPercent={action}
    />,
  );
  const button = screen.getByRole('button', { name: 'Fit selection' });
  expect(button.hasAttribute('disabled')).toBe(true);
  expect(button.getAttribute('aria-description')).toBe('Select a segment to fit the selection');
  fireEvent.click(button);
  expect(action).not.toHaveBeenCalled();
});

it('keeps the mode menu discoverable for peak waveform recordings and explains unavailable modes', () => {
  const change = vi.fn();
  const { container } = render(
    <DesktopViewControls locale="en-US" mode="waveform" onChange={change} waveformOnly />,
  );
  const summary = container.querySelector('summary');
  if (!summary) throw new Error('mode trigger missing');
  fireEvent.click(summary);
  expect(summary.closest('details')?.open).toBe(true);
  expect(
    screen.getByText(
      'This recording currently supports waveform display only. Spectrogram and split view are unavailable.',
    ),
  ).toBeTruthy();
  expect(screen.getByRole('menuitemradio', { name: 'Waveform' }).hasAttribute('disabled')).toBe(
    false,
  );
  for (const name of ['Spectrogram', 'Split view']) {
    const choice = screen.getByRole('menuitemradio', { name });
    expect(choice.hasAttribute('disabled')).toBe(true);
    fireEvent.click(choice);
  }
  expect(change).not.toHaveBeenCalled();
});
