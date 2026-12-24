// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ProjectHistorySession } from './ProjectHistorySession';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
});

it.each(['unmount', 'switch', 'modal'])(
  'cancels a pending history read on %s before issuing the write',
  async (cause) => {
    rememberOpenProjectSession('s');
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const call = vi.fn(async (_id: string, method: string) => {
      if (method !== 'history.state') throw Error('Unexpected write');
      await hold;
      return {
        scopeId: 'project/p',
        revision: 1,
        undo: [{ frameId: 'a', scopeIds: ['project/p'] }],
      };
    });
    const host = { desktopCall: call, projectReadEnabled: true } as unknown as DesktopReadHost;
    const view = render(
      <LocaleProvider locale="en-US">
        <ToastProvider>
          <ProjectHistorySession
            host={host}
            sessionId="s"
            projectId="p"
            info={false}
            disabled={false}
          >
            <input />
            <button />
          </ProjectHistorySession>
        </ToastProvider>
      </LocaleProvider>,
    );
    const button = view.getByRole('button');
    const key = { key: 'z', ctrlKey: true };
    fireEvent.keyDown(view.getByRole('textbox'), key);
    fireEvent.keyDown(button, { ...key, isComposing: true });
    fireEvent.keyDown(button, { ...key, repeat: true });
    expect(call).not.toHaveBeenCalled();
    fireEvent.keyDown(button, key);
    fireEvent.keyDown(button, key);
    expect(call).toHaveBeenCalledExactlyOnceWith('s', 'history.state', { scopeId: 'project/p' });
    if (cause === 'unmount') view.unmount();
    if (cause === 'switch') rememberOpenProjectSession('other');
    if (cause === 'modal') button.setAttribute('role', 'dialog');
    await act(async () => {
      release();
      await hold;
    });
    expect(call).toHaveBeenCalledTimes(1);
  },
);

it.each(['undo', 'redo'] as const)(
  'handles one macOS %s shortcut outside the closed preset manager',
  async (action) => {
    rememberOpenProjectSession('s');
    const frame = { kind: 'namingPreset', frameId: 'preset-a', scopeIds: ['project/p'] };
    const call = vi.fn(async (_session: string, method: string, _args: unknown) => {
      if (method === 'history.state')
        return { scopeId: 'project/p', revision: 7, [action]: [frame] };
      if (method !== 'history.' + action) throw new Error('Unexpected method');
      return {};
    });
    const host = { desktopCall: call, projectReadEnabled: true } as unknown as DesktopReadHost;
    const view = render(
      <LocaleProvider locale="en-US">
        <ToastProvider>
          <ProjectHistorySession
            host={host}
            sessionId="s"
            projectId="p"
            info={false}
            disabled={false}
          >
            <input />
            <button>More actions</button>
          </ProjectHistorySession>
        </ToastProvider>
      </LocaleProvider>,
    );
    const key = { key: action === 'undo' ? 'z' : 'Z', metaKey: true, shiftKey: action === 'redo' };
    expect(fireEvent.keyDown(view.getByRole('textbox'), key)).toBe(true);
    expect(call).not.toHaveBeenCalled();
    const button = view.getByRole('button');
    await act(async () => {
      expect(fireEvent.keyDown(button, key)).toBe(false);
      fireEvent.keyDown(button, { ...key, repeat: true });
    });
    expect(call).toHaveBeenCalledTimes(2);
    expect(call).toHaveBeenLastCalledWith('s', 'history.' + action, {
      scopeId: 'project/p',
      frameId: 'preset-a',
      revisions: { 'project/p': 7 },
      operationId: expect.any(String),
    });
  },
);
