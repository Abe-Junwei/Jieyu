// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDesktopTranscriptionLaneController } from './useDesktopTranscriptionLaneController';

const { showToast, toast } = vi.hoisted(() => {
  const showToast = vi.fn();
  return { showToast, toast: { showToast } };
});
vi.mock('../contexts/ToastContext', () => ({ useToast: () => toast }));
vi.mock('../i18n', async (original) => ({
  ...(await original<typeof import('../i18n')>()),
  useLocale: () => 'zh-CN',
}));
vi.mock('./useDesktopTranscriptionSpeakerController', () => ({
  useDesktopTranscriptionSpeakerController: () => ({}),
}));
vi.mock('./useDesktopTranscriptionMetadataController', () => ({
  useDesktopTranscriptionMetadataController: () => ({ metadata: {} }),
}));
afterEach(() => {
  cleanup();
  showToast.mockClear();
  localStorage.clear();
});

function setup() {
  let resolveWrite!: () => void, rejectWrite!: (error: Error) => void;
  const write = new Promise<void>((resolve, reject) => {
    resolveWrite = resolve;
    rejectWrite = reject;
  });
  const desktopCall = vi.fn(async (_session: string, method: string) => {
    if (method === 'layers.replaceLaneLocks') return write;
    if (method === 'speakers.list') return [{ id: 'speaker', name: '白玛' }];
    return [];
  });
  const input = {
    sessionId: 'session',
    desktopCall,
    manuscriptId: 'manuscript',
    selectedUnitId: 'unit',
    layers: [
      {
        id: 'layer',
        units: [{ id: 'unit', startMs: 0, endMs: 1000, speakerId: 'speaker', updatedAt: '' }],
      },
    ],
    refresh: async () => undefined,
  };
  const hook = renderHook((props) => useDesktopTranscriptionLaneController(props), {
    initialProps: input,
  });
  act(() => hook.result.current.setMode('layer', 'one-per-speaker'));
  return { ...hook, input, resolveWrite, rejectWrite };
}

it('shows the visible row number only after the lock finishes', async () => {
  const run = setup();
  await waitFor(() => expect(run.result.current.nameOf('speaker')).toBe('白玛'));
  act(() => run.result.current.lock('layer'));
  expect(showToast.mock.calls.some((call) => call[1] === 'success')).toBe(false);
  await act(async () => run.resolveWrite());
  await waitFor(() => expect(showToast).toHaveBeenCalledWith('已锁定到第 1 行', 'success'));
});

it('does not show success after a rejected write or after switching manuscripts', async () => {
  const failed = setup();
  act(() => failed.result.current.lock('layer'));
  await act(async () => failed.rejectWrite(new Error('write rejected')));
  await waitFor(() => expect(showToast.mock.calls.some((call) => call[1] === 'error')).toBe(true));
  expect(showToast.mock.calls.some((call) => call[1] === 'success')).toBe(false);
  failed.unmount();
  showToast.mockClear();
  const moved = setup();
  act(() => moved.result.current.lock('layer'));
  moved.rerender({ ...moved.input, manuscriptId: 'another' });
  await act(async () => moved.resolveWrite());
  expect(showToast.mock.calls.some((call) => call[1] === 'success')).toBe(false);
});
