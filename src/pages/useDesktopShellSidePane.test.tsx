// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { useDesktopShellSidePane } from './useDesktopShellSidePane';

const key = 'jieyu-side-pane-collapsed';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.removeItem(key);
});

it('keeps the docked pane preference across narrow startup and overlay toggles', () => {
  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => media);
  const resize = (narrow: boolean) =>
    act(() => {
      media.matches = narrow;
      media.dispatchEvent(new Event('change'));
    });
  const { result, unmount } = renderHook(useDesktopShellSidePane, { wrapper: MemoryRouter });
  expect(result.current.isSidePaneCollapsed).toBe(true);
  expect(localStorage.getItem(key)).toBe('0');
  resize(false);
  expect(result.current.isSidePaneCollapsed).toBe(false);
  act(() => result.current.setIsSidePaneCollapsed(true));
  resize(true);
  act(() => result.current.setIsSidePaneCollapsed(false));
  expect(result.current.isSidePaneCollapsed).toBe(false);
  expect(localStorage.getItem(key)).toBe('1');
  resize(false);
  expect(result.current.isSidePaneCollapsed).toBe(true);
  resize(true);
  expect(result.current.isSidePaneCollapsed).toBe(true);
  unmount();
  resize(false);
  const reopened = renderHook(useDesktopShellSidePane, { wrapper: MemoryRouter });
  expect(reopened.result.current.isSidePaneCollapsed).toBe(true);
});
