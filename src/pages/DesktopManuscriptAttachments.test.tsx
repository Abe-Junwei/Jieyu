// @vitest-environment jsdom
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import {
  desktopSessionEpoch,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { prepareAssetCandidate } from '../db/desktop/projectAssetCandidates';
import { callDesktopFixture } from '../test/desktopLayerFixture';
import { declareFixtureRoles } from '../test/desktopConfiguredFixture';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { connectDesktopInvalidation } from '../desktop/desktopQueryKeys';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import { DesktopManuscriptAttachments } from './DesktopManuscriptAttachments';

let root = '',
  stop = () => {},
  clear = () => {};
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  stop();
  clear();
  resetDesktopSessions();
  forgetOpenProjectSession();
  if (root) rmSync(root, { recursive: true, force: true });
});
it('freezes a lost attachment result and recovers one committed link before allowing remove', async () => {
  root = mkdtempSync(join(tmpdir(), 'jieyu-manuscript-attachment-ui-'));
  const { sessionId } = openDesktopSession(root, [root]);
  rememberOpenProjectSession(sessionId);
  declareFixtureRoles(requireDesktopSession(sessionId).db);
  const call = <T,>(method: string, args: unknown = {}) =>
    callDesktopFixture(sessionId, method, args) as T;
  const manuscript = call<{ id: string }>('manuscripts.create', { title: { und: 'Host' } });
  const file = join(root, 'outline.txt');
  writeFileSync(file, 'Interview outline');
  const candidateId = await prepareAssetCandidate(
    { sessionId, folder: root, epoch: desktopSessionEpoch(), ownerId: 0 },
    file,
    () => true,
  );
  const asset = call<AssetSnapshot>('assets.import', {
    candidateId,
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Outline' } },
    association: null,
  });
  let drop = true;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (_session, method, args) => {
      const result = call(method, args);
      if (drop && ['assets.link', 'assets.unlink', 'units.inspectEdit'].includes(method))
        throw new Error('lost reply');
      return result;
    },
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  stop = connectDesktopInvalidation(client);
  clear = () => client.clear();
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <LocaleProvider locale="en-US">
          <ToastProvider>
            <QueryClientProvider client={client}>
              <DesktopManuscriptAttachments
                {...{ host, sessionId }}
                manuscriptId={manuscript.id}
                onClose={() => {}}
              />
            </QueryClientProvider>
          </ToastProvider>
        </LocaleProvider>
      ),
    },
  ]);
  render(<RouterProvider router={router} />);
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: 'Add attachment…' }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add attachment…' }));
  fireEvent.click(await screen.findByRole('radio', { name: /Outline/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Add selected attachment' }));
  await screen.findByRole('button', { name: 'Check save result' });
  expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
  expect(call<AssetSnapshot>('assets.get', { assetId: asset.asset.id }).links).toHaveLength(1);
  drop = false;
  fireEvent.click(screen.getByRole('button', { name: 'Check save result' }));
  await screen.findByRole('dialog', { name: 'Manuscript attachments' });
  await screen.findByRole('button', { name: 'Remove' });
  expect(call<AssetSnapshot>('assets.get', { assetId: asset.asset.id }).links).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  drop = true;
  fireEvent.click(screen.getByRole('button', { name: 'Remove attachment' }));
  await screen.findByRole('button', { name: 'Check save result' });
  expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
  drop = false;
  fireEvent.click(screen.getByRole('button', { name: 'Check save result' }));
  await screen.findByRole('dialog', { name: 'Manuscript attachments' });
  await waitFor(() =>
    expect(call<AssetSnapshot>('assets.get', { assetId: asset.asset.id }).links).toHaveLength(0),
  );
  call('reopen');
  expect(call<AssetSnapshot>('assets.get', { assetId: asset.asset.id }).asset.display_name).toBe(
    'Outline',
  );
});
