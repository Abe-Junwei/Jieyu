/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { DesktopTextDraft } from '../desktop/desktopTextDraft';
import { useDesktopDraftChannel } from '../desktop/useDesktopDraftChannel';
import { useTextLayoutDraft } from './useTextLayoutDraft';

afterEach(() => {
  vi.useRealTimers();
});

it('keeps typing live, bounds reflow during a burst and drops pending work on switch or clear', async () => {
  vi.useFakeTimers();
  const channel = renderHook(() => useDesktopDraftChannel(true));
  const source = channel.result.current.source;
  const layout = renderHook(() => useTextLayoutDraft(source, 'a'));
  const publish = (draft: DesktopTextDraft | null) =>
    act(() => channel.result.current.show(draft, true));
  await publish({ unitId: 'a', text: '甲' });
  await act(() => vi.advanceTimersByTime(60));
  await publish({ unitId: 'a', text: '甲乙' });
  expect(source?.getSnapshot()?.text).toBe('甲乙');
  expect(layout.result.current).toBeNull();
  await act(() => vi.advanceTimersByTime(20));
  expect(layout.result.current?.text).toBe('甲乙');
  await publish({ unitId: 'a', text: '甲乙丙' });
  await publish({ unitId: 'b', text: '切换' });
  expect(layout.result.current?.text).toBe('切换');
  await publish({ unitId: 'a', text: '清空前' });
  await publish(null);
  expect(layout.result.current).toBeNull();
  await act(() => vi.advanceTimersByTime(100));
  expect(layout.result.current).toBeNull();
  layout.unmount();
  channel.unmount();
});

it('cancels scheduled layout work on editor exit and unmount', async () => {
  vi.useFakeTimers();
  const channel = renderHook(() => useDesktopDraftChannel(true));
  const source = channel.result.current.source;
  const layout = renderHook((editing: string | null) => useTextLayoutDraft(source, editing), {
    initialProps: 'a' as string | null,
  });
  const pending = { unitId: 'a', text: '未离开' };
  const before = vi.getTimerCount();
  await act(() => channel.result.current.show(pending, true));
  expect(vi.getTimerCount()).toBe(before + 1);
  layout.rerender(null);
  expect(layout.result.current).toEqual(pending);
  expect(vi.getTimerCount()).toBe(before);
  layout.rerender('a');
  await act(() => channel.result.current.show({ ...pending, text: '重开' }, true));
  expect(vi.getTimerCount()).toBe(before + 1);
  layout.unmount();
  expect(vi.getTimerCount()).toBe(before);
  channel.unmount();
});
