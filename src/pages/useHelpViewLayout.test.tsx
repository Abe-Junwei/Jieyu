// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useHelpViewLayout } from './useHelpViewLayout';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('keeps an existing confirmation under help, but leaves help for a newly raised dialog', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const existing = document.createElement('div');
  existing.setAttribute('role', 'dialog');
  document.body.append(existing);
  const close = vi.fn();
  const { unmount, rerender } = renderHook(
    ({ active }) => useHelpViewLayout(active, close, '/transcription'),
    { initialProps: { active: false } },
  );
  rerender({ active: true });
  await act(async () => {
    existing.append(document.createElement('p'));
  });
  expect(close).not.toHaveBeenCalled();
  const next = document.createElement('div');
  next.setAttribute('role', 'alertdialog');
  act(() => {
    document.body.append(next);
  });
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  unmount();
  close.mockClear();
  await act(async () => {
    document.body.append(document.createElement('div'));
  });
  expect(close).not.toHaveBeenCalled();
});
