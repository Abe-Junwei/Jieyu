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
