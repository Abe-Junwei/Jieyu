// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  render,
  screen,
  fireEvent,
  renderHook,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DesktopProjectSidebar } from './DesktopProjectSidebar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { useDesktopProjectSidebarController } from './useDesktopProjectSidebarController';
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
for (const fail of [false, true]) {
  it(`waits for target reads before adopting the host session, including read failure=${fail}`, async () => {
    let finishLocation!: (value: string) => void;
    const location = new Promise<string>((resolve) => {
      finishLocation = resolve;
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const adopted: string[] = [];
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      listRecentProjects: async () => ({ status: 'ok', entries: [] }),
      desktopCall: async (_id, method) => {
        if (method === 'project.location') return location;
        if (fail) throw new Error('target unavailable');
        return { project: { id: 'target', title: { und: 'Target' } } };
      },
    };
    const onOpened = (id: string) => {
      adopted.push(id);
    };
    const { result } = renderHook(() => useDesktopProjectSidebarController(host, null, onOpened), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <LocaleProvider locale="en-US">
            <ToastProvider>{children}</ToastProvider>
          </LocaleProvider>
        </QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current.recent.busy).toBe(false));
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.adopt('target-session');
    });
    expect(result.current.switching).toBe(true);
    expect(adopted).toEqual([]);
    await act(async () => {
      finishLocation('/field/target');
      await pending;
    });
    expect(adopted).toEqual(['target-session']);
    expect(result.current.switching).toBe(false);
    expect(client.getQueryData(desktopQueryKeys.location('target-session'))).toBe('/field/target');
    expect(client.getQueryState(desktopQueryKeys.overview('target-session'))?.status).toBe(
      fail ? 'error' : 'success',
    );
  });
}

for (const fail of [false, true]) {
  it(`scopes project information to the current session, open failure=${fail}`, async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const opened: string[] = [];
    const target = {
      projectId: 'other',
      absolutePath: '/field/other',
      displayTitle: { und: 'Other' },
      lastOpenedAt: '2026-12-05T00:00:00Z',
    };
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      listRecentProjects: async () => ({ status: 'ok', entries: [] }),
      openRecentProject: async () => {
        if (fail) throw new Error('busy');
        return { sessionId: 'other-session' };
      },
      desktopCall: async (id, method) =>
        method === 'project.location'
          ? id === 'current-session'
            ? '/field/current'
            : target.absolutePath
          : { project: { id, title: { und: id } } },
    };
    const onOpened = (id: string) => {
      opened.push(id);
    };
    const { result, rerender } = renderHook(
      ({ sessionId }) => useDesktopProjectSidebarController(host, sessionId, onOpened),
      {
        initialProps: { sessionId: 'current-session' },
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>
            <LocaleProvider locale="en-US">
              <ToastProvider>{children}</ToastProvider>
            </LocaleProvider>
          </QueryClientProvider>
        ),
      },
    );
    await waitFor(() => expect(result.current.recent.busy).toBe(false));
    await waitFor(() => expect(result.current.currentPath).toBe('/field/current'));
    act(() => result.current.setInfo(true));
    expect(result.current.info).toBe(true);
    act(() => result.current.setInfo(false));
    await act(async () => {
      await result.current.recent.open(target);
    });
    expect(result.current.info).toBe(false);
    await waitFor(() => expect(result.current.recent.busy).toBe(false));
    if (fail) {
      expect(opened).toEqual([]);
      expect(result.current.info).toBe(false);
      expect(result.current.currentPath).toBe('/field/current');
    } else {
      expect(opened).toEqual(['other-session']);
      rerender({ sessionId: 'other-session' });
      expect(result.current.info).toBe(false);
      act(() => result.current.setInfo(true));
      expect(result.current.info).toBe(true);
      expect(result.current.currentPath).toBe(target.absolutePath);
      act(() => result.current.setInfo(false));
      expect(result.current.info).toBe(false);
    }
  });
}

it('restores retry release in a new window without adopting the closing session or listing projects early', async () => {
  const adopted = vi.fn();
  const list = vi.fn(async () => ({ status: 'ok' as const, entries: [] }));
  const close = vi
    .fn<NonNullable<DesktopReadHost['closeProjectSession']>>()
    .mockResolvedValueOnce({ state: 'partial' })
    .mockRejectedValueOnce(Error('lost reply'));
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    listRecentProjects: list,
    desktopCall: vi.fn(),
    restoreStartupProject: async () => ({ status: 'release-pending', sessionId: 'closing' }),
    closeProjectSession: close,
    inspectProjectClose: async () => ({ state: 'closed', hasHistory: false }),
  };
  function Window() {
    const model = useDesktopProjectSidebarController(host, null, adopted);
    return (
      <DesktopProjectSidebar
        host={host}
        sessionId={null}
        model={model}
        onCreate={() => undefined}
        onReturnToOverview={() => undefined}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <LocaleProvider locale="en-US">
          <ToastProvider>
            <Window />
          </ToastProvider>
        </LocaleProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  for (let retry = 0; retry < 2; retry++) {
    const button = await screen.findByRole('button', { name: 'Retry release' });
    expect(button).toHaveFocus();
    fireEvent.click(button);
  }
  const check = await screen.findByRole('button', { name: 'Check status' });
  expect(list).not.toHaveBeenCalled();
  fireEvent.click(check);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(close.mock.calls).toEqual([
    ['closing', false],
    ['closing', false],
  ]);
  expect(list).toHaveBeenCalledTimes(1);
  expect(adopted).not.toHaveBeenCalled();
  expect(host.desktopCall).not.toHaveBeenCalled();
});
