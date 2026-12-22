import { viewSaveFailed, retryViewPreferences } from './desktopViewPreferences';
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
  localStorage.removeItem('jieyu-side-pane-width');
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
  expect(localStorage.getItem(key)).toBeNull();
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

it('does not overwrite an unreadable preference and retries the latest explicit change', () => {
  localStorage.setItem(key, '1');
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error('unavailable');
  });
  const { result } = renderHook(useDesktopShellSidePane, { wrapper: MemoryRouter });
  read.mockRestore();
  expect(localStorage.getItem(key)).toBe('1');
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('unavailable');
  });
  act(() => result.current.setIsSidePaneCollapsed(true));
  act(() => result.current.setIsSidePaneCollapsed(false));
  expect(viewSaveFailed()).toBe(true);
  write.mockRestore();
  retryViewPreferences();
  expect(localStorage.getItem(key)).toBe('0');
  expect(viewSaveFailed()).toBe(false);
});

it('reads back widths between the transcription and general pane minima', () => {
  localStorage.setItem('jieyu-side-pane-width', '236');
  const { result } = renderHook(useDesktopShellSidePane, {
    wrapper: ({ children }) => (
      <MemoryRouter initialEntries={['/transcription']}>{children}</MemoryRouter>
    ),
  });
  expect(result.current.sidePaneWidth).toBe(236);
});

it('keeps an explicit 272 px transcription pane on arrow resize and reopen', () => {
  localStorage.setItem('jieyu-side-pane-width', '248');
  const mount = () =>
    renderHook(useDesktopShellSidePane, {
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={['/transcription']}>{children}</MemoryRouter>
      ),
    });
  const first = mount();
  const root = document.createElement('div');
  vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1200, 800));
  first.result.current.shellBodyRef.current = root;
  act(() =>
    first.result.current.handleSidePaneResizeKeyDown({
      key: 'ArrowRight',
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as React.KeyboardEvent<HTMLDivElement>),
  );
  expect(first.result.current.sidePaneWidth).toBe(272);
  first.unmount();
  expect(mount().result.current.sidePaneWidth).toBe(272);
});
