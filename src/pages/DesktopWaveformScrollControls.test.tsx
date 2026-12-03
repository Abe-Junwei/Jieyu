// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopWaveformScrollMenu } from './DesktopWaveformScrollControls';
import type { PlaybackScrollMode } from '../utils/timelinePlaybackFollow';

function Menu() {
  const [mode, setMode] = useState<PlaybackScrollMode>('center');
  return (
    <DesktopWaveformScrollMenu
      locale="en-US"
      ready
      hasAudio
      follow={{
        enabled: true,
        mode,
        suspended: false,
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
  expect(document.activeElement).toBe(summary);
});
