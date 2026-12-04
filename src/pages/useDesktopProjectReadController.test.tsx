import { MemoryRouter } from 'react-router-dom';
// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LocaleProvider } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useDesktopProjectReadController } from './useDesktopProjectReadController';

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LocaleProvider locale="en-US">{children}</LocaleProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('useDesktopProjectReadController (#401)', () => {
  it('ignores a stale manuscript load after a newer selection', async () => {
    let resolveFirst: ((value: unknown) => void) | undefined;
    let resolveSecond: ((value: unknown) => void) | undefined;
    const firstGate = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const secondGate = new Promise((resolve) => {
      resolveSecond = resolve;
    });
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ sessionId: 'session-1' }),
      desktopCall: async (_sessionId, method, args) => {
        if (method === 'manuscripts.list') {
          return [
            { id: 'ms-a', title: { zh: '甲' }, mediaId: 'm1', createdAt: '', updatedAt: '' },
            { id: 'ms-b', title: { zh: '乙' }, mediaId: 'm1', createdAt: '', updatedAt: '' },
          ];
        }
        if (method === 'layers.list') {
          const manuscriptId = (args as { manuscriptId?: string }).manuscriptId;
          if (manuscriptId === 'ms-a') await firstGate;
          if (manuscriptId === 'ms-b') await secondGate;
          return [
            {
              id: `layer-${manuscriptId}`,
              manuscriptId,
              key: 'tx',
              name: { zh: '转写' },
              tierType: 'time-aligned',
              contentType: 'transcription',
              languageId: null,
              orthographyId: null,
              parentId: null,
              sortOrder: 0,
              createdAt: '',
              updatedAt: '',
            },
          ];
        }
        if (method === 'units.list') {
          const layerId = String((args as { layerId?: string }).layerId ?? '');
          const manuscriptId = layerId.replace('layer-', '');
          return [
            {
              id: `unit-${manuscriptId}`,
              layerId,
              speakerId: null,
              parentUnitId: null,
              startMs: 0,
              endMs: 1000,
              createdAt: '',
              updatedAt: '',
              text: manuscriptId === 'ms-a' ? '甲句' : '乙句',
            },
          ];
        }
        if (method === 'notes.list') return [];
        if (method === 'projects.get' || method === 'project.get') {
          return { id: 'p1', title: { zh: '项目' } };
        }
        return [];
      },
      desktopMediaUrl: async () => ({ url: 'jieyu-media://local/token' }),
    };

    const { result } = renderHook(() => useDesktopProjectReadController(host), { wrapper });

    await act(async () => {
      result.current.openFolder();
    });
    // Open folder loads default manuscript (first list item) — release both gates for open.
    resolveFirst?.(undefined);
    resolveSecond?.(undefined);
    await waitFor(() => {
      expect(
        result.current.model?.manuscriptId === 'ms-a' ||
          result.current.model?.manuscriptId === 'ms-b',
      ).toBe(true);
    });

    // Reset gates for switch race
    let resolveA: ((value: unknown) => void) | undefined;
    let resolveB: ((value: unknown) => void) | undefined;
    const gateA = new Promise((resolve) => {
      resolveA = resolve;
    });
    const gateB = new Promise((resolve) => {
      resolveB = resolve;
    });
    host.desktopCall = async (_sessionId, method, args) => {
      if (method === 'manuscripts.list') {
        return [
          { id: 'ms-a', title: { zh: '甲' }, mediaId: 'm1', createdAt: '', updatedAt: '' },
          { id: 'ms-b', title: { zh: '乙' }, mediaId: 'm1', createdAt: '', updatedAt: '' },
        ];
      }
      if (method === 'layers.list') {
        const manuscriptId = (args as { manuscriptId?: string }).manuscriptId;
        if (manuscriptId === 'ms-a') await gateA;
        if (manuscriptId === 'ms-b') await gateB;
        return [
          {
            id: `layer-${manuscriptId}`,
            manuscriptId,
            key: 'tx',
            name: { zh: '转写' },
            tierType: 'time-aligned',
            contentType: 'transcription',
            languageId: null,
            orthographyId: null,
            parentId: null,
            sortOrder: 0,
            createdAt: '',
            updatedAt: '',
          },
        ];
      }
      if (method === 'units.list') {
        const layerId = String((args as { layerId?: string }).layerId ?? '');
        const manuscriptId = layerId.replace('layer-', '');
        return [
          {
            id: `unit-${manuscriptId}`,
            layerId,
            speakerId: null,
            parentUnitId: null,
            startMs: 0,
            endMs: 1000,
            createdAt: '',
            updatedAt: '',
            text: manuscriptId === 'ms-a' ? '甲句' : '乙句',
          },
        ];
      }
      if (method === 'notes.list') return [];
      if (method === 'projects.get' || method === 'project.get') {
        return { id: 'p1', title: { zh: '项目' } };
      }
      return [];
    };

    act(() => {
      result.current.selectManuscript('ms-a');
      result.current.selectManuscript('ms-b');
    });
    resolveB?.(undefined);
    await waitFor(() => {
      expect(result.current.model?.manuscriptId).toBe('ms-b');
      expect(result.current.model?.units[0]?.text).toBe('乙句');
    });
    resolveA?.(undefined);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.model?.manuscriptId).toBe('ms-b');
    expect(result.current.model?.units[0]?.text).toBe('乙句');
  });

  it('forgetDeletedManuscript drops the deleted selection so the next read is not the stale cache (#486)', async () => {
    let listed = [
      { id: 'ms-a', title: { zh: '甲' }, mediaId: 'm1', createdAt: '', updatedAt: '' },
      { id: 'ms-b', title: { zh: '乙' }, mediaId: 'm1', createdAt: '', updatedAt: '' },
    ];
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ sessionId: 'session-486' }),
      desktopMediaUrl: async () => ({ url: 'jieyu-media://local/token' }),
      desktopCall: async (_sessionId, method, args) => {
        if (method === 'manuscripts.list') return listed;
        if (method === 'layers.list') {
          const manuscriptId = (args as { manuscriptId?: string }).manuscriptId ?? listed[0]!.id;
          return [
            {
              id: `layer-${manuscriptId}`,
              manuscriptId,
              key: 'tx',
              name: { zh: '转写' },
              tierType: 'time-aligned',
              contentType: 'transcription',
              languageId: null,
              orthographyId: null,
              parentId: null,
              sortOrder: 0,
              createdAt: '',
              updatedAt: '',
            },
          ];
        }
        if (method === 'units.list') {
          const layerId = String((args as { layerId?: string }).layerId ?? '');
          const manuscriptId = layerId.replace('layer-', '');
          return [
            {
              id: `unit-${manuscriptId}`,
              layerId,
              speakerId: null,
              parentUnitId: null,
              startMs: 0,
              endMs: 1000,
              createdAt: '',
              updatedAt: '',
              text: manuscriptId === 'ms-b' ? '乙句' : '甲句',
            },
          ];
        }
        if (method === 'notes.list') return [];
        if (method === 'projects.get' || method === 'project.get') {
          return { id: 'p1', title: { zh: '项目' } };
        }
        return [];
      },
    };

    const { result } = renderHook(() => useDesktopProjectReadController(host, false), { wrapper });
    await act(async () => {
      result.current.openFolder();
    });
    await waitFor(() => expect(result.current.model?.manuscriptId).toBe('ms-a'));

    await act(async () => {
      result.current.selectManuscript('ms-b');
    });
    await waitFor(() => {
      expect(result.current.model?.manuscriptId).toBe('ms-b');
      expect(result.current.model?.units[0]?.text).toBe('乙句');
    });

    listed = listed.filter((row) => row.id !== 'ms-b');
    await act(async () => {
      result.current.forgetDeletedManuscript('ms-b');
    });
    await waitFor(() => {
      expect(result.current.model?.manuscriptId).toBe('ms-a');
      expect(result.current.model?.units[0]?.text).toBe('甲句');
    });
  });

  it('forgetDeletedManuscript clears the read when no manuscripts remain (#486)', async () => {
    let listed: Array<{
      id: string;
      title: Record<string, string>;
      mediaId: string;
      createdAt: string;
      updatedAt: string;
    }> = [{ id: 'ms-a', title: { zh: '甲' }, mediaId: 'm1', createdAt: '', updatedAt: '' }];
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ sessionId: 'session-1' }),
      desktopCall: async (_sessionId, method, args) => {
        if (method === 'manuscripts.list') return listed;
        if (method === 'layers.list') {
          const manuscriptId = (args as { manuscriptId?: string }).manuscriptId;
          return [
            {
              id: `layer-${manuscriptId}`,
              manuscriptId,
              key: 'tx',
              name: { zh: '转写' },
              tierType: 'time-aligned',
              contentType: 'transcription',
              languageId: null,
              orthographyId: null,
              parentId: null,
              sortOrder: 0,
              createdAt: '',
              updatedAt: '',
            },
          ];
        }
        if (method === 'units.list') {
          return [
            {
              id: 'unit-a',
              layerId: 'layer-ms-a',
              speakerId: null,
              parentUnitId: null,
              startMs: 0,
              endMs: 1000,
              createdAt: '',
              updatedAt: '',
              text: '甲句',
            },
          ];
        }
        if (method === 'notes.list') return [];
        if (method === 'projects.get' || method === 'project.get') {
          return { id: 'p1', title: { zh: '项目' } };
        }
        return [];
      },
      desktopMediaUrl: async () => ({ url: 'jieyu-media://local/token' }),
    };

    const { result } = renderHook(() => useDesktopProjectReadController(host, false), { wrapper });
    await act(async () => {
      result.current.openFolder();
    });
    await waitFor(() => expect(result.current.model?.manuscriptId).toBe('ms-a'));

    listed = [];
    await act(async () => {
      result.current.forgetDeletedManuscript('ms-a');
    });
    await waitFor(() => {
      expect(result.current.model?.manuscriptId ?? null).toBeNull();
      expect(result.current.model?.manuscripts ?? []).toEqual([]);
    });
  });
});
