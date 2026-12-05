// @vitest-environment jsdom
import { StrictMode } from 'react';
import { ToastProvider } from '../contexts/ToastContext';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { beforeAll, afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DesktopAssetForm } from './DesktopAssetForm';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import {
  openDesktopSession,
  resetDesktopSessions,
  desktopSessionEpoch,
  requireDesktopSession,
} from '../db/desktop/projectSession';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  prepareAssetCandidate,
  describeAssetCandidate,
} from '../db/desktop/projectAssetCandidates';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import type { AssetFormSource } from './useDesktopAssetFormController';
const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
  resetDesktopSessions();
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});
async function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-assets-ui-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  const sourcePath = join(folder, 'synthetic.txt');
  writeFileSync(sourcePath, 'synthetic asset');
  const scope = { sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder };
  const candidateId = await prepareAssetCandidate(scope, sourcePath, () => true);
  const candidate = describeAssetCandidate(requireDesktopSession(sessionId).db, scope, candidateId);
  let drop = false;
  let reject = false;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (session, method, args) => {
      if (reject && (method === 'assets.patch' || method === 'assets.get'))
        throw new Error('unsubmitted and recovery read failed');
      const result = await callDesktopSession(session, method, args);
      if (
        drop &&
        (method === 'assets.import' || method === 'assets.patch' || method === 'units.inspectEdit')
      )
        throw new Error('lost response');
      return result;
    },
  };
  return {
    host,
    sessionId,
    sourcePath,
    candidate,
    setReject: (value: boolean) => {
      reject = value;
    },
    setDrop: (value: boolean) => {
      drop = value;
    },
    call: <T,>(method: string, args: unknown = {}) =>
      callDesktopSession(sessionId, method, args) as T,
  };
}
function show(f: Awaited<ReturnType<typeof fixture>>, source: AssetFormSource) {
  let closed = false;
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <LocaleProvider locale="en-US">
          <ToastProvider>
            <DesktopAssetForm
              host={f.host}
              sessionId={f.sessionId}
              source={source}
              onClose={() => {
                closed = true;
              }}
            />
          </ToastProvider>
        </LocaleProvider>
      ),
    },
  ]);
  const app = render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  return { ...app, closed: () => closed };
}
it('imports through the form, keeps null rights, edits and reads information back after reopen', async () => {
  const f = await fixture();
  const app = show(f, { kind: 'import', candidate: f.candidate });
  fireEvent.change(screen.getByRole('textbox', { name: 'Asset name (required)' }), {
    target: { value: 'Field notes' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Source (optional)' }), {
    target: { value: 'Synthetic visit' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  app.unmount();
  const imported = f.call<AssetSnapshot['asset'][]>('assets.list')[0]!;
  expect(imported).toMatchObject({
    display_name: 'Field notes',
    source_text: 'Synthetic visit',
    license_text: null,
    access_text: null,
  });
  const edit = show(f, { kind: 'edit', assetId: imported.id });
  const name = await screen.findByRole('textbox', { name: 'Asset name (required)' });
  fireEvent.change(name, { target: { value: 'Updated field notes' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'License (optional)' }), {
    target: { value: 'Ask first' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(edit.closed()).toBe(true));
  edit.unmount();
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: imported.id }).asset).toMatchObject({
    display_name: 'Updated field notes',
    license_text: 'Ask first',
    source_text: 'Synthetic visit',
  });
});
it('holds an uncertain import open and checks the original receipt without producing a second asset', async () => {
  const f = await fixture();
  f.setDrop(true);
  const app = show(f, { kind: 'import', candidate: f.candidate });
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(app.closed()).toBe(false);
  f.setDrop(false);
  fireEvent.click(check);
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(1);
});
it('keeps a draft after revision conflict and only replaces it on explicit load latest', async () => {
  const f = await fixture();
  const saved = f.call<AssetSnapshot>('assets.import', {
    candidateId: f.candidate.candidateId,
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Original' } },
    association: null,
  });
  show(f, { kind: 'edit', assetId: saved.asset.id });
  fireEvent.change(await screen.findByRole('textbox', { name: 'Asset name (required)' }), {
    target: { value: 'Unsaved draft' },
  });
  f.call('assets.patch', {
    assetId: saved.asset.id,
    assetExpectedRevision: saved.asset.metadata_revision,
    operationId: crypto.randomUUID(),
    patch: { displayName: 'External update' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('External update');
  expect(screen.getByRole('textbox', { name: 'Asset name (required)' })).toHaveValue(
    'Unsaved draft',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Load latest content' }));
  expect(screen.getByRole('textbox', { name: 'Asset name (required)' })).toHaveValue(
    'External update',
  );
});
it('keeps the import draft on a definite write failure and retries only after explicit action', async () => {
  const f = await fixture();
  const db = requireDesktopSession(f.sessionId).db;
  db.exec(
    "CREATE TEMP TRIGGER fail_asset_ui BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  const app = show(f, { kind: 'import', candidate: f.candidate });
  fireEvent.change(screen.getByRole('textbox', { name: 'Asset name (required)' }), {
    target: { value: 'Retained input' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  await screen.findByText('Could not save. Your input is kept. Review it and try again.');
  expect(screen.getByRole('textbox', { name: 'Asset name (required)' })).toHaveValue(
    'Retained input',
  );
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(0);
  db.exec('DROP TRIGGER fail_asset_ui');
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(
    f.call<AssetSnapshot['asset'][]>('assets.list').map((asset) => asset.display_name),
  ).toEqual(['Retained input']);
});
it('confirms cancellation before dropping a prepared import and leaves the original file alone', async () => {
  const f = await fixture();
  const app = show(f, { kind: 'import', candidate: f.candidate });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(app.closed()).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  expect(app.closed()).toBe(true);
  app.unmount();
  await waitFor(() =>
    expect(() => f.call('assets.candidate', { candidateId: f.candidate.candidateId })).toThrow(),
  );
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(0);
  expect(readFileSync(f.sourcePath, 'utf8')).toBe('synthetic asset');
});

it('focuses the required name and never imports an unnamed asset', async () => {
  const f = await fixture();
  show(f, { kind: 'import', candidate: f.candidate });
  const name = screen.getByRole('textbox', { name: 'Asset name (required)' });
  fireEvent.change(name, { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  await screen.findByText('Enter an asset name.');
  await waitFor(() => expect(name).toHaveFocus());
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(0);
});
it('keeps a proven unsubmitted metadata edit retryable when its conflict refresh fails', async () => {
  const f = await fixture();
  const saved = f.call<AssetSnapshot>('assets.import', {
    candidateId: f.candidate.candidateId,
    operationId: crypto.randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Original' } },
    association: null,
  });
  const app = show(f, { kind: 'edit', assetId: saved.asset.id });
  fireEvent.change(await screen.findByRole('textbox', { name: 'Asset name (required)' }), {
    target: { value: 'Retryable edit' },
  });
  f.setReject(true);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Could not save. Your input is kept. Review it and try again.');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled());
  expect(screen.queryByRole('button', { name: 'Check save result' })).toBeNull();
  f.setReject(false);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id }).asset.display_name).toBe(
    'Retryable edit',
  );
});
