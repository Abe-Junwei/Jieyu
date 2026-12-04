// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, afterEach, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { openProject } from '../db/desktop/openProject';
import { createConfiguredProject } from '../db/desktop/projectCreation';
import { openDesktopSession, resetDesktopSessions } from '../db/desktop/projectSession';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { createDefinition } from '../db/desktop/customFields';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';

const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  resetDesktopSessions();
  forgetOpenProjectSession();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture(unknown = false, optionalField = false) {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-metadata-ui-'));
  roots.push(folder);
  const project = openProject(folder);
  createConfiguredProject(project.db, {
    operationId: 'create',
    projectId: 'project',
    authorizedTarget: folder,
    title: { und: 'Original' },
    objectLanguages: [{ languageId: 'language' }],
    workingLanguages: [{ languageId: 'language' }],
    newLanguages: [
      { draftId: 'language', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
    ],
  });
  if (optionalField) {
    const field = createDefinition(project.db, {
      targetType: 'project',
      name: { und: 'Optional note' },
      fieldType: 'text',
    });
    project.db
      .prepare(
        'INSERT INTO custom_field_values (definition_id,target_type,target_id,value_json,updated_at) VALUES (?,?,?,?,?)',
      )
      .run(
        field.id,
        'project',
        'project',
        JSON.stringify('Remove this note'),
        new Date().toISOString(),
      );
  }
  project.close();
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  let drop = unknown;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (session, method, args) => {
      const result = await callDesktopSession(session, method, args);
      if (drop && (method === 'project.metadata.update' || method === 'units.inspectEdit'))
        throw new Error('lost response');
      return result;
    },
    searchCreationLanguages: async () => ({ entries: [], total: 0, next: null }),
  };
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
                  sessionId={sessionId}
                  kind="project"
                  id="project"
                  onClose={close}
                />
              </ToastProvider>
            </LocaleProvider>
          ),
        },
      ])}
    />,
  );
  const read = () =>
    callDesktopSession(sessionId, 'project.metadata.get', { id: 'project' }) as MetadataSnapshot;
  return {
    folder,
    close,
    read,
    allow: () => {
      drop = false;
    },
    renameExternally: () => {
      const latest = read();
      callDesktopSession(sessionId, 'project.metadata.update', {
        id: 'project',
        expectedRevision: latest.revision,
        operationId: 'external',
        patch: {
          title: { und: 'External name' },
          objectLanguages: latest.objectLanguages,
          workingLanguages: latest.workingLanguages,
          newLanguages: [],
        },
      });
    },
  };
}
it('edits through registered SQL operations, keeps draft on leave, and persists on reopen', async () => {
  const context = fixture();
  const name = await screen.findByDisplayValue('Original');
  fireEvent.change(name, { target: { value: 'Revised' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByRole('dialog', { name: 'Save your changes?' })).toBeVisible();
  expect(context.read().title.und).toBe('Original');
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(await screen.findByDisplayValue('Revised')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(context.close).toHaveBeenCalledOnce());
  expect(context.read().title.und).toBe('Revised');
  resetDesktopSessions();
  const reopened = openDesktopSession(context.folder, [context.folder]);
  expect(
    (
      callDesktopSession(reopened.sessionId, 'project.metadata.get', {
        id: 'project',
      }) as MetadataSnapshot
    ).title.und,
  ).toBe('Revised');
});

it('clears an existing optional field through the form and preserves the deletion on reopen', async () => {
  const context = fixture(false, true);
  fireEvent.change(await screen.findByDisplayValue('Remove this note'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(context.close).toHaveBeenCalledOnce());
  expect(context.read().fieldValues).toEqual({});
  resetDesktopSessions();
  const reopened = openDesktopSession(context.folder, [context.folder]);
  expect(
    (
      callDesktopSession(reopened.sessionId, 'project.metadata.get', {
        id: 'project',
      }) as MetadataSnapshot
    ).fieldValues,
  ).toEqual({});
});
it('keeps unknown results read-only until the exact receipt is queried, without repeating the edit', async () => {
  const context = fixture(true);
  fireEvent.change(await screen.findByDisplayValue('Original'), {
    target: { value: 'Committed once' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await screen.findByRole('dialog', { name: 'Save your changes?' });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(context.read().revision).toBe(1);
  context.allow();
  fireEvent.click(check);
  await waitFor(() => expect(context.close).toHaveBeenCalledOnce());
  expect(context.read().revision).toBe(1);
});

it('returns a conflicting leave-save to comparison, and permits staying or explicit discard', async () => {
  const context = fixture();
  fireEvent.change(await screen.findByDisplayValue('Original'), { target: { value: 'My draft' } });
  context.renameExternally();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await screen.findByRole('dialog', { name: 'Save your changes?' });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('External name');
  expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull();
  expect(screen.getByDisplayValue('My draft')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await screen.findByRole('dialog', { name: 'Save your changes?' });
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByDisplayValue('My draft')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
  expect(context.close).toHaveBeenCalledOnce();
  expect(context.read().title.und).toBe('External name');
});
