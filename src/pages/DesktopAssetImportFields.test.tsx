// @vitest-environment jsdom
import { StrictMode } from 'react';
import { ToastProvider } from '../contexts/ToastContext';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { beforeAll, afterEach, expect, it, vi } from 'vitest';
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

vi.mock('../ai/config/featureFlags', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ai/config/featureFlags')>();
  return {
    ...actual,
    featureFlags: { ...actual.featureFlags, desktopAssetImportFieldsEnabled: true },
  };
});

const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
  resetDesktopSessions();
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

async function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-import-fields-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  const sourcePath = join(folder, 'synthetic.txt');
  writeFileSync(sourcePath, 'synthetic asset');
  const scope = { sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder };
  const candidateId = await prepareAssetCandidate(scope, sourcePath, () => true);
  const candidate = describeAssetCandidate(requireDesktopSession(sessionId).db, scope, candidateId);
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (session, method, args) => callDesktopSession(session, method, args),
  };
  return {
    host,
    sessionId,
    sourcePath,
    candidate,
    scope,
    call: <T,>(method: string, args: unknown = {}) =>
      callDesktopSession(sessionId, method, args) as T,
  };
}

function show(f: Awaited<ReturnType<typeof fixture>>, candidate = f.candidate) {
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
              source={{ kind: 'import', candidate }}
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

it('keeps optional import groups collapsed and writes capture after reopen', async () => {
  const f = await fixture();
  const app = show(f);
  expect(screen.getByText('Basic information').closest('details')).not.toHaveAttribute('open');
  expect(screen.getByText('Capture').closest('details')).not.toHaveAttribute('open');
  fireEvent.click(screen.getByText('Capture'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Date' }), {
    target: { value: '2024-02-29' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Location' }), {
    target: { value: 'Village gate' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save as project asset' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  app.unmount();
  const imported = f.call<AssetSnapshot['asset'][]>('assets.list')[0]!;
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: imported.id }).capture).toMatchObject({
    locationText: 'Village gate',
    capturePeriod: { start: { date: { value: '2024-02-29', precision: 'day' } } },
  });
});

it('requires a duplicate choice before import and hides new fields when reusing', async () => {
  const f = await fixture();
  const first = show(f);
  fireEvent.click(screen.getByRole('button', { name: 'Save as project asset' }));
  await waitFor(() => expect(first.closed()).toBe(true));
  first.unmount();
  const candidateId = await prepareAssetCandidate(f.scope, f.sourcePath, () => true);
  const candidate = describeAssetCandidate(
    requireDesktopSession(f.sessionId).db,
    f.scope,
    candidateId,
  );
  const app = show(f, candidate);
  expect(screen.getByRole('radio', { name: /Reuse existing asset/ })).not.toBeChecked();
  expect(
    screen.getByRole('radio', { name: 'Create an independent asset record' }),
  ).not.toBeChecked();
  expect(screen.getByRole('button', { name: 'Save as project asset' })).toBeDisabled();
  expect(screen.queryByRole('textbox', { name: 'File name (required)' })).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: 'Create an independent asset record' }));
  expect(screen.getByRole('textbox', { name: 'File name (required)' })).toBeVisible();
  fireEvent.click(screen.getByText('Capture'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Date' }), {
    target: { value: '2025-02-29' },
  });
  fireEvent.click(screen.getByRole('radio', { name: /Reuse existing asset/ }));
  expect(screen.queryByRole('textbox', { name: 'File name (required)' })).toBeNull();
  expect(
    screen.getByText('The existing name, information, capture and languages will be kept.'),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Save as project asset' }));
  await waitFor(() => expect(app.closed()).toBe(true));
  expect(f.call<AssetSnapshot['asset'][]>('assets.list')).toHaveLength(1);
});
