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
  let notify: (entries: unknown[]) => void;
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
  const resize = (width: number) =>
    act(() => notify([{ target: screen.getByRole('main'), contentRect: { width } }]));
  vi.stubGlobal('innerWidth', 1024);
  render(
    <MemoryRouter initialEntries={['/lexicon']}>
      <aside>
        <DesktopPrimaryRail items={items} path="/lexicon" locale="en-US" setSlot={() => {}} />
      </aside>
      <main className="app-main" />
    </MemoryRouter>,
  );
  const lexicon = () => screen.getByRole('link', { name: items[3]!.label });
  lexicon().focus();
  resize(1024 - 52 - 420);
  const more = screen.getByRole('button', { name: 'More · ' + items[3]!.label });
  expect(document.activeElement).toBe(more);
  expect(screen.getAllByRole('link')).toHaveLength(3);
  fireEvent.click(more);
  expect(document.activeElement).toBe(lexicon());
  expect(lexicon().getAttribute('aria-current')).toBe('page');
  fireEvent.keyDown(lexicon(), { key: 'Escape' });
  expect(document.activeElement).toBe(more);
  resize(1024 - 52);
  expect(document.activeElement).toBe(lexicon());
});

it('fits five rows without altering the baseline waveform below 100%', () => {
  expect(desktopWaveGeometry(0.85)).toEqual({ row: 32, gap: 4, height: 224 });
  expect(desktopWaveGeometry(1.2)).toEqual({ row: 38, gap: 5, height: 226 });
  expect(desktopWaveGeometry(1.4)).toEqual({ row: 45, gap: 6, height: 265 });
});
