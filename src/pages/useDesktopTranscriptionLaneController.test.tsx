// @vitest-environment jsdom
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { featureFlags } from '../ai/config/featureFlags';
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
  useDesktopTranscriptionSpeakerController: () => ({ recipients: () => ({}) }),
}));
vi.mock('./useDesktopTranscriptionMetadataController', () => ({
  useDesktopTranscriptionMetadataController: () => ({ metadata: {} }),
}));
afterEach(() => {
  cleanup();
  showToast.mockClear();
  localStorage.clear();
});

function setup(failFirst = false) {
  let resolveWrite!: () => void, rejectWrite!: (error: Error) => void;
  const write = new Promise<void>((resolve, reject) => {
    resolveWrite = resolve;
    rejectWrite = reject;
  });
  const desktopCall = vi.fn(async (_session: string, method: string) => {
    if (method === 'layers.replaceLaneLocks') return write;
    if (method === 'speakers.list' && failFirst) {
      failFirst = false;
      throw new Error('temporary');
    }
    if (method === 'speakers.list') return [{ id: 'speaker', name: '白玛' }];
    return [];
  });
  const input = {
    sessionId: 'session',
    selectUnit: vi.fn(),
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
  const initialProps: Parameters<typeof useDesktopTranscriptionLaneController>[0] = input;
  const hook = renderHook(
    (props: Parameters<typeof useDesktopTranscriptionLaneController>[0]) =>
      useDesktopTranscriptionLaneController(props),
    {
      initialProps,
    },
  );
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

it('waits for the body leave guard before cycling foreground and selection', () => {
  const run = setup();
  let proceed: (() => void) | undefined;
  const units = [
    ...run.input.layers[0]!.units,
    { id: 'second', startMs: 500, endMs: 1500, speakerId: 'other', updatedAt: '' },
  ];
  run.rerender({
    ...run.input,
    layers: [{ id: 'layer', units }],
    beforeMetadata: (_ids: readonly string[], go: () => void) => {
      proceed = go;
    },
  });
  act(() => run.result.current.setMode('layer', 'single'));
  act(() => run.result.current.cycle('layer', 'unit'));
  expect(run.result.current.layoutOf('layer')?.cards.get('unit')?.front).toBe(true);
  expect(run.input.selectUnit).not.toHaveBeenCalled();
  act(() => proceed?.());
  expect(run.result.current.layoutOf('layer')?.cards.get('second')?.front).toBe(true);
  expect(run.input.selectUnit).toHaveBeenCalledWith({ id: 'second', startTime: 0.5, endTime: 1.5 });
});

it('recovers the roster in place after initial and history refresh failures', async () => {
  const prior = featureFlags.desktopInterlocutorsEnabled;
  Object.assign(featureFlags, { desktopInterlocutorsEnabled: true });
  try {
    const run = setup(true);
    const menu = () => run.result.current.recipients('unit', ['unit']);
    async function recover() {
      await waitFor(() => expect(menu().retryRoster).toBeTypeOf('function'));
      expect(run.result.current.nameOf('speaker')).toBe('');
      act(() => menu().retryRoster?.());
      await waitFor(() => expect(run.result.current.nameOf('speaker')).toBe('白玛'));
      expect(menu().rosterLoading).toBe(false);
    }
    await recover();
    run.input.desktopCall.mockRejectedValueOnce(new Error('temporary lock lookup failure'));
    await act(async () => {
      await emitDesktopDomainEvent({ type: 'history.moved', sessionId: 'session' });
    });
    await recover();
  } finally {
    Object.assign(featureFlags, { desktopInterlocutorsEnabled: prior });
  }
});
