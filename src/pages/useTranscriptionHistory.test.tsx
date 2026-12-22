// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useLayoutEffect, useReducer } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useTranscriptionHistory } from './useTranscriptionHistory';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
function fixture(
  call: (session: string, method: string, args: unknown) => Promise<unknown>,
  refresh = vi.fn(async () => {}),
  controls?: {
    saving: boolean;
    notes: unknown;
    leave: (go: () => void) => void;
    update?: () => void;
  },
) {
  const host = { desktopCall: call, projectReadEnabled: true } as unknown as DesktopReadHost;
  let step!: ReturnType<typeof useTranscriptionHistory>['step'];
  function Harness() {
    const [, update] = useReducer((n: number) => n + 1, 0);
    if (controls) controls.update = update;
    const history = useTranscriptionHistory({
      read: {
        sessionId: 'session',
        model: null,
        historyManuscriptId: 'shown',
        refresh,
        notes: controls?.notes,
      },
      host,
      playback: { isPlaying: false, togglePlayback: vi.fn() },
      saving: controls?.saving ?? false,
      leave: controls?.leave ?? ((go) => go()),
      disabled: false,
      blockUndo: false,
    });
    useLayoutEffect(() => {
      step = history.step;
      history.gate.current = (show) => show(vi.fn());
    });
    return (
      <>
        {history.toolbar}
        {history.recovery}
      </>
    );
  }
  render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <Harness />
      </ToastProvider>
    </LocaleProvider>,
  );
  return () => step('undo');
}
const state = (id = 'shown', shared = false) => ({
  scopeId: 'manuscript/' + id,
  undo: [
    {
      frameId: id,
      scopeIds: shared ? ['manuscript/shown', 'manuscript/other'] : ['manuscript/shown'],
    },
  ],
  redo: [],
});
it('keeps the displayed scope when a manuscript is absent, serializes the shortcut with the button, then only re-reads on refresh failure', async () => {
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const writes: unknown[] = [];
  const refresh = vi.fn(async () => {}).mockRejectedValueOnce(Error('offline'));
  const shortcut = fixture(async (_, method, args) => {
    if (method === 'history.state') return state();
    writes.push(args);
    await waiting;
    return {};
  }, refresh);
  const button = screen.getByRole('button', { name: /^Undo/ });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  act(() => shortcut());
  expect(writes).toEqual([expect.objectContaining({ manuscriptId: 'shown', reportStale: true })]);
  await act(async () => {
    finish();
    await waiting;
  });
  const retry = await screen.findByRole('button', { name: 'Reload' });
  act(() => shortcut());
  fireEvent.click(retry);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(writes).toHaveLength(1);
});
it('checks all participating stack tops before enabling a shared action', async () => {
  const call = vi.fn(async (_session: string, _method: string, args: unknown) => {
    const other = (args as { scopeId: string }).scopeId === 'manuscript/other';
    return state(other ? 'other' : 'shown', !other);
  });
  fixture(call);
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith('session', 'history.state', { scopeId: 'manuscript/other' }),
  );
  expect(screen.getByRole('button', { name: /^Undo/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /^Operation history/ })).toBeEnabled();
});
it.each([true, false])(
  'carries one new shortcut through a confirmed write only after readback succeeds (%s)',
  async (ok) => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writes: unknown[] = [];
    const refresh = vi.fn(async () => {
      await hold;
      if (!ok) throw Error('offline');
    });
    const shortcut = fixture(async (_, method, args) => {
      if (method === 'history.state') return state();
      writes.push(args);
      return {};
    }, refresh);
    await act(async () => shortcut());
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    act(() => {
      shortcut();
      shortcut();
    });
    expect(writes).toHaveLength(1);
    await act(async () => {
      release();
      await hold;
    });
    expect(writes).toHaveLength(ok ? 2 : 1);
  },
);

it.each(['undo', 'open'])(
  'refreshes undo on notes alone and resumes %s after saving',
  async (action) => {
    let resume!: () => void;
    const controls = {
      saving: false,
      notes: [] as string[],
      update: () => {},
      leave: (go: () => void) => {
        controls.saving = true;
        controls.update();
        resume = go;
      },
    };
    const write = vi.fn(async () => ({}));
    const undo = fixture(
      async (_, method) => {
        if (method === 'history.state')
          return controls.notes.length ? state() : { ...state(), undo: [] };
        if (method === 'history.readSummary')
          return {
            scopeId: 'manuscript/shown',
            sessionId: 'session',
            epoch: 1,
            current: null,
            scopes: [],
            revisions: {},
            rows: [],
          };
        return write();
      },
      undefined,
      controls,
    );
    const button = screen.getByRole('button', { name: /^Undo/ });
    await act(async () => {});
    expect(button).toBeDisabled();
    act(() => {
      controls.notes = ['note'];
      controls.update();
    });
    await waitFor(() => expect(button).toBeEnabled());
    if (action === 'undo') act(() => undo());
    else fireEvent.click(screen.getByRole('button', { name: /^Operation history/ }));
    expect(button).toBeDisabled();
    act(() => {
      controls.saving = false;
      controls.update();
      resume();
    });
    if (action === 'open') {
      expect(await screen.findByRole('dialog')).toBeTruthy();
      expect(write).not.toHaveBeenCalled();
      return;
    }
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
  },
);
