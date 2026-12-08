/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useDesktopSourceAlignment } from './useDesktopSourceAlignment';

const stored = {
  id: 'align-1',
  manuscriptId: 'm',
  originalAssetId: 'old',
  targetAssetId: 'new',
  offsetMs: 400,
  revision: 2,
};

function hostFor(handler: (method: string, args: Record<string, unknown>) => unknown) {
  return {
    desktopCall: vi.fn(async (_sessionId: string, method: string, args: unknown) =>
      handler(method, args as Record<string, unknown>),
    ),
  } as unknown as DesktopReadHost;
}

function renderAlignment(host: DesktopReadHost, manuscriptId: string | null = 'm', enabled = true) {
  return renderHook(
    ({ id }: { id: string | null }) =>
      useDesktopSourceAlignment({
        enabled,
        sessionId: 's',
        manuscriptId: id,
        host,
        refresh: async () => undefined,
        watch: '',
      }),
    { initialProps: { id: manuscriptId } },
  );
}

describe('useDesktopSourceAlignment', () => {
  it('reloads the stored offset when the manuscript is opened again', async () => {
    const host = hostFor((method) => {
      if (method === 'manuscripts.readSourceAlignment') return stored;
      if (method === 'history.state') return { undo: [{ kind: 'sourceAlignment' }], redo: [] };
      return null;
    });
    const { result, rerender } = renderAlignment(host, null);
    expect(result.current.pending).toBe(false);
    rerender({ id: 'm' });
    await waitFor(() => expect(result.current.pending).toBe(true));
    expect(result.current.displayOffsetMs).toBe(400);
    expect(result.current.undoBlocked).toBe(true);
  });

  it('autosaves a finished step, keeps a failed offset, and retries with the same operation', async () => {
    const saves: string[] = [];
    const host = hostFor((method, args) => {
      if (method === 'manuscripts.readSourceAlignment')
        return { ...stored, offsetMs: 0, revision: 0 };
      if (method === 'history.state') return { undo: [{ kind: 'sourceAlignment' }], redo: [] };
      if (method === 'units.inspectEdit') return { status: 'conflict' };
      if (method === 'manuscripts.saveSourceAlignment') {
        saves.push(String(args.operationId));
        if (saves.length === 1) throw new Error('disk');
        return { ...stored, offsetMs: args.offsetMs, revision: 1 };
      }
      throw new Error(method);
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.gesture?.nudge(1000));
    await waitFor(() => expect(result.current.saveFailed).toBe(true));
    expect(result.current.displayOffsetMs).toBe(1000);
    expect(result.current.unsaved).toBe(true);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.unsaved).toBe(false));
    expect(result.current.saveFailed).toBe(false);
    expect(saves).toEqual([saves[0], saves[0]]);
    expect(result.current.displayOffsetMs).toBe(1000);
  });

  it('lets Esc drop the drag without saving or cancelling the alignment', async () => {
    const methods: string[] = [];
    const host = hostFor((method) => {
      methods.push(method);
      if (method === 'manuscripts.readSourceAlignment')
        return { ...stored, offsetMs: 0, revision: 0 };
      if (method === 'history.state') return { undo: [{ kind: 'text' }], redo: [] };
      return null;
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.canUndo).toBe(true));
    act(() => result.current.gesture?.begin(0, 100));
    act(() => result.current.gesture?.move(100, 100));
    expect(result.current.displayOffsetMs).toBe(1000);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.displayOffsetMs).toBe(0);
    expect(result.current.dragging).toBe(false);
    expect(methods).not.toContain('manuscripts.saveSourceAlignment');
    expect(methods).not.toContain('manuscripts.cancelSourceAlignment');
  });

  it('does not replay history while the alignment frame is on top, and does when text is', async () => {
    let kind = 'sourceAlignment';
    const methods: string[] = [];
    const host = hostFor((method) => {
      methods.push(method);
      if (method === 'manuscripts.readSourceAlignment') return stored;
      if (method === 'history.state') return { undo: [{ kind }], redo: [] };
      if (method === 'units.undo') return {};
      return null;
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.undoBlocked).toBe(true));
    await act(async () => {
      await result.current.undo();
    });
    expect(methods).not.toContain('units.undo');
    kind = 'text';
    const { result: text } = renderAlignment(host);
    await waitFor(() => expect(text.current.canUndo).toBe(true));
    await act(async () => {
      await text.current.undo();
    });
    expect(methods).toContain('units.undo');
  });

  it('keeps the original operation when another step happens before the outcome is known', async () => {
    const saves: Array<{ id: string; offset: number; revision: number }> = [];
    const host = hostFor((method, args) => {
      if (method === 'manuscripts.readSourceAlignment')
        return { ...stored, offsetMs: 0, revision: 0 };
      if (method === 'history.state') return { undo: [], redo: [] };
      if (method === 'units.inspectEdit') return { status: 'conflict' };
      if (method === 'manuscripts.saveSourceAlignment') {
        saves.push({
          id: String(args.operationId),
          offset: Number(args.offsetMs),
          revision: Number(args.expectedRevision),
        });
        if (saves.length === 1) throw new Error('disk');
        return { ...stored, offsetMs: args.offsetMs, revision: saves.length };
      }
      throw new Error(method);
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.gesture?.nudge(100));
    await waitFor(() => expect(result.current.saveFailed).toBe(true));
    act(() => result.current.gesture?.nudge(100));
    expect(saves).toHaveLength(1);
    expect(result.current.displayOffsetMs).toBe(200);
    expect(result.current.saveFailed).toBe(true);
    act(() => result.current.retry());
    await waitFor(() => expect(saves).toHaveLength(3));
    expect(saves[1]).toMatchObject({ id: saves[0]?.id, offset: 100, revision: 0 });
    expect(saves[2]?.offset).toBe(200);
    expect(saves[2]?.id).not.toBe(saves[0]?.id);
    expect(saves[2]?.revision).toBe(2);
    expect(result.current.displayOffsetMs).toBe(200);
    expect(result.current.unsaved).toBe(false);
  });

  it('restores the failed offset when Esc cancels a later drag, and retry resends it', async () => {
    const saves: string[] = [];
    const host = hostFor((method, args) => {
      if (method === 'manuscripts.readSourceAlignment')
        return { ...stored, offsetMs: 0, revision: 0 };
      if (method === 'history.state') return { undo: [], redo: [] };
      if (method === 'units.inspectEdit') return { status: 'conflict' };
      if (method === 'manuscripts.saveSourceAlignment') {
        saves.push(String(args.operationId));
        if (saves.length === 1) throw new Error('disk');
        return { ...stored, offsetMs: args.offsetMs, revision: 1 };
      }
      throw new Error(method);
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.gesture?.nudge(1000));
    await waitFor(() => expect(result.current.saveFailed).toBe(true));
    act(() => result.current.gesture?.begin(0, 100));
    act(() => result.current.gesture?.move(50, 100));
    expect(result.current.displayOffsetMs).toBe(1500);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.displayOffsetMs).toBe(1000);
    expect(result.current.dragging).toBe(false);
    expect(result.current.saveFailed).toBe(true);
    expect(saves).toHaveLength(1);
    act(() => result.current.retry());
    await waitFor(() => expect(saves).toHaveLength(2));
    expect(saves[1]).toBe(saves[0]);
  });

  it('drops a stale rejection and shows the stored offset instead of retrying forever', async () => {
    let reads = 0;
    const host = hostFor((method) => {
      if (method === 'manuscripts.readSourceAlignment')
        return reads++ === 0
          ? { ...stored, offsetMs: 0, revision: 0 }
          : { ...stored, offsetMs: 300, revision: 3 };
      if (method === 'history.state') return { undo: [], redo: [] };
      if (method === 'units.inspectEdit') return { status: 'not-submitted' };
      if (method === 'manuscripts.saveSourceAlignment')
        throw new Error('source alignment revision is stale');
      throw new Error(method);
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.gesture?.nudge(1000));
    await waitFor(() => expect(result.current.actionError).toBe('saveRejected'));
    expect(result.current.saveFailed).toBe(false);
    await waitFor(() => expect(result.current.displayOffsetMs).toBe(300));
  });

  it('keeps cancel available after an unknown save failure and discards the unsaved offset', async () => {
    const cancels: unknown[] = [];
    const host = hostFor((method, args) => {
      if (method === 'manuscripts.readSourceAlignment')
        return { ...stored, offsetMs: 0, revision: 0 };
      if (method === 'history.state') return { undo: [], redo: [] };
      if (method === 'manuscripts.saveSourceAlignment') throw new Error('disk');
      if (method === 'manuscripts.cancelSourceAlignment') {
        cancels.push(args);
        return null;
      }
      throw new Error(method);
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.gesture?.nudge(1000));
    await waitFor(() => expect(result.current.saveFailed).toBe(true));
    await act(() => result.current.cancelAlignment());
    expect(cancels).toHaveLength(1);
  });

  it('blocks ordinary undo when the history read fails', async () => {
    const host = hostFor((method) => {
      if (method === 'manuscripts.readSourceAlignment') return stored;
      throw new Error(method);
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    await waitFor(() => expect(result.current.undoBlocked).toBe(true));
  });

  it('accumulates keyboard steps that arrive before the first save returns', async () => {
    const writes: number[] = [];
    const host = hostFor((method, args) => {
      if (method === 'manuscripts.readSourceAlignment')
        return { ...stored, offsetMs: 0, revision: 0 };
      if (method === 'history.state') return { undo: [], redo: [] };
      if (method === 'manuscripts.saveSourceAlignment') {
        writes.push(Number(args.offsetMs));
        return { ...stored, offsetMs: args.offsetMs, revision: writes.length };
      }
      return null;
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => {
      result.current.gesture?.nudge(100);
      result.current.gesture?.nudge(100);
      result.current.gesture?.nudge(100);
    });
    await waitFor(() => {
      expect(result.current.displayOffsetMs).toBe(300);
      expect(result.current.unsaved).toBe(false);
    });
    expect(writes.at(-1)).toBe(300);
  });

  it('does not complete or leave while a failed offset is still unsaved', async () => {
    const methods: string[] = [];
    const host = hostFor((method, args) => {
      methods.push(method);
      if (method === 'manuscripts.readSourceAlignment')
        return { ...stored, offsetMs: 0, revision: 0 };
      if (method === 'history.state') return { undo: [], redo: [] };
      if (method === 'units.inspectEdit') return { status: 'conflict' };
      if (method === 'manuscripts.saveSourceAlignment') throw new Error('disk');
      if (method === 'manuscripts.completeSourceAlignment') return {};
      return args;
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.gesture?.nudge(1000));
    await waitFor(() => expect(result.current.saveFailed).toBe(true));
    let left = false;
    let stayed = false;
    await act(async () => {
      result.current.leave(
        () => {
          left = true;
        },
        () => {
          stayed = true;
        },
      );
      await result.current.completeAlignment();
    });
    expect(left).toBe(false);
    expect(stayed).toBe(true);
    expect(methods).not.toContain('manuscripts.completeSourceAlignment');
    expect(result.current.displayOffsetMs).toBe(1000);
    expect(result.current.saveFailed).toBe(true);
  });

  it('shows the completion failure and keeps the pending row', async () => {
    const host = hostFor((method) => {
      if (method === 'manuscripts.readSourceAlignment') return stored;
      if (method === 'history.state') return { undo: [], redo: [] };
      if (method === 'units.inspectEdit') return { status: 'not-submitted' };
      if (method === 'manuscripts.completeSourceAlignment')
        throw new Error('source alignment completion needs a range decision');
      return null;
    });
    const { result } = renderAlignment(host);
    await waitFor(() => expect(result.current.pending).toBe(true));
    await act(async () => {
      await result.current.completeAlignment();
    });
    expect(result.current.pending).toBe(true);
    expect(result.current.actionError).toContain('range decision');
  });

  it('reads the pending row again when the watched recording changes', async () => {
    let ready = false;
    const host = hostFor((method) => {
      if (method === 'manuscripts.readSourceAlignment') return ready ? stored : null;
      if (method === 'history.state') return { undo: [], redo: [] };
      return null;
    });
    const { result, rerender } = renderHook(
      ({ watch }: { watch: string }) =>
        useDesktopSourceAlignment({
          enabled: true,
          sessionId: 's',
          manuscriptId: 'm',
          host,
          refresh: async () => undefined,
          watch,
        }),
      { initialProps: { watch: 'asset-a' } },
    );
    await waitFor(() => expect(host.desktopCall).toHaveBeenCalled());
    ready = true;
    rerender({ watch: 'asset-b' });
    await waitFor(() => expect(result.current.pending).toBe(true));
    expect(result.current.displayOffsetMs).toBe(400);
  });
});

it('drains each keyboard step against the originating manuscript across a delayed reply and switch', async () => {
  let resume!: () => void;
  const writes: Array<[string, number, number]> = [];
  const host = hostFor(async (method, args) => {
    const id = String(args.manuscriptId);
    const row = { ...stored, id: 'alignment-' + id, manuscriptId: id, offsetMs: 0, revision: 0 };
    if (method === 'history.state') return { undo: [], redo: [] };
    if (method.endsWith('readSourceAlignment')) return row;
    if (method.endsWith('saveSourceAlignment')) {
      writes.push([id, Number(args.offsetMs), Number(args.expectedRevision)]);
      if (writes.length === 1)
        await new Promise<void>((resolve) => {
          resume = resolve;
        });
      return { ...row, offsetMs: args.offsetMs, revision: writes.length };
    }
    throw Error(method);
  });
  const { result, rerender } = renderAlignment(host, 'A');
  await waitFor(() => expect(result.current.pending).toBe(true));
  act(() => result.current.gesture?.nudge(10));
  await waitFor(() => expect(writes.length).toBe(1));
  act(() => {
    result.current.gesture?.nudge(10);
    result.current.gesture?.nudge(10);
  });
  rerender({ id: 'B' });
  await waitFor(() => expect(result.current.alignment?.manuscriptId).toBe('B'));
  await act(async () => resume());
  expect(writes).toEqual([
    ['A', 10, 0],
    ['A', 20, 1],
    ['A', 30, 2],
  ]);
  expect(result.current.displayOffsetMs).toBe(0);
});
