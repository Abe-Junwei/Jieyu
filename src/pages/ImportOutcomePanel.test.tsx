// @vitest-environment jsdom
import { ToastProvider } from '../contexts/ToastContext';
import { beforeAll, afterEach, it, expect } from 'vitest';
import { render, fireEvent, screen, cleanup, waitFor } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ImportOutcomePanel } from './ImportOutcomePanel';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

it('automatically confirms completed imports and retries the remaining ticket without submitting again', async () => {
  const add = (operationId: string) => {
    const ticket = {
      operationId,
      projectId: 'p',
      method: 'assets.import',
      library: 'a'.repeat(64),
      fingerprint: 'b'.repeat(64),
    };
    const key = 'jieyu.pending-import.v1/' + JSON.stringify(['p', operationId]);
    localStorage.setItem(key, JSON.stringify(ticket));
    return key;
  };
  const first = add('waiting-12345'),
    second = add('confirmed-12345');
  let restricted = false;
  const located: string[] = [];
  const blocked: boolean[] = [];
  const calls: string[] = [];
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (_, method, payload) => {
      calls.push(method);
      if (method === 'project.get') return { id: 'p' };
      const { action, ticket } = payload as { action: string; ticket: { operationId: string } };
      if (action !== 'inspect') throw Error('unexpected write');
      if (!restricted && ticket.operationId === 'waiting-12345') return { status: 'pending' };
      return restricted
        ? { status: 'unavailable' }
        : { status: 'committed', items: [{ id: 'a', kind: 'asset', name: 'visible.txt' }] };
    },
  };
  render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <ImportOutcomePanel
          host={host}
          sessionId="s"
          operation="waiting-12345"
          locate={(id) => located.push(id)}
          setBlocked={(v) => blocked.push(v)}
        />
      </ToastProvider>
    </LocaleProvider>,
  );
  await waitFor(() => expect(localStorage.getItem(second)).toBeNull());
  expect(localStorage.getItem(first)).not.toBeNull();
  expect(located).toEqual(['a']);
  expect(screen.queryByRole('dialog')).toBeNull();
  await screen.findByText('Imports to check (1)', {}, { timeout: 3500 });
  expect(blocked.at(-1)).toBe(true);
  restricted = true;
  fireEvent.click(screen.getByRole('button', { name: 'Check result' }));
  await waitFor(() => expect(localStorage.getItem(first)).toBeNull());
  expect(blocked.at(-1)).toBe(false);
  expect(located).toEqual(['a']);
  expect(screen.queryByText('visible.txt')).toBeNull();
  expect(new Set(calls)).toEqual(new Set(['project.get', 'imports.reconcile']));
});

it.each(['not-found', 'conflict', 'failed'] as const)(
  'blocks during the read and handles %s without discarding or replaying the ticket',
  async (status) => {
    const ticket = {
      method: 'assets.import',
      projectId: 'p',
      operationId: 'unresolved',
      library: 'a'.repeat(64),
      fingerprint: 'b'.repeat(64),
    };
    const key = 'jieyu.pending-import.v1/' + JSON.stringify(['p', ticket.operationId]);
    localStorage.setItem(key, JSON.stringify(ticket));
    const blocked: boolean[] = [];
    let fail = status === 'failed';
    let checks = 0;
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      desktopCall: async (_, method, payload) => {
        if (method === 'project.get') return { id: 'p' };
        if (method !== 'imports.reconcile' || (payload as { action: string }).action !== 'inspect')
          throw Error('unexpected write');
        checks++;
        if (fail) throw Error('read failed');
        return { status: status === 'failed' ? 'not-found' : status };
      },
    };
    render(
      <LocaleProvider locale="en-US">
        <ToastProvider>
          <ImportOutcomePanel
            host={host}
            sessionId="s"
            operation=""
            locate={() => {
              throw Error('no asset');
            }}
            setBlocked={(v) => blocked.push(v)}
          />
        </ToastProvider>
      </LocaleProvider>,
    );
    expect(blocked[0]).toBe(true);
    const button = await screen.findByRole('button', { name: 'Check result' });
    expect(blocked.at(-1)).toBe(fail);
    fail = false;
    fireEvent.click(button);
    await waitFor(() => expect(checks).toBe(2));
    expect(blocked.at(-1)).toBe(false);
    expect(localStorage.getItem(key)).toBe(JSON.stringify(ticket));
  },
);
