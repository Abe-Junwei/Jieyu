// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDesktopLayerView } from './useDesktopLayerView';

describe('useDesktopLayerView', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps the header fold and layer folds per manuscript across a reload', () => {
    const first = renderHook(() => useDesktopLayerView('ms-1'));
    act(() => first.result.current.toggleHeader());
    act(() => first.result.current.toggleRow('layer-a'));
    expect(first.result.current.headerFolded).toBe(true);
    first.unmount();

    const again = renderHook(() => useDesktopLayerView('ms-1'));
    expect(again.result.current.headerFolded).toBe(true);
    expect(again.result.current.fold.rows).toContain('layer-a');

    const other = renderHook(() => useDesktopLayerView('ms-2'));
    expect(other.result.current.headerFolded).toBe(false);
    expect(other.result.current.fold.rows).toEqual([]);
  });

  it('opens only the collapsed hosts that hide a moved layer', () => {
    const view = renderHook(() => useDesktopLayerView('ms-1'));
    act(() => view.result.current.toggleGroup('host'));
    act(() => view.result.current.toggleGroup('other'));
    act(() => view.result.current.reveal(['host']));
    expect(view.result.current.fold.groups).toEqual(['other']);
    act(() => view.result.current.reveal([]));
    expect(view.result.current.fold.groups).toEqual(['other']);
  });

  it('keeps compact density on this machine, not per manuscript', () => {
    const first = renderHook(() => useDesktopLayerView('ms-1'));
    expect(first.result.current.compact).toBe(false);
    act(() => first.result.current.toggleCompact());
    expect(first.result.current.compact).toBe(true);
    first.unmount();
    const again = renderHook(() => useDesktopLayerView('ms-2'));
    expect(again.result.current.compact).toBe(true);
  });
});

it('folds a narrow workspace without replacing the manuscript preference', () => {
  let notify: (entries: unknown[]) => void;
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: typeof notify) {
        notify = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.stubGlobal('innerWidth', 1024);
  try {
    const { result, unmount } = renderHook(() => useDesktopLayerView('small'));
    const resize = (width: number) => act(() => notify([{ contentRect: { width } }]));
    act(() => result.current.setWorkspace(document.createElement('div')));
    resize(1024 - 52 - 420);
    expect(result.current.headerFolded).toBe(true);
    act(() => result.current.toggleHeader());
    resize(550);
    expect(result.current.headerFolded).toBe(false);
    expect(localStorage.getItem('jieyu.desktop.layerHeaderFolded.small')).toBeNull();
    resize(640);
    expect(result.current.headerFolded).toBe(false);
    resize(639);
    expect(result.current.headerFolded).toBe(true);
    resize(1024 - 52);
    expect(result.current.headerFolded).toBe(false);
    unmount();
    expect(disconnect).toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
