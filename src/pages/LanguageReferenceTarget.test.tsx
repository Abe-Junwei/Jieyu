// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import { openProject } from '../db/desktop/openProject';
import {
  createConfiguredProject,
  type ConfiguredManuscriptResult,
} from '../db/desktop/projectCreation';
import { openDesktopSession, resetDesktopSessions } from '../db/desktop/projectSession';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { LanguageReferenceTarget } from './LanguageReferenceTarget';

it('opens the referenced transcript or layer over the existing draft and returns to it', async () => {
  await preloadLocaleDictionary('en-US');
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-reference-'));
  onTestFinished(() => {
    cleanup();
    resetDesktopSessions();
    forgetOpenProjectSession();
    rmSync(folder, { recursive: true, force: true });
  });
  const project = openProject(folder);
  const languages = {
    objectLanguages: [{ languageId: 'object' }, { languageId: 'other' }],
    workingLanguages: [{ languageId: 'object' }],
  };
  createConfiguredProject(project.db, {
    operationId: 'project',
    projectId: 'p',
    authorizedTarget: folder,
    title: { und: 'Project' },
    ...languages,
    newLanguages: ['object', 'other'].map((draftId) => ({
      draftId,
      definition: { name: { und: draftId }, sourceType: 'user-custom' },
    })),
  });
  project.close();
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (session, method, args) => callDesktopSession(session, method, args),
    searchCreationLanguages: async () => ({ entries: [], total: 0, next: null }),
  };
  const { manuscript } = callDesktopSession(sessionId, 'manuscripts.createConfigured', {
    title: { und: 'Selected transcript' },
    mode: 'text',
    assetId: null,
    layerName: { und: 'Text' },
    defaultLanguageId: 'object',
    ...languages,
    newLanguages: [],
    fieldValues: {},
    layerFieldValues: {},
    operationId: 'manuscript',
  }) as ConfiguredManuscriptResult;
  const layer = callDesktopSession(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Selected layer' },
    tierType: 'time-aligned',
    contentType: 'transcription',
    languageId: 'object',
    operationId: 'layer',
  }) as { id: string };
  function Owner() {
    const [target, setTarget] = useState<string>();
    return (
      <>
        <input aria-label="Draft" />
        <button onClick={() => setTarget('')}>Transcript</button>
        <button onClick={() => setTarget(layer.id)}>Layer</button>
        {target !== undefined && (
          <LanguageReferenceTarget
            host={host}
            sessionId={sessionId}
            manuscriptId={manuscript.id}
            {...(target ? { layerId: target } : {})}
            onReturn={() => setTarget(undefined)}
          />
        )}
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LocaleProvider locale="en-US">
        <ToastProvider>
          <RouterProvider router={createMemoryRouter([{ path: '/', element: <Owner /> }])} />
        </ToastProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'unsaved' } });
  fireEvent.click(screen.getByText('Transcript'));
  const transcript = await screen.findByRole('dialog', { name: 'Transcript details' });
  expect(await within(transcript).findByDisplayValue('Selected transcript')).toBeVisible();
  fireEvent.click(within(transcript).getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByText('Layer'));
  await screen.findByText('Selected layer');
  const properties = screen.getByRole('dialog', { name: 'Layer properties' });
  fireEvent.click(within(properties).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByLabelText('Draft')).toHaveValue('unsaved');
});
