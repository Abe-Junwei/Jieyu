// @vitest-environment jsdom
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

it('lets an unresolved ticket yield to another, rechecks current visibility and acknowledges only that ticket', async () => {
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
      if (ticket.operationId === 'waiting-12345') return { status: 'pending' };
      return restricted
        ? { status: 'unavailable' }
        : { status: 'committed', items: [{ id: 'a', kind: 'asset', name: 'visible.txt' }] };
    },
  };
  render(
    <LocaleProvider locale="en-US">
      <ImportOutcomePanel host={host} sessionId="s" operation="waiting-12345" />
    </LocaleProvider>,
  );
  const click = async (name: string) =>
    fireEvent.click(await screen.findByRole('button', { name }));
  await screen.findByText(/still in progress/);
  await click('Next result');
  await screen.findByText('visible.txt');
  await click('Check later');
  restricted = true;
  await click('Imports to check (2)');
  await screen.findByText(/currently unavailable/);
  expect(screen.queryByText('visible.txt')).toBeNull();
  await click('Confirm and close');
  await waitFor(() => expect(localStorage.getItem(second)).toBeNull());
  expect(localStorage.getItem(first)).not.toBeNull();
  await screen.findByText(/still in progress/);
  expect(new Set(calls)).toEqual(new Set(['project.get', 'imports.reconcile']));
});
