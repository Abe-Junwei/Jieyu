// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DesktopPrimaryRail } from './DesktopPrimaryRail';
import { desktopPrimaryNav } from './desktopShellNav';
import { desktopWaveGeometry } from './desktopWaveGeometry';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('returns focus to the collected link after resizing and keeps current page visible', () => {
  const items = desktopPrimaryNav('en-US');
  const resize = (width: number) =>
    act(() => {
      vi.stubGlobal('innerWidth', width);
      window.dispatchEvent(new Event('resize'));
    });
  resize(1440);
  render(
    <MemoryRouter initialEntries={['/lexicon']}>
      <DesktopPrimaryRail items={items} path="/lexicon" locale="en-US" setSlot={() => {}} />
    </MemoryRouter>,
  );
  const lexicon = () => screen.getByRole('link', { name: items[3]!.label });
  lexicon().focus();
  resize(800);
  const more = screen.getByRole('button', { name: 'More · ' + items[3]!.label });
  expect(document.activeElement).toBe(more);
  expect(screen.getAllByRole('link')).toHaveLength(3);
  fireEvent.click(more);
  expect(document.activeElement).toBe(lexicon());
  expect(lexicon().getAttribute('aria-current')).toBe('page');
  fireEvent.keyDown(lexicon(), { key: 'Escape' });
  expect(document.activeElement).toBe(more);
  resize(1440);
  expect(document.activeElement).toBe(lexicon());
});

it('fits five rows without altering the baseline waveform below 100%', () => {
  expect(desktopWaveGeometry(0.85)).toEqual({ row: 32, gap: 4, height: 224 });
  expect(desktopWaveGeometry(1.2)).toEqual({ row: 38, gap: 5, height: 226 });
  expect(desktopWaveGeometry(1.4)).toEqual({ row: 45, gap: 6, height: 265 });
});
