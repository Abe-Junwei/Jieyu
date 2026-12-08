// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import type { AssetCandidateView, AssetTargetView } from '../app/desktopProjectReadPageAccess';
import { ToastProvider } from '../contexts/ToastContext';
import {
  forgetOpenProjectSession,
  rememberOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ObjectAssetPicker } from './DesktopObjectAssets';

const asset = { id: 'asset', display_name: 'Field asset' };
const target: AssetTargetView = {
  target: { kind: 'lexeme', id: 'entry' },
  label: { und: 'Target segment' },
  context: {},
  available: true,
  manuscriptId: 'manuscript',
  layerId: 'layer',
  startMs: null,
  endMs: null,
};
const sessionId = 'review';
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
});
const desktopCall: DesktopReadHost['desktopCall'] = async (_session, method) => {
  if (method === 'assets.catalog') return [{ asset }];
  if (method === 'assets.reminders') return [];
  if (method === 'assets.targets') return { entries: [target] };
  if (method === 'assets.uses') return { snapshot: { asset, links: [] } };
  throw new Error(method);
};
const base = {
  projectReadEnabled: true,
  chooseDesktopFolder: async () => ({ cancelled: true as const }),
  desktopMediaUrl: async () => ({ url: '' }),
  desktopCall,
};
function withProviders(child: React.ReactNode) {
  return (
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <QueryClientProvider client={new QueryClient()}>{child}</QueryClientProvider>
      </ToastProvider>
    </LocaleProvider>
  );
}
it('prevents creating an association while the native import candidate is pending', async () => {
  await preloadLocaleDictionary('en-US');
  rememberOpenProjectSession(sessionId);
  const { promise, resolve } = Promise.withResolvers<AssetCandidateView>();
  const host = { ...base, chooseProjectAsset: () => promise };
  const router = createMemoryRouter([
    {
      path: '/',
      element: withProviders(
        <ObjectAssetPicker {...{ host, sessionId, target }} onClose={() => {}} />,
      ),
    },
  ]);
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByRole('radio', { name: 'Field asset' }));
  fireEvent.click(screen.getByRole('button', { name: 'Import asset' }));
  expect(screen.getByRole('button', { name: 'Import asset' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Create association' })).toBeDisabled();
  await act(async () =>
    resolve({
      candidateId: 'candidate',
      filename: 'late.txt',
      sha256: 'a'.repeat(64),
      byteSize: 1,
      kind: 'document',
      mimeType: 'text/plain',
      duplicates: [],
      mediaQualification: null,
    }),
  );
  expect(screen.getByRole('dialog', { name: 'Import project asset' })).toBeVisible();
});
