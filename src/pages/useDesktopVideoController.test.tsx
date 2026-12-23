// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const flags = vi.hoisted(() => ({ desktopVideoSyncV1Enabled: false }));
vi.mock('../ai/config/featureFlags', () => ({ featureFlags: flags }));
import { useDesktopVideoController } from './useDesktopVideoController';

afterEach(() => {
  flags.desktopVideoSyncV1Enabled = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('does no media work when sync is explicitly disabled', () => {
  flags.desktopVideoSyncV1Enabled = false;
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const { result } = renderHook(() => useDesktopVideoController('jieyu-media://local/cap', 'one'));
  expect(result.current.element).toBeUndefined();
  expect(result.current.available).toBe(false);
  expect(result.current.failed).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});
it('ignores stale probe/events after switching manuscripts and offers explicit audio fallback', async () => {
  flags.desktopVideoSyncV1Enabled = true;
  const requests: ((value: Response) => void)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => requests.push(resolve))),
  );
  const { result, rerender } = renderHook(
    ({ id }) => useDesktopVideoController('jieyu-media://local/cap', id),
    { initialProps: { id: 'one' } },
  );
  const first = result.current.element!;
  rerender({ id: 'two' });
  const second = result.current.element!;
  expect(first).not.toBe(second);
  await act(async () => {
    requests[0]!(new Response(JSON.stringify({ hasVideo: true })));
  });
  await act(async () => {
    first.dispatchEvent(new Event('loadedmetadata'));
  });
  expect(result.current.available).toBe(false);
  await act(async () => {
    requests[1]!(new Response(JSON.stringify({ hasVideo: true })));
  });
  await act(async () => {
    second.dispatchEvent(new Event('loadedmetadata'));
  });
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(result.current.visible).toBe(true);
  act(() => result.current.useAudio());
  expect(result.current.mediaElement).toBeUndefined();
  expect(result.current.visible).toBe(false);
});

it('can restore a hidden video-only panel even when probing and decoding fail', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('probe failed')));
  const { result } = renderHook(() =>
    useDesktopVideoController('jieyu-media://local/cap', 'silent', true),
  );
  await act(async () => {
    result.current.element!.dispatchEvent(new Event('error'));
  });
  expect(result.current.failed).toBe(true);
  expect(result.current.visible).toBe(true);
  act(() => result.current.hide());
  expect(result.current.visible).toBe(false);
  expect(result.current.available).toBe(true);
  act(() => result.current.show());
  expect(result.current.visible).toBe(true);
});
