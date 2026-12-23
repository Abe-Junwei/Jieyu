/** @vitest-environment jsdom */
import type { PropsWithChildren } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it } from 'vitest';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useDesktopProjectReadQueries } from './useDesktopProjectReadQueries';

afterEach(cleanup);

it('marks the previous layer as pending while a newly selected layer is still loading', async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let delay = false;
  const layers = [
    { id: 'a', tierType: 'time-aligned', contentType: 'transcription' },
    { id: 'b', tierType: 'time-aligned', contentType: 'transcription' },
  ];
  const host = {
    projectReadEnabled: true,
    desktopCall: async (_sessionId: string, method: string) => {
      if (method === 'manuscripts.list') return [{ id: 'm', mediaId: null }];
      if (method === 'layers.list') {
        if (delay) await pending;
        return layers;
      }
      if (method === 'layers.listLinks' || method === 'notes.list' || method === 'points.list')
        return [];
      if (method === 'units.list') return [];
      if (method === 'project.get') return { title: { und: 'Story' } };
      throw new Error(`unexpected ${method}`);
    },
    desktopMediaUrl: async () => ({ url: '' }),
    chooseDesktopFolder: async () => ({ cancelled: true as const }),
  } as DesktopReadHost;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () =>
      useDesktopProjectReadQueries(host, 'session', false, {
        manuscriptId: 'm',
        layerId: 'a',
      }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.model?.layerId).toBe('a'));
  delay = true;
  act(() => result.current.selectManuscript('m', 'b'));
  expect(result.current.model?.layerId).toBe('a');
  expect(result.current.selectionPending).toBe(true);
  release();
  await waitFor(() => expect(result.current.model?.layerId).toBe('b'));
  expect(result.current.selectionPending).toBe(false);
});

it.each([
  ['manuscriptCreate', undefined, true],
  ['manuscriptDelete', undefined, false],
  ['manuscriptCreate', 'deep-link', false],
] as const)(
  'missing manuscript after %s with layer %s only permits a recoverable creation',
  async (kind, layerId, recoverable) => {
    let restored = false;
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      desktopMediaUrl: async () => ({ url: '' }),
      chooseDesktopFolder: async () => ({ cancelled: true as const }),
      desktopCall: async (_sessionId: string, method: string) => {
        if (method === 'manuscripts.list') return restored ? [{ id: 'm', mediaId: null }] : [];
        if (method === 'history.readSummary')
          return {
            current: null,
            rows: [{ kind }],
            scopes: [{ scopeId: 'manuscript/m', deleted: true }],
          };
        if (method === 'project.get') return { title: { und: 'Story' } };
        return [];
      },
    };
    const client = new QueryClient();
    const { result } = renderHook(
      () => useDesktopProjectReadQueries(host, 'session', false, { manuscriptId: 'm', layerId }),
      {
        wrapper: ({ children }: PropsWithChildren) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    if (!recoverable) {
      await waitFor(() => expect(result.current.loadFailed).toBe(true));
      return;
    }
    await waitFor(() => expect(result.current.model?.manuscriptId).toBeNull());
    expect(result.current.historyManuscriptId).toBe('m');
    restored = true;
    await act(() => result.current.refetch('session'));
    await waitFor(() => expect(result.current.model?.manuscriptId).toBe('m'));
  },
);

it('loads the converted spelling once, refreshes notes, and ignores superseded navigation', async () => {
  let reads = 0,
    notes = 0,
    fail = false;
  const host = {
    projectReadEnabled: true,
    desktopCall: async (_id: string, method: string, args: { layerId?: string }) => {
      if (method === 'manuscripts.list') return [{ id: 'm', mediaId: null }];
      if (method === 'layers.list') {
        reads++;
        if (fail) throw new Error('read interrupted');
        return ['a', 'b', 'c'].map((id) => ({
          id,
          tierType: id === 'a' ? 'time-aligned' : 'symbolic-association',
          contentType: 'transcription',
        }));
      }
      if (method === 'units.list') return [{ id: 'shared', text: args.layerId }];
      if (method === 'notes.list') notes++;
      if (method === 'project.get') return { title: { und: 'Story' } };
      return [];
    },
  } as unknown as DesktopReadHost;
  const client = new QueryClient();
  const { result } = renderHook(
    () => useDesktopProjectReadQueries(host, 'session', false, { manuscriptId: 'm', layerId: 'a' }),
    {
      wrapper: ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.model?.layerId).toBe('a'));
  const before = notes;
  await act(async () => {
    await result.current.selectConvertedLayer('b', () => true);
  });
  await waitFor(() => expect(result.current.model?.layerId).toBe('b'));
  expect(result.current.model?.units[0]?.text).toBe('b');
  expect(reads).toBe(2);
  expect(notes).toBeGreaterThan(before);
  await act(async () => {
    const pending = result.current.selectConvertedLayer('c', () => true);
    result.current.selectManuscript('m', 'b');
    expect(await pending).toBe(false);
  });
  expect(result.current.model?.layerId).toBe('b');
  fail = true;
  await act(async () => {
    await expect(result.current.selectConvertedLayer('a', () => true)).rejects.toThrow(
      'read interrupted',
    );
  });
  expect(result.current.model?.layerId).toBe('b');
  fail = false;
  await act(async () => {
    await result.current.selectConvertedLayer('a', () => true);
  });
  expect(result.current.model?.layerId).toBe('a');
  expect(result.current.model?.units[0]?.text).toBe('a');
});
