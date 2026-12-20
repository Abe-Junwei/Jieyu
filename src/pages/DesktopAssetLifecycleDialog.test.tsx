import { ToastProvider } from '../contexts/ToastContext';
// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import {
  openDesktopSession,
  closeDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import { DesktopAssetLifecycleDialog } from './DesktopAssetLifecycleDialog';
import type { AssetLifecycleAction } from './useDesktopAssetLifecycleController';
const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  forgetOpenProjectSession();
  resetDesktopSessions();
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-life-ui-'));
  roots.push(root);
  let { sessionId } = openDesktopSession(root, [root]);
  rememberOpenProjectSession(sessionId);
  const call = <T,>(method: string, input: unknown = {}) =>
    callDesktopSession(
      sessionId,
      method,
      input,
      method === 'assets.purge' ? async () => 'unknown' : undefined,
    ) as T;
  call('lexicon.saveEntry', { id: 'owner', entry: { headword: 'Owner', senses: [] } });
  call('attachments.publish', {
    lexemeId: 'owner',
    displayName: 'Kept asset',
    bytes: Uint8Array.from([1, 2, 3]),
    kind: 'document',
    mimeType: 'text/plain',
    operationId: 'import',
  });
  const asset = call<AssetSnapshot['asset'][]>('assets.list')[0]!;
  const get = () => call<AssetSnapshot>('assets.get', { assetId: asset.id });
  let drop = false;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (_session, method, input) => {
      const result = await call(method, input);
      if (drop && ['assets.delete', 'assets.purge', 'units.inspectEdit'].includes(method))
        throw new Error('lost reply');
      return result;
    },
  };
  const unlink = () => {
    const next = get();
    call('assets.unlink', {
      assetId: asset.id,
      assetExpectedRevision: next.asset.metadata_revision,
      linkId: next.links[0]!.id,
      linkExpectedRevision: next.links[0]!.revision,
      operationId: crypto.randomUUID(),
    });
  };
  const show = (action: AssetLifecycleAction) => {
    let closed = false;
    const router = createMemoryRouter([
      {
        path: '/',
        element: (
          <LocaleProvider locale="en-US">
            <ToastProvider>
              <DesktopAssetLifecycleDialog
                host={host}
                sessionId={sessionId}
                assetId={asset.id}
                action={action}
                onClose={() => {
                  closed = true;
                }}
                onUses={() => {}}
              />
            </ToastProvider>
          </LocaleProvider>
        ),
      },
    ]);
    return { ...render(<RouterProvider router={router} />), closed: () => closed };
  };
  return {
    restart: () => {
      closeDesktopSession(sessionId);
      sessionId = openDesktopSession(root, [root]).sessionId;
      rememberOpenProjectSession(sessionId);
    },
    call,
    get,
    unlink,
    show,
    setDrop: (value: boolean) => {
      drop = value;
    },
  };
}
it('blocks referenced deletion, then deletes and restores with fresh readback after reopen', async () => {
  const f = fixture();
  let app = f.show('delete');
  await screen.findByText(
    'Usage remains. Unlink or replace it first; the asset and file are kept.',
  );
  expect(screen.getByRole('button', { name: 'Move to deleted' })).toBeDisabled();
  app.unmount();
  f.unlink();
  app = f.show('delete');
  await screen.findByText('Kept asset');
  fireEvent.click(screen.getByRole('button', { name: 'Move to deleted' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  app.unmount();
  f.call('reopen');
  expect(f.get().asset.deleted_at).not.toBeNull();
  app = f.show('restore');
  await screen.findByText('Kept asset');
  fireEvent.click(screen.getByRole('button', { name: 'Restore asset' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(f.get().asset.deleted_at).toBeNull();
  expect(f.get().asset.display_name).toBe('Kept asset');
});
it('locks an unknown deletion and checks only its original receipt', async () => {
  const f = fixture();
  f.unlink();
  f.setDrop(true);
  const app = f.show('delete');
  await screen.findByText('Kept asset');
  fireEvent.click(screen.getByRole('button', { name: 'Move to deleted' }));
  expect(await screen.findByText(/The save result is unconfirmed/)).toHaveClass(
    'transcription-toast-text',
  );
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  f.setDrop(false);
  fireEvent.click(check);
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(f.get().asset.deleted_at).not.toBeNull();
});

it('allows purge before the reminder and records the reminder only after acknowledgement', async () => {
  const f = fixture();
  f.unlink();
  const current = f.get();
  f.call('assets.delete', {
    assetId: current.asset.id,
    assetExpectedRevision: current.asset.metadata_revision,
    assetExpectedGeneration: current.asset.lifecycle_generation,
    operationId: crypto.randomUUID(),
  });
  let app = f.show('purge');
  await screen.findByText('Kept asset');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Permanently purge' })).toBeEnabled(),
  );
  expect(f.get().asset.reminder_shown_at).toBeNull();
  app.unmount();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + 24 * 86400000);
  app = f.show('reminder');
  await screen.findByText('Kept asset');
  expect(f.get().asset.reminder_shown_at).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Acknowledge reminder' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(f.get().asset.reminder_shown_at).toBe(new Date().toISOString());
});

it('allows closing a durable cleanup-unknown notice while preserving the retained asset and blocking a second purge', async () => {
  const f = fixture();
  f.unlink();
  const edit = () => ({
    assetId: f.get().asset.id,
    assetExpectedRevision: f.get().asset.metadata_revision,
    assetExpectedGeneration: f.get().asset.lifecycle_generation,
    operationId: crypto.randomUUID(),
  });
  f.call('assets.delete', edit());
  f.restart();
  const app = f.show('purge');
  await screen.findByText('Kept asset');
  const purge = screen.getByRole('button', { name: 'Permanently purge' });
  await waitFor(() => expect(purge).toBeEnabled());
  f.setDrop(true);
  fireEvent.click(purge);
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  f.setDrop(false);
  fireEvent.click(check);
  await screen.findByText(/Cleanup is unresolved/);
  expect(purge).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  expect(f.get().asset.deleted_at).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(app.closed()).toBe(true);
});
