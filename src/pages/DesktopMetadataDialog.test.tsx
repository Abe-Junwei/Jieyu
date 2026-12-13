// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { featureFlags } from '../ai/config/featureFlags';
import { CreationCatalog } from '../desktop/creationCatalog';
import { beforeAll, afterEach, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { openProject } from '../db/desktop/openProject';
import { createConfiguredProject } from '../db/desktop/projectCreation';
import { openDesktopSession, resetDesktopSessions } from '../db/desktop/projectSession';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { createDefinition } from '../db/desktop/customFields';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { connectDesktopInvalidation, desktopQueryKeys } from '../desktop/desktopQueryKeys';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { DesktopManuscriptCreationDialog } from './DesktopManuscriptCreationDialog';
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
function fixture(
  unknown = false,
  optionalField = false,
  english = false,
  create?: { multipleObjects: boolean; created: (id: string) => void },
) {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-metadata-ui-'));
  roots.push(folder);
  const project = openProject(folder);
  const extra = [{ languageId: 'second' }];
  createConfiguredProject(project.db, {
    operationId: 'create',
    projectId: 'project',
    authorizedTarget: folder,
    title: { und: 'Original' },
    objectLanguages: [{ languageId: 'language' }, ...(create?.multipleObjects ? extra : [])],
    workingLanguages: [{ languageId: 'language' }, ...(create ? extra : [])],
    newLanguages: [
      ...(create
        ? [
            {
              draftId: 'second',
              definition: { name: { und: 'Other' }, sourceType: 'user-custom' as const },
            },
          ]
        : []),
      {
        draftId: 'language',
        definition: english
          ? { name: { und: 'English' }, sourceType: 'built-in-reviewed', iso6393: 'eng' }
          : { name: { und: 'Karang' }, sourceType: 'user-custom' },
      },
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
      if (
        drop &&
        (method === 'project.metadata.update' ||
          method === 'manuscripts.createConfigured' ||
          method === 'units.inspectEdit')
      )
        throw new Error('lost response');
      return result;
    },
    searchCreationLanguages: english
      ? (input) => new CreationCatalog(resolve('public/data/language-support')).search(input)
      : async () => ({ entries: [], total: 0, next: null }),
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
                {create ? (
                  <DesktopManuscriptCreationDialog
                    host={host}
                    sessionId={sessionId}
                    projectId="project"
                    onCreated={create.created}
                    onClose={close}
                  />
                ) : (
                  <DesktopMetadataDialog
                    host={host}
                    sessionId={sessionId}
                    kind="project"
                    id="project"
                    onClose={close}
                  />
                )}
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
    sessionId,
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
          title: 'External name',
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
  expect(screen.queryByText(/Could not save|Save failed|Changes were not saved/i)).toBeNull();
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

it('does not report a conflict as a failed save', async () => {
  const context = fixture();
  fireEvent.change(await screen.findByDisplayValue('Original'), { target: { value: 'My draft' } });
  context.renameExternally();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('External name');
  expect(document.querySelector('.toast-error')).toBeNull();
  expect(screen.getByDisplayValue('My draft')).toBeVisible();
  expect(context.read().title.und).toBe('External name');
});

it('refreshes a mounted overview from the latest committed state when the conflicting draft is discarded', async () => {
  const context = fixture();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const stopEvents = connectDesktopInvalidation(client);
  const activeKey = desktopQueryKeys.overview(context.sessionId);
  const active = new QueryObserver(client, {
    queryKey: activeKey,
    queryFn: async () => context.read().title.und,
  });
  const stopActive = active.subscribe(() => undefined);
  try {
    await active.refetch();
    expect(client.getQueryData(activeKey)).toBe('Original');
    fireEvent.change(await screen.findByDisplayValue('Original'), {
      target: { value: 'My draft' },
    });
    context.renameExternally();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('External name');
    await waitFor(() => expect(client.getQueryData(activeKey)).toBe('External name'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(context.read().title.und).toBe('External name');
  } finally {
    stopActive();
    stopEvents();
    client.clear();
  }
});

it('offers shipped orthographies after reopening an existing language and registers only the selected one', async () => {
  const context = fixture(false, false, true);
  const choices = await screen.findAllByRole('combobox', { name: 'English Orthography' });
  await waitFor(() => expect(choices[0]).toBeEnabled());
  const select = choices[0];
  if (!(select instanceof HTMLSelectElement)) throw new Error('orthography select missing');
  const candidate = select.options[1]!.value;
  expect(context.read().objectLanguages[0]!.orthographyId).toBeNull();
  fireEvent.change(select, { target: { value: candidate } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(context.close).toHaveBeenCalledOnce());
  const saved = context.read();
  expect(saved.objectLanguages[0]!.orthographyId).toBeTruthy();
  expect(saved.workingLanguages[0]!.orthographyId).toBeNull();
  resetDesktopSessions();
  const reopened = openDesktopSession(context.folder, [context.folder]);
  const readback = callDesktopSession(reopened.sessionId, 'project.metadata.get', {
    id: 'project',
  }) as MetadataSnapshot;
  expect(readback.objectLanguages).toEqual(saved.objectLanguages);
  const rows = callDesktopSession(reopened.sessionId, 'orthographies.list', {
    languageId: saved.objectLanguages[0]!.languageId,
  }) as { id: string }[];
  expect(rows.map((row) => row.id)).toEqual([saved.objectLanguages[0]!.orthographyId]);
});

it('retains project drafts across tabs, reveals invalid fields and commits all tabs together', async () => {
  const previous = featureFlags.desktopProjectInfoTabsEnabled;
  Object.assign(featureFlags, { desktopProjectInfoTabsEnabled: true });
  try {
    const context = fixture(false, true);
    const name = await screen.findByDisplayValue('Original');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Basic information' }), { key: 'End' });
    const note = screen.getByDisplayValue('Remove this note');
    expect(note).toBeVisible();
    fireEvent.change(note, { target: { value: 'Revised note' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(name).toHaveFocus());
    expect(context.read().revision).toBe(0);
    fireEvent.change(name, { target: { value: 'Revised project' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(screen.getByRole('tab', { name: 'Project languages' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(context.close).toHaveBeenCalledOnce());
    expect(context.read().title.und).toBe('Revised project');
    expect(Object.values(context.read().fieldValues)).toEqual(['Revised note']);
    expect(context.read().revision).toBe(1);
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled: previous });
  }
});

it.each([false, true])(
  'keeps working choices and resolves a lost creation receipt once (multiple objects %s)',
  async (multipleObjects) => {
    const previous = featureFlags.desktopFieldworkPanelsEnabled;
    Object.assign(featureFlags, { desktopFieldworkPanelsEnabled: true });
    try {
      const created = vi.fn();
      const context = fixture(true, false, false, { multipleObjects, created });
      const working = within(await screen.findByRole('group', { name: /Working languages/ }));
      const objects = within(screen.getByRole('group', { name: /Object languages/ }));
      expect(objects.queryAllByRole('checkbox')).toHaveLength(multipleObjects ? 2 : 0);
      fireEvent.click(working.getByRole('checkbox', { name: 'Other' }));
      expect(working.getAllByRole('checkbox')).toHaveLength(2);
      fireEvent.change(screen.getByLabelText('Transcript name (required)'), {
        target: { value: 'Standalone' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Create transcript' }));
      const check = await screen.findByRole('button', { name: 'Check save result' });
      context.allow();
      fireEvent.click(check);
      await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
      const id = created.mock.calls[0]![0];
      expect(callDesktopSession(context.sessionId, 'manuscripts.list', {})).toMatchObject([{ id }]);
      const read = callDesktopSession(context.sessionId, 'manuscripts.metadata.get', {
        id,
      }) as MetadataSnapshot;
      expect(read.workingLanguages).toEqual(context.read().workingLanguages.slice(0, 1));
      expect(read.objectLanguages).toEqual(context.read().objectLanguages);
      expect(read.source).toBeNull();
    } finally {
      Object.assign(featureFlags, { desktopFieldworkPanelsEnabled: previous });
    }
  },
);
