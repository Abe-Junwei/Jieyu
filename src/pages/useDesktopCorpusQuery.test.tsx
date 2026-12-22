// @vitest-environment jsdom
import { QingEmptyContext } from '../components/QingEmpty';
import { DesktopCorpusQueryPanel } from './DesktopCorpusQueryPanel';
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useDesktopCorpusQuery } from './useDesktopCorpusQuery';

const queryCorpus = vi.fn();

vi.mock('../app/desktopProjectReadPageAccess', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../app/desktopProjectReadPageAccess')>();
  return {
    ...actual,
    createDesktopClient: () => ({
      queryCorpus,
    }),
  };
});

vi.mock('../i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../i18n')>();
  return {
    ...actual,
    useLocale: () => 'en-US' as const,
    t: (_locale: string, key: string) => key,
  };
});

function item(unitId: string) {
  return {
    manuscriptId: 'ms',
    layerId: 'ly',
    unitId,
    sortOrder: Number(unitId.replace(/\D/g, '') || 0),
    startTime: Number(unitId.replace(/\D/g, '') || 0),
    endTime: 1,
    text: unitId,
    textSpans: [],
    hits: [],
  };
}

describe('useDesktopCorpusQuery (#406)', () => {
  beforeEach(() => {
    queryCorpus.mockReset();
  });

  it('shows Qing search artwork only for a successful empty query', async () => {
    queryCorpus
      .mockResolvedValueOnce({ items: [], hasMore: false })
      .mockRejectedValueOnce(new Error('query'));
    const host = { desktopCall: vi.fn() } as unknown as DesktopReadHost;
    const view = render(
      <QingEmptyContext.Provider value={true}>
        <DesktopCorpusQueryPanel host={host} sessionId="session" onLocate={vi.fn()} />
      </QingEmptyContext.Provider>,
    );
    const search = view.getByRole('button', { name: 'app.desktopRead.querySearch' });
    expect(view.container.querySelector('[data-qing-empty]')).toBeNull();
    fireEvent.click(search);
    await waitFor(() =>
      expect(view.container.querySelector('[data-qing-empty="search"]')).toBeTruthy(),
    );
    fireEvent.click(search);
    expect(view.container.querySelector('[data-qing-empty]')).toBeNull();
    await view.findByRole('alert');
    expect(view.container.querySelector('[data-qing-empty]')).toBeNull();
    view.unmount();
  });

  it('loads more with the committed filters after the draft changes', async () => {
    queryCorpus
      .mockResolvedValueOnce({
        items: [item('u1')],
        hasMore: true,
      })
      .mockResolvedValueOnce({
        items: [item('u2')],
        hasMore: false,
      });

    const host = { desktopCall: vi.fn() } as unknown as DesktopReadHost;
    const { result } = renderHook(() => useDesktopCorpusQuery(host, 'session-1'));

    await act(async () => {
      result.current.setText('alpha');
    });
    await act(async () => {
      result.current.search();
    });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(queryCorpus).toHaveBeenLastCalledWith(
      'session-1',
      expect.objectContaining({ text: 'alpha', limit: 20 }),
    );

    await act(async () => {
      result.current.setText('beta');
    });
    await act(async () => {
      result.current.more();
    });
    await waitFor(() =>
      expect(result.current.items.map((row) => row.unitId)).toEqual(['u1', 'u2']),
    );
    expect(queryCorpus).toHaveBeenLastCalledWith(
      'session-1',
      expect.objectContaining({
        text: 'alpha',
        cursor: {
          manuscriptId: 'ms',
          layerId: 'ly',
          startTime: 1,
          sortOrder: 1,
          unitId: 'u1',
        },
      }),
    );
    expect(queryCorpus.mock.calls.at(-1)?.[1]).not.toEqual(
      expect.objectContaining({ text: 'beta' }),
    );
  });
});

it('ignores obsolete completions both during and after a newer search', async () => {
  const host = { desktopCall: vi.fn() } as unknown as DesktopReadHost;
  const { result } = renderHook(() => useDesktopCorpusQuery(host, 's'));
  let first!: () => void, late!: () => void;
  queryCorpus
    .mockReset()
    .mockReturnValueOnce(
      new Promise((resolve) => {
        first = () => resolve({ items: [], hasMore: false });
      }),
    )
    .mockReturnValueOnce(
      new Promise((_, reject) => {
        late = () => reject(Error());
      }),
    );
  act(() => {
    result.current.search();
    result.current.search();
  });
  await act(async () => first());
  expect(result.current.pending).toBe(true);
  queryCorpus.mockResolvedValueOnce({ items: [item('u2')], hasMore: true });
  await act(async () => result.current.search());
  await act(async () => late());
  expect(result.current.error).toBe('');
  expect(result.current.items).toEqual([item('u2')]);
  expect(result.current.hasMore).toBe(true);
});
