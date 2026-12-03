// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  DesktopWaveformScrollMenu,
  DesktopWaveformScrollReturn,
} from './DesktopWaveformScrollControls';
import type { PlaybackScrollMode } from '../utils/timelinePlaybackFollow';

function Menu({ folded = false }: { folded?: boolean }) {
  const [mode, setMode] = useState<PlaybackScrollMode>('center');
  return (
    <DesktopWaveformScrollMenu
      locale="en-US"
      ready
      hasAudio
      folded={folded}
      follow={{
        enabled: true,
        mode,
        suspended: false,
        returnAvailable: true,
        suspend: vi.fn(),
        returnToPlayhead: vi.fn(),
        revealTime: vi.fn(),
        chooseMode: setMode,
      }}
    />
  );
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('closes with Escape and returns focus even when the focused option has an icon tooltip', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(100, 100, 28, 28),
  );
  render(<Menu />);
  const summary = screen.getByTestId('desktop-wave-scroll').querySelector('summary')!;
  expect(summary.querySelector('.lucide-arrows-to-axis-dashed-vertical')).not.toBeNull();
  act(() => summary.focus());
  fireEvent.keyDown(summary, { key: 'ArrowRight' });
  const off = screen.getByRole('menuitemradio', { name: 'Off' });
  expect(document.activeElement).toBe(off);
  fireEvent.keyDown(off, { key: 'Escape' });
  expect(document.activeElement).toBe(summary);
  expect(summary.parentElement?.hasAttribute('open')).toBe(false);
  fireEvent.click(summary);
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Page' }));
  expect(summary.getAttribute('aria-label')).toContain('Page');
  expect(summary.querySelector('.lucide-arrow-right-to-line')).not.toBeNull();
  expect(summary.querySelector('.desktop-tx-wave-control-value')?.textContent).toBe('Page');
  expect(document.activeElement).toBe(summary);
  fireEvent.click(summary);
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Off' }));
  expect(summary.querySelector('.lucide-circle-off')).not.toBeNull();
  expect(summary.getAttribute('aria-label')).toContain('Off');
});

it('keeps the current mode icon and accessible name when the left controls are folded', () => {
  render(<Menu folded />);
  const summary = screen.getByTestId('desktop-wave-scroll').querySelector('summary')!;
  expect(summary.querySelector('.desktop-tx-wave-control-label')).toBeNull();
  expect(summary.querySelector('.lucide-arrows-to-axis-dashed-vertical')).not.toBeNull();
  expect(summary.getAttribute('aria-label')).toContain('Centered');
  fireEvent.click(summary);
  expect(screen.getByRole('menuitemradio', { name: 'Centered' }).getAttribute('aria-checked')).toBe(
    'true',
  );
});

it('retains one-shot return in off mode, with no action when media is unavailable', () => {
  const returnToPlayhead = vi.fn();
  const follow = {
    enabled: true,
    mode: 'off' as const,
    suspended: false,
    returnAvailable: true,
    suspend: vi.fn(),
    returnToPlayhead,
    revealTime: vi.fn(),
    chooseMode: vi.fn(),
  };
  const { rerender } = render(<DesktopWaveformScrollReturn locale="en-US" follow={follow} ready />);
  const button = screen.getByTestId('desktop-wave-scroll-return');
  expect(button.querySelector('.lucide-locate-fixed')).not.toBeNull();
  fireEvent.click(button);
  expect(returnToPlayhead).toHaveBeenCalledOnce();
  rerender(<DesktopWaveformScrollReturn locale="en-US" follow={follow} ready={false} />);
  fireEvent.click(button);
  expect(returnToPlayhead).toHaveBeenCalledOnce();
  expect(button).toBeDisabled();
});

it('hides the return button while the playhead is in view and following is active', () => {
  const follow = {
    enabled: true,
    mode: 'center' as const,
    suspended: false,
    returnAvailable: false,
    suspend: vi.fn(),
    returnToPlayhead: vi.fn(),
    revealTime: vi.fn(),
    chooseMode: vi.fn(),
  };
  render(<DesktopWaveformScrollReturn locale="en-US" follow={follow} ready />);
  expect(screen.queryByTestId('desktop-wave-scroll-return')).toBeNull();
});
