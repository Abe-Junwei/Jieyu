// @vitest-environment jsdom
import { ObjectAssetPicker } from './DesktopObjectAssets';
import type { AssetTarget } from '../app/desktopProjectReadPageAccess';
import { StrictMode } from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import {
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { callDesktopFixture } from '../test/desktopLayerFixture';
import { declareFixtureRoles } from '../test/desktopConfiguredFixture';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { connectDesktopInvalidation } from '../desktop/desktopQueryKeys';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetSnapshot } from '../app/desktopProjectReadPageAccess';
import { DesktopAssetAssociations } from './DesktopAssetAssociations';
const roots: string[] = [],
  stops: (() => void)[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  stops.splice(0).forEach((stop) => stop());
  resetDesktopSessions();
  forgetOpenProjectSession();
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});
function fixture(objectKind?: AssetTarget['kind']) {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-assoc-ui-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  const db = requireDesktopSession(sessionId).db;
  declareFixtureRoles(db);
  const call = <T,>(method: string, args: unknown = {}) =>
    callDesktopFixture(sessionId, method, args) as T;
  call('lexicon.saveEntry', { id: 'owner', entry: { headword: 'Owner', senses: [] } });
  call('lexicon.saveEntry', { id: 'target', entry: { headword: 'Target', senses: [] } });
  call('attachments.publish', {
    lexemeId: 'owner',
    displayName: 'Field asset',
    kind: 'document',
    mimeType: 'text/plain',
    bytes: Uint8Array.from([115, 121, 110]),
    operationId: 'publish',
  });
  const asset = call<AssetSnapshot['asset'][]>('assets.list')[0]!;
  const manuscript = call<{ id: string }>('manuscripts.create', { title: { und: 'Host' } });
  const layer = call<{ id: string }>('layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
  });
  const unit = call<{ id: string }>('units.create', { layerId: layer.id, text: 'Target segment' });
  const project = call<{ id: string }>('project.get');
  const targetId = objectKind
    ? { project: project.id, manuscript: manuscript.id, unit: unit.id, lexeme: 'target' }[
        objectKind
      ]
    : null;
  const target = objectKind
    ? call<{ entries: import('../app/desktopProjectReadPageAccess').AssetTargetView[] }>(
        'assets.targets',
        { kind: objectKind, query: '', offset: 0, targetId },
      ).entries[0]!
    : null;
  let drop = false;
  let reject = false;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (_session, method, args) => {
      if (reject && (method === 'assets.link' || method === 'assets.get'))
        throw new Error('unsubmitted and recovery read failed');
      const value = call(method, args);
      if (
        drop &&
        ['assets.link', 'assets.linkPatch', 'assets.unlink', 'units.inspectEdit'].includes(method)
      )
        throw new Error('lost reply');
      return value;
    },
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  stops.push(connectDesktopInvalidation(client));
  stops.push(() => client.clear());
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <LocaleProvider locale="en-US">
          <ToastProvider>
            <QueryClientProvider client={client}>
              {target ? (
                <ObjectAssetPicker {...{ host, sessionId, target }} onClose={() => {}} />
              ) : (
                <DesktopAssetAssociations
                  host={host}
                  sessionId={sessionId}
                  assetId={asset.id}
                  initialCreate
                  onClose={() => {}}
                />
              )}
            </QueryClientProvider>
          </ToastProvider>
        </LocaleProvider>
      ),
    },
  ]);
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  return {
    call,
    target,
    setReject: (value: boolean) => {
      reject = value;
    },
    setDrop: (value: boolean) => {
      drop = value;
    },
    get: () => call<AssetSnapshot>('assets.get', { assetId: asset.id }),
  };
}
it('keeps dictionary compatibility associations, edits notes, unlinks to zero and reads the asset back after reopen', async () => {
  const f = fixture();
  for (const kind of ['Lexeme']) {
    if (kind !== 'Lexeme') fireEvent.click(screen.getByRole('button', { name: 'Associate asset' }));
    fireEvent.click(await screen.findByRole('button', { name: kind }));
    await waitFor(() =>
      expect(
        screen.getAllByRole('radio').some((radio) => !(radio as HTMLInputElement).disabled),
      ).toBe(true),
    );
    const radio = screen
      .getAllByRole('radio')
      .find((item) => !(item as HTMLInputElement).disabled)!;
    fireEvent.click(radio);
    fireEvent.change(screen.getByRole('textbox', { name: 'Purpose note (optional)' }), {
      target: { value: `Purpose ${kind}` },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create association' }));
    await screen.findByRole('dialog', { name: 'Usage locations' });
  }
  expect(f.get().links).toHaveLength(2);
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit association' })[0]!);
  const purpose = await screen.findByRole('textbox', { name: 'Purpose note (optional)' });
  fireEvent.change(purpose, { target: { value: 'Revised purpose' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Additional restriction (optional)' }), {
    target: { value: 'Anonymize' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Revised purpose');
  expect(
    f
      .get()
      .links.some(
        (link) =>
          link.purpose_note === 'Revised purpose' && link.additional_restriction === 'Anonymize',
      ),
  ).toBe(true);
  while (f.get().links.length > 0) {
    fireEvent.click(screen.getAllByRole('button', { name: 'Unlink' })[0]!);
    await screen.findByText(
      'Only this association is removed. The asset and file stay in the project library.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    await screen.findByRole('dialog', { name: 'Usage locations' });
  }
  f.call('reopen');
  expect(f.get().links).toEqual([]);
  expect(f.get().asset.display_name).toBe('Field asset');
});
it('cancels a draft association without saving or prompting again', async () => {
  const f = fixture();
  fireEvent.click(await screen.findByRole('radio', { name: 'Target' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Purpose note (optional)' }), {
    target: { value: 'Temporary note' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByText('Save your changes?')).toBeNull();
  expect(screen.queryByDisplayValue('Temporary note')).toBeNull();
  expect(f.get().links).toHaveLength(1);
});
it('holds an uncertain association open and resolves its original receipt without adding a duplicate', async () => {
  const f = fixture();
  await screen.findByRole('radio', { name: 'Target' });
  fireEvent.click(screen.getByRole('radio', { name: 'Target' }));
  f.setDrop(true);
  fireEvent.click(screen.getByRole('button', { name: 'Create association' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(f.get().links).toHaveLength(2);
  f.setDrop(false);
  fireEvent.click(check);
  await screen.findByRole('dialog', { name: 'Usage locations' });
  expect(f.get().links).toHaveLength(2);
});
it('keeps a proven unsubmitted association retryable when the conflict refresh also fails', async () => {
  const f = fixture();
  fireEvent.click(await screen.findByRole('radio', { name: 'Target' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Purpose note (optional)' }), {
    target: { value: 'Retained purpose' },
  });
  f.setReject(true);
  fireEvent.click(screen.getByRole('button', { name: 'Create association' }));
  await screen.findByText('Could not save. Your input is kept. Review it and try again.');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled());
  expect(screen.queryByRole('button', { name: 'Check save result' })).toBeNull();
  expect(f.get().links).toHaveLength(1);
  f.setReject(false);
  fireEvent.click(screen.getByRole('button', { name: 'Create association' }));
  await screen.findByRole('dialog', { name: 'Usage locations' });
  expect(f.get().links).toHaveLength(2);
});

it.each(['lexeme'] as const)(
  'selects an existing asset from the %s object picker without copying content',
  async (kind) => {
    const f = fixture(kind);
    fireEvent.click(await screen.findByRole('radio', { name: 'Field asset' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create association' }));
    await screen.findByText('Field asset', { selector: 'p' });
    expect(
      screen.queryByRole('textbox', { name: 'Search names or text in this target type' }),
    ).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Purpose note (optional)' }), {
      target: { value: 'Object context' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create association' }));
    await waitFor(() =>
      expect(f.get().links.some((link) => link.purpose_note === 'Object context')).toBe(true),
    );
    const saved = f.get();
    f.call('reopen');
    expect(f.get()).toEqual(saved);
    expect(
      saved.links.some(
        (link) =>
          ({
            project: null,
            manuscript: link.manuscript_id,
            unit: null,
            lexeme: link.lexeme_id,
          })[kind] === f.target!.target.id,
      ),
    ).toBe(true);
  },
);
