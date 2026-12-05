// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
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
