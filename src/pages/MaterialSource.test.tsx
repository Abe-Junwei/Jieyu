// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { registerProjectAsset } from '../db/desktop/projectAssets';
import { fixture } from '../db/desktop/historyCoverage.fixture';
import { writeRelations } from '../db/desktop/materialRelations';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import { ToastProvider } from '../contexts/ToastContext';
import { featureFlags } from '../ai/config/featureFlags';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { isSourceReplacement } from './useMetadataFormDraft';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
  vi.restoreAllMocks();
});
it('preserves the accepted source and manual roles through an independent source replacement', async () => {
  const f = fixture();
  const id = f.a.scope.slice(11);
  const read = () => f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  const initial = read();
  const assetId = initial.source!.assetId;
  const person = f.db.transaction(() =>
    writeRelations(
      f.db,
      { kind: 'asset', id: assetId },
      {
        people: [{ personId: 'draft', roles: ['speaker'] }],
        genres: [],
        keywords: [],
        newPeople: [
          { draftId: 'draft', pseudonym: 'River', fieldValues: {}, definitionRevisions: {} },
        ],
        newTerms: [],
        termRevisions: { speaker: 0 },
      },
    ),
  )().after.people[0]!;
  const flags = {
    desktopParticipantsEnabled: featureFlags.desktopParticipantsEnabled,
    desktopFieldworkPanelsEnabled: featureFlags.desktopFieldworkPanelsEnabled,
  };
  Object.assign(featureFlags, {
    desktopParticipantsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const host: DesktopReadHost = {
      projectReadEnabled: true,
      chooseDesktopFolder: async () => ({ cancelled: true }),
      desktopMediaUrl: async () => ({ url: '' }),
      desktopCall: async (s, m, a) => callDesktopSession(s, m, a),
    };
    rememberOpenProjectSession(f.sessionId);
    const close = vi.fn();
    render(
      <RouterProvider
        router={createMemoryRouter([
          {
            path: '/',
            element: (
              <LocaleProvider locale="en-US">
                <ToastProvider>
                  <DesktopMetadataDialog
                    host={host}
                    sessionId={f.sessionId}
                    id={id}
                    kind="manuscript"
                    onClose={close}
                  />
                </ToastProvider>
              </LocaleProvider>
            ),
          },
        ])}
      />,
    );
    expect((await screen.findByText('Participants')).closest('details')?.open).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'From source' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /River/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add to draft' }));
    const role = await screen.findByRole('combobox', { name: /Material role/ });
    fireEvent.change(role, { target: { value: 'translator' } });
    fireEvent.keyDown(role, { key: 'Enter' });
    const replacement = registerProjectAsset(f.db, { kind: 'media', id: f.media.id }, 'Source B');
    f.db
      .prepare("UPDATE project_assets SET media_qualification_status='ready' WHERE id=?")
      .run(replacement);
    const input = { id, assetId: replacement, intent: 'sameRecordingVersion' };
    const { baseline } = f.call<{ baseline: string }>('manuscripts.attachMediaPreview', input);
    f.call('manuscripts.attachMedia', {
      ...input,
      baseline,
      confirmed: true,
      operationId: 'external-swap',
    });
    const latest = read();
    expect(isSourceReplacement(initial, latest)).toBe(true);
    expect(isSourceReplacement(initial, { ...latest, revision: latest.revision + 1 })).toBe(false);
    expect(isSourceReplacement(initial, { ...latest, description: 'conflict' })).toBe(false);
    expect(
      isSourceReplacement(initial, {
        ...latest,
        lifecycleGeneration: latest.lifecycleGeneration! + 1,
      }),
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    f.reopen();
    expect(read().source?.assetId).toBe(replacement);
    expect(read().relations?.people).toEqual([
      { personId: person.personId, roles: ['speaker', 'translator'] },
    ]);
  } finally {
    Object.assign(featureFlags, flags);
  }
});
