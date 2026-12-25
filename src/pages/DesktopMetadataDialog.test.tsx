import { createOrthography } from '../db/desktop/catalog';
// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { featureFlags } from '../ai/config/featureFlags';
import { CreationCatalog } from '../desktop/creationCatalog';
import { beforeAll, beforeEach, afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { openProject } from '../db/desktop/openProject';
import { createConfiguredProject } from '../db/desktop/projectCreation';
import {
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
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
import type { DesktopReadHost, PlaceSuggestion } from '../desktop/projectReadHost';
import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';

const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
// The original panel scenarios exercise the fallback. workspaceFixture opts into the new layout.
beforeEach(() => {
  const {
    desktopProjectInfoLayoutEnabled,
    desktopDistributionOnlineEnabled,
    desktopLanguageDisplayEnabled,
  } = featureFlags;
  Object.assign(featureFlags, {
    desktopLanguageDisplayEnabled: false,
    desktopProjectInfoLayoutEnabled: false,
    desktopDistributionOnlineEnabled: false,
  });
  return () => {
    Object.assign(featureFlags, {
      desktopLanguageDisplayEnabled,
      desktopProjectInfoLayoutEnabled,
      desktopDistributionOnlineEnabled,
    });
  };
});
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
  prepare?: (sessionId: string) => void,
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
  project.db
    .prepare('UPDATE languages SET classification_path = ? WHERE id = ?')
    .run('Existing path', 'language');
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
  prepare?.(sessionId);
  rememberOpenProjectSession(sessionId);
  let drop = unknown;
  let failRefresh = false;
  let failDetail = false;
  let failRemove = false;
  let roleOnly = false;
  let requestClose: ((token: string) => void) | undefined;
  const host: DesktopReadHost = {
    onTextClose(listener) {
      requestClose = listener;
      return () => {
        requestClose = undefined;
      };
    },
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (session, method, args) => {
      if (failRemove && method === 'catalog.updateLanguage') {
        throw Error('write rejected');
      }
      if (failDetail && method === 'catalog.getLanguage') {
        failDetail = false;
        throw Error('detail interrupted');
      }
      if (failRefresh && method === 'catalog.listLanguages') {
        failRefresh = false;
        throw Error('directory read interrupted');
      }
      if (roleOnly && method === 'project.metadata.update') {
        const { patch } = args as { patch: Record<string, unknown> };
        if (Object.hasOwn(patch, 'removeLanguages') || Object.hasOwn(patch, 'languageProfile'))
          throw Error('unsupported metadata field');
      }
      const result = await callDesktopSession(session, method, args);
      if (
        drop &&
        (method === 'bridges.create' ||
          method === 'orthographies.create' ||
          method === 'project.metadata.update' ||
          method === 'catalog.updateLanguage' ||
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
    requestWindowClose: () => act(() => requestClose?.('window-close')),
    close,
    read,
    host,
    requireRoleOnly: () => {
      roleOnly = true;
    },
    rejectRemoval: (reject: boolean) => {
      failRemove = reject;
    },
    interruptDetail: () => {
      failDetail = true;
    },
    interruptRefresh: () => {
      failRefresh = true;
    },
    loseResponse: () => {
      drop = true;
    },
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

function useLegacyMetadataDialog() {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: false,
    desktopFieldworkPanelsEnabled: false,
  });
  onTestFinished(() => {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  });
}

it('edits through registered SQL operations, keeps draft on leave, and persists on reopen', async () => {
  useLegacyMetadataDialog();
  const context = fixture();
  const name = await screen.findByDisplayValue('Original');
  fireEvent.change(name, { target: { value: 'Revised' } });
  context.requestWindowClose();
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
  useLegacyMetadataDialog();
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
  useLegacyMetadataDialog();
  const context = fixture(true);
  fireEvent.change(await screen.findByDisplayValue('Original'), {
    target: { value: 'Committed once' },
  });
  context.requestWindowClose();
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
  useLegacyMetadataDialog();
  const context = fixture();
  fireEvent.change(await screen.findByDisplayValue('Original'), { target: { value: 'My draft' } });
  context.renameExternally();
  context.requestWindowClose();
  await screen.findByRole('dialog', { name: 'Save your changes?' });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('External name');
  expect(screen.queryByText(/Could not save|Save failed|Changes were not saved/i)).toBeNull();
  expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull();
  expect(screen.getByDisplayValue('My draft')).toBeVisible();
  context.requestWindowClose();
  await screen.findByRole('dialog', { name: 'Save your changes?' });
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByDisplayValue('My draft')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull();
  expect(context.close).toHaveBeenCalledOnce();
  expect(context.read().title.und).toBe('External name');
});

it('does not report a conflict as a failed save', async () => {
  useLegacyMetadataDialog();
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
  useLegacyMetadataDialog();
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
    expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull();
    expect(context.read().title.und).toBe('External name');
  } finally {
    stopActive();
    stopEvents();
    client.clear();
  }
});

it('offers shipped orthographies after reopening an existing language and registers only the selected one', async () => {
  useLegacyMetadataDialog();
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
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: false,
  });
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
    expect(name).toHaveAccessibleDescription('Enter a name.');
    expect(document.querySelector('.panel-form-error, .transcription-toast')).toBeNull();
    fireEvent.change(name, { target: { value: 'Revised project' } });
    expect(name).not.toHaveAttribute('aria-describedby');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    context.requestWindowClose();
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
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

it('keeps selected languages visible during alias search and saves just the checked identities', async () => {
  const created = vi.fn();
  const f = fixture(false, false, false, { multipleObjects: true, created }, (session) => {
    const id = 'second';
    const node = callDesktopSession(session, 'catalog.getLanguage', { id }) as { revision: number };
    callDesktopSession(session, 'catalog.updateLanguage', {
      id,
      operationId: 'search-alias',
      expectedRevision: node.revision,
      change: { action: 'profile', fields: {}, searchAliasChanges: [{ id: null, alias: 'Delta' }] },
    });
  });
  const objects = within(await screen.findByRole('group', { name: /Object languages/ }));
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'Delta' } });
  const choices = objects.getAllByRole('checkbox');
  expect(choices[0]).toHaveAccessibleName('Other');
  expect(choices[1]).toHaveAccessibleName('Karang');
  expect(choices[1]).toBeChecked();
  fireEvent.click(choices[1]!);
  expect(objects.getAllByRole('checkbox')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Transcript name (required)'), {
    target: { value: 'Filtered' },
  });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Create transcript' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Create transcript' }));
  await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
  const id = created.mock.calls[0]![0];
  const expected = f.read().workingLanguages;
  resetDesktopSessions();
  const opened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(opened.sessionId, 'manuscripts.metadata.get', { id })).toMatchObject({
    objectLanguages: [{ languageId: 'second', orthographyId: null }],
    workingLanguages: expected,
  });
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
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Create transcript' })).toBeEnabled(),
      );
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

it.each([false, true])(
  'shows display names on new transcript object languages (editor %s)',
  async (enabled) => {
    Object.assign(featureFlags, { desktopLanguageDisplayEnabled: enabled });
    const created = vi.fn();
    fixture(false, false, false, { multipleObjects: true, created }, (session) => {
      const project = callDesktopSession(session, 'project.metadata.get', {
        id: 'project',
      }) as MetadataSnapshot;
      callDesktopSession(session, 'project.metadata.update', {
        id: 'project',
        expectedRevision: project.revision,
        operationId: 'seed-manuscript-display',
        patch: {
          objectLanguages: [{ languageId: 'south' }, { languageId: 'second' }],
          workingLanguages: project.workingLanguages,
          newLanguages: [
            {
              draftId: 'south',
              parentId: 'language',
              varietyKind: 'dialect',
              definition: { name: { und: 'South' }, sourceType: 'user-custom' },
            },
          ],
          languageDisplays: [{ languageId: 'south', mode: 'custom', customValue: 'Village' }],
        },
      });
      const other = callDesktopSession(session, 'catalog.getLanguage', { id: 'second' }) as {
        revision: number;
      };
      callDesktopSession(session, 'catalog.updateLanguage', {
        id: 'second',
        operationId: 'display-search-alias',
        expectedRevision: other.revision,
        change: {
          action: 'profile',
          fields: {},
          searchAliasChanges: [{ id: null, alias: 'Delta' }],
        },
      });
    });
    const objects = within(await screen.findByRole('group', { name: /Object languages/ }));
    expect(objects.getByRole('checkbox', { name: 'Village' })).toBeChecked();
    expect(objects.queryByRole('checkbox', { name: 'Karang › South' })).toBeNull();
    expect(objects.getByRole('checkbox', { name: 'Other' })).toBeChecked();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Village' } });
    expect(objects.getByRole('checkbox', { name: 'Village' })).toBeChecked();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'South' } });
    expect(objects.getByRole('checkbox', { name: 'Village' })).toBeChecked();
    fireEvent.change(screen.getByLabelText('Transcript name (required)'), {
      target: { value: 'Shown names' },
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Create transcript' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create transcript' }));
    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
  },
);

it.each([false, true])(
  'names unsaved new-transcript varieties by their own name (editor %s)',
  async (enabled) => {
    Object.assign(featureFlags, { desktopLanguageDisplayEnabled: enabled });
    fixture(false, false, false, { multipleObjects: true, created: vi.fn() }, (session) => {
      const project = callDesktopSession(session, 'project.metadata.get', {
        id: 'project',
      }) as MetadataSnapshot;
      callDesktopSession(session, 'project.metadata.update', {
        id: 'project',
        expectedRevision: project.revision,
        operationId: 'seed-manuscript-root-name',
        patch: {
          objectLanguages: [{ languageId: 'south' }, { languageId: 'second' }],
          workingLanguages: project.workingLanguages,
          newLanguages: [
            {
              draftId: 'south',
              parentId: 'language',
              varietyKind: 'dialect',
              definition: { name: { und: 'South' }, sourceType: 'user-custom' },
            },
          ],
        },
      });
    });
    const objects = within(await screen.findByRole('group', { name: /Object languages/ }));
    expect(objects.getByRole('checkbox', { name: 'South' })).toBeChecked();
    expect(objects.queryByRole('checkbox', { name: 'Karang › South' })).toBeNull();
  },
);

it('keeps the project draft while saving a local distribution place separately', async () => {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const context = fixture(false, true);
    fireEvent.change(await screen.findByDisplayValue('Original'), {
      target: { value: 'Pending project title' },
    });
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    fireEvent.click(screen.getByRole('tab', { name: 'Language distribution' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add place' }));
    fireEvent.change(screen.getByLabelText('Administrative area or description'), {
      target: { value: 'Local hamlet' },
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Basic information' }));
    expect(screen.getByDisplayValue('Local hamlet')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save place' }));
    expect(await screen.findByText('Local hamlet')).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Basic information' }));
    expect(screen.getByDisplayValue('Pending project title')).toBeVisible();
    expect(context.read().revision).toBe(0);
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

it('reveals a missing language at its role checkbox before committing a language draft', async () => {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture();
    await screen.findByDisplayValue('Original');
    const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
    tab('Project languages');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Object languages' }));
    const roles = screen.getByText('Project language roles', { selector: 'summary span' });
    fireEvent.click(roles);
    expect(roles.closest('details')!.open).toBe(false);
    expect(screen.getByRole('tab', { name: 'Orthographies' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    const input = await screen.findByRole('checkbox', { name: 'Object languages' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(roles.closest('details')!.open).toBe(true);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Select at least one object language.');
    expect(document.querySelector('.panel-form-error, .transcription-toast')).toBeNull();
    expect(f.read().revision).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    tab('Basic information');
    expect(screen.getByDisplayValue('Original')).toBeVisible();
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

it('opens a language editor immediately and keeps a draft until it is saved or cancelled', async () => {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture();
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    const name = await screen.findByRole('textbox', { name: 'Name' });
    expect(screen.queryByRole('button', { name: 'Save language' })).toBeNull();
    expect(f.read().revision).toBe(0);
    expect(screen.queryByLabelText('Classification path')).toBeNull();
    const iso = screen.getByLabelText('ISO 639-3');
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.change(iso, { target: { value: 'XX' } });
    const save = screen.getByRole('button', { name: 'Save language' });
    const basic = name.closest('details')!;
    fireEvent.click(basic.querySelector('summary')!);
    fireEvent.click(save);
    expect(basic.open).toBe(true);
    expect(name).toHaveFocus();
    const bar = within(save.closest('footer')!);
    await bar.findByText('Errors: 2');
    fireEvent.change(name, { target: { value: 'Karang' } });
    expect(iso).toHaveAttribute('aria-invalid', 'true');
    await bar.findByText('Errors: 1');
    fireEvent.change(iso, { target: { value: '' } });
    expect(save).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Orthographies' })).toBeEnabled();
    fireEvent.change(name, { target: { value: 'Discard draft' } });
    expect(screen.getByRole('button', { name: 'Save language' })).toBeEnabled();
    expect(screen.getByRole('tab', { name: 'Orthographies' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Karang');
    expect(screen.getByRole('tab', { name: 'Orthographies' })).toBeEnabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Saved language' },
    });
    fireEvent.click(screen.getByText('Language identifiers', { selector: 'summary span' }));
    fireEvent.change(screen.getByLabelText('Canonical tag'), { target: { value: 'kth' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await screen.findByRole('heading', { name: 'Saved language' });
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Saved language');
    expect(
      await callDesktopSession(f.sessionId, 'catalog.getLanguage', { id: 'language' }),
    ).toMatchObject({
      name: { und: 'Saved language' },
      profile: { fields: { canonical_tag: 'kth', classification_path: 'Existing path' } },
    });
    expect(screen.queryByRole('button', { name: 'Save language' })).toBeNull();
    cleanup();
    resetDesktopSessions();
    const reopened = openDesktopSession(f.folder, [f.folder]);
    expect(
      await callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'language' }),
    ).toMatchObject({
      name: { und: 'Saved language' },
      profile: { fields: { canonical_tag: 'kth', classification_path: 'Existing path' } },
    });
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

it('keeps only root languages in the directory and adds local varieties under dialects', async () => {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture(false, false, true);
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    const profileName = await screen.findByRole('textbox', { name: 'Name' });
    const trigger = screen.getByText('Dialects and local varieties', { selector: 'summary span' });
    const panel = within(trigger.closest('section')!);
    expect(panel.getByRole('list')).toBeVisible();
    const add = panel.getByRole('button', { name: 'Add dialect' });
    const working = screen.getByRole('checkbox', { name: 'Working languages' });
    fireEvent.click(working);
    expect(add).toBeEnabled();
    fireEvent.click(working);
    expect(add).toBeEnabled();
    fireEvent.change(profileName, { target: { value: 'Unsaved parent' } });
    expect(add).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const folded = screen
      .getByText('Dialects and local varieties', { selector: 'summary span' })
      .closest('section')!;
    const childPanel = within(folded);
    fireEvent.click(childPanel.getByRole('button', { name: 'Add dialect' }));
    const dialect = childPanel.getByRole('textbox', { name: 'Dialects, entry 1' });
    expect(dialect).toHaveFocus();
    fireEvent.change(dialect, { target: { value: 'Hill dialect' } });
    fireEvent.click(childPanel.getByRole('button', { name: 'Add dialect' }));
    fireEvent.change(childPanel.getByRole('textbox', { name: 'Dialects, entry 2' }), {
      target: { value: 'Discarded' },
    });
    fireEvent.click(childPanel.getByRole('button', { name: 'Remove Dialects, Discarded' }));
    expect(dialect).toHaveFocus();
    expect(childPanel.queryByRole('button', { name: 'Add local variety' })).toBeNull();
    expect(f.read().revision).toBe(0);
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
      target: { value: 'Parent saved' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await screen.findByRole('heading', { name: 'Parent saved' });
    expect(f.read().revision).toBe(1);
    expect(
      screen.getByText('Dialects and local varieties', { selector: 'summary span' }),
    ).toBeVisible();
    const hill = await screen.findByRole('button', { name: 'Hill dialect' });
    expect(within(screen.getByRole('complementary')).queryByText('Hill dialect')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Working languages' }));
    expect(screen.getByRole('checkbox', { name: 'Object languages' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Working languages' }));
    fireEvent.click(hill);
    await screen.findByRole('heading', { name: 'Hill dialect' });
    const tree = () => within(screen.getByRole('list', { name: 'Dialects and local varieties' }));
    expect(tree().getAllByRole('listitem')).toHaveLength(2);
    const sub = screen.getByText('Dialects and local varieties', { selector: 'summary span' });
    fireEvent.click(screen.getByRole('button', { name: 'Add local variety' }));
    const vernacular = screen.getByRole('textbox', { name: 'Local varieties, entry 1' });
    expect(vernacular).toHaveFocus();
    const save = screen.getByRole('button', { name: 'Save language' });
    expect(vernacular).toBeInvalid();
    fireEvent.change(vernacular, { target: { value: 'Valley speech' } });
    fireEvent.click(save);
    await waitFor(() => expect(f.read().revision).toBe(2));
    await waitFor(() => expect(sub).not.toBeInTheDocument());
    await screen.findByText('Dialects and local varieties', { selector: 'summary span' });
    await screen.findByRole('button', { name: 'Valley speech' });
    const saved = f.read();
    const readLanguage = (id: string) =>
      callDesktopSession(f.sessionId, 'catalog.getLanguage', { id });
    expect(saved.objectLanguages).toHaveLength(1);
    const leaf = saved.objectLanguages[0]!.languageId;
    const valley = await readLanguage(leaf);
    expect(valley).toMatchObject({
      varietyKind: 'vernacular',
      iso6393: null,
      name: { und: 'Valley speech' },
    });
    const dialectId = (valley as { parentId: string }).parentId;
    const hillNode = (await readLanguage(dialectId)) as { parentId: string };
    expect(hillNode).toMatchObject({
      varietyKind: 'dialect',
      iso6393: null,
      name: { und: 'Hill dialect' },
    });
    expect(await readLanguage(hillNode.parentId)).toMatchObject({ id: hillNode.parentId });
    expect(saved.workingLanguages.map((row) => row.languageId)).toEqual([hillNode.parentId]);
    expect(screen.queryByRole('button', { name: 'Add dialect' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Valley speech/ }));
    await screen.findByRole('heading', { name: 'Valley speech' });
    expect(tree().getAllByRole('listitem')).toHaveLength(3);
    expect(tree().getByText('Valley speech', { selector: 'strong' })).toBeVisible();
    fireEvent.click(tree().getByRole('button', { name: 'Hill dialect' }));
    await screen.findByRole('heading', { name: 'Hill dialect' });
    expect(
      screen.getByText('Dialects and local varieties', { selector: 'summary span' }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Valley speech' }));
    expect(await readLanguage(leaf)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Keep Valley speech' }));
    expect(screen.queryByRole('button', { name: 'Save language' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Valley speech' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hill renamed' } });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save language' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await screen.findByRole('heading', { name: 'Hill renamed' });
    expect(f.read().revision).toBe(3);
    expect(f.read().objectLanguages).toEqual([{ languageId: dialectId, orthographyId: null }]);
    cleanup();
    resetDesktopSessions();
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: leaf })).toBeNull();
    expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: dialectId })).toMatchObject({
      name: { und: 'Hill renamed' },
    });
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

it('retains unassigned language records across session reopen and role undo/redo', async () => {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture();
    await screen.findByDisplayValue('Original');
    const languages = () => fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    languages();
    fireEvent.click(await screen.findByRole('button', { name: 'New language' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Island' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await screen.findByRole('heading', { name: 'Island' });
    const id = f.read().objectLanguages[1]!.languageId;
    fireEvent.click(screen.getByRole('checkbox', { name: 'Object languages' }));
    expect(screen.getByText(/New transcripts will no longer include Island/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await waitFor(() => expect(f.read().objectLanguages).toHaveLength(1));
    expect(f.close).not.toHaveBeenCalled();
    expect(f.read().title).toEqual({ und: 'Original' });
    cleanup();
    const scopeId = 'project/project';
    const state = (scope: string) =>
      callDesktopSession(f.sessionId, 'history.state', { scopeId: scope }) as ReturnType<
        typeof import('../db/desktop/sessionHistory').historyState
      >;
    const replay = (direction: 'undo' | 'redo') => {
      const frame = state(scopeId)[direction].at(-1)!;
      return callDesktopSession(f.sessionId, 'history.' + direction, {
        scopeId,
        operationId: direction + '-role',
        frameId: frame.frameId,
        revisions: Object.fromEntries(
          frame.scopeIds.map((scope) => [scope, state(scope).revision]),
        ),
      });
    };
    await replay('undo');
    expect(f.read().objectLanguages[1]?.languageId).toBe(id);
    await replay('redo');
    expect(f.read().objectLanguages).toHaveLength(1);
    resetDesktopSessions();
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    const read = () =>
      callDesktopSession(sessionId, 'project.metadata.get', { id: 'project' }) as MetadataSnapshot;
    expect(read().objectLanguages).toHaveLength(1);
    expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id })).toMatchObject({
      name: { und: 'Island' },
    });
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

it('uses the bundled name catalog for a new project language and reads its identity back', async () => {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture(false, false, true);
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    fireEvent.click(await screen.findByRole('button', { name: 'New language' }));
    const search = screen.getByRole('combobox', {
      name: 'Choose from the language name catalog (optional)',
    });
    fireEvent.change(search, { target: { value: 'fra' } });
    fireEvent.click(await screen.findByRole('option', { name: /^French$/ }));
    expect(screen.getByLabelText('Name')).toHaveValue('French');
    expect(screen.getByLabelText('ISO 639-3')).toHaveValue('fra');
    expect(search).toHaveAttribute('aria-expanded', 'false');
    expect(f.read().revision).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await screen.findByRole('heading', { name: 'French' });
    const french = f.read().objectLanguages.at(-1)!;
    const reopened = await callDesktopSession(f.sessionId, 'catalog.getLanguage', {
      id: french.languageId,
    });
    expect(reopened).toMatchObject({ iso6393: 'fra', sourceType: 'built-in-reviewed' });
    expect(f.read().workingLanguages).not.toContainEqual(french);
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

it('keeps new role bindings and defaults when saving a separate project draft', async () => {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture();
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole('button', { name }));
    const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
    const fill = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.change(await screen.findByDisplayValue('Original'), {
      target: { value: 'Title draft' },
    });
    tab('Project languages');
    await click('New language');
    fill('Name', 'Valley');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Working languages' }));
    await click('Save language');
    await screen.findByRole('heading', { name: 'Valley' });
    expect(f.read().title).toEqual({ und: 'Original' });
    const id = f.read().objectLanguages[1]!.languageId;
    expect(f.read().workingLanguages[1]!.languageId).toBe(id);
    await click('Manage orthographies');
    expect(screen.getByRole('tab', { name: 'Orthographies' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await click('New orthography');
    fill('Name', 'Practical');
    fill('Script code', 'Latn');
    fill('Example characters (space-separated)', 'a b c');
    fill('Equivalent variants (one group per line, space-separated)', 'a ɑ');
    fill('Display order (space-separated, unlisted characters keep their order)', 'b a');
    await click('Save orthography');
    await screen.findByText('b a c');
    tab('Project languages');
    const beforeBrowse = f.read();
    expect(screen.queryByRole('combobox', { name: /Orthographies/ })).toBeNull();
    await click('Manage orthographies');
    await screen.findByText('b a c');
    expect(f.read()).toEqual(beforeBrowse);
    fireEvent.click(screen.getByText('Writing sample'));
    fill('Find characters in this orthography', 'ɑ');
    expect(screen.getByText('a')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Set default' })).toBeNull();
    tab('Project languages');
    const choice = (await screen.findByLabelText('Object language')) as HTMLSelectElement;
    const value = choice.options[1]!.value;
    fireEvent.change(choice, { target: { value } });
    fill('Working language', value);
    await click('Save language');
    await waitFor(() => expect(f.read().objectLanguages[1]!.orthographyId).toBe(value));
    expect(await screen.findByLabelText('Object language')).toHaveDisplayValue('Practical · Latn');
    expect(screen.getByLabelText('Working language')).toHaveDisplayValue('Practical · Latn');
    await click('Manage orthographies');
    expect(await screen.findByRole('note')).toHaveTextContent('Project defaults');
    await screen.findByText('b a c');
    tab('Project languages');
    fireEvent.change(await screen.findByLabelText('Working language'), {
      target: { value: '' },
    });
    await click('Save language');
    await waitFor(() => expect(f.read().workingLanguages[1]!.orthographyId).toBeNull());
    expect(await screen.findByLabelText('Working language')).toHaveValue('');
    expect(screen.getByLabelText('Object language')).toHaveValue(value);
    tab('Population and use');
    const add = (await screen.findAllByRole('button', { name: 'Add record' }))[0]!;
    fireEvent.click(add);
    fill('First-language speakers', '0');
    fill('Year (optional)', '2000');
    await click('Save record');
    await screen.findByText('2000');
    expect(document.activeElement?.textContent).toBe('Edit');
    const literacy = screen.getByText('Literacy', { selector: 'summary span' });
    fireEvent.click(literacy);
    const section = literacy.closest('details')!;
    fireEvent.click(section.querySelector('button')!);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      screen.getByText('Literacy', { selector: 'summary span' }).closest('details')?.open,
    ).toBe(true);
    expect(document.activeElement?.textContent).toBe('Add record');
    tab('Basic information');
    expect(await screen.findByText('Schemes: 1')).toBeVisible();
    expect(screen.getByText('Places: 0')).toBeVisible();
    expect(screen.getByText('Transcripts: 0 · Texts: 0')).toBeVisible();
    const divider = screen.getByRole('separator', { name: 'Resize columns' });
    fireEvent.keyDown(divider, { key: 'Home' });
    expect(divider).toHaveAttribute('aria-valuenow', '320');
    fireEvent.doubleClick(divider);
    expect(divider).toHaveAttribute('aria-valuenow', '448');
    expect(screen.getByDisplayValue('Title draft')).toBeVisible();
    await click('Save changes');
    await waitFor(() => expect(f.read().title).toEqual({ und: 'Title draft' }));
    const row = f.read().objectLanguages[1]!;
    expect(row.languageId).toBe(id);
    expect(row.orthographyId).not.toBeNull();
    expect(f.read().workingLanguages[1]).toEqual({ languageId: id, orthographyId: null });
    cleanup();
    resetDesktopSessions();
    const reopened = openDesktopSession(f.folder, [f.folder]);
    const data = (await callDesktopSession(reopened.sessionId, 'project.metadata.get', {
      id: 'project',
    })) as MetadataSnapshot;
    expect(data.objectLanguages[1]).toEqual(row);
    expect(data.workingLanguages[1]).toEqual({ languageId: id, orthographyId: null });
    expect(callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id })).toMatchObject({
      parentId: null,
      profile: { observations: [{ year: 2000, values: { speaker_count_l1: 0 } }] },
    });
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

it('retries the same scheme operation after losing both the commit and inspection responses', async () => {
  const enabled = featureFlags.desktopFieldworkPanelsEnabled;
  const tabs = featureFlags.desktopProjectInfoTabsEnabled;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture(true);
    fireEvent.change(await screen.findByDisplayValue('Original'), {
      target: { value: 'Discard me' },
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Orthographies' }));
    fireEvent.click(await screen.findByRole('button', { name: 'New orthography' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Unique scheme' } });
    fireEvent.change(screen.getByLabelText('Script code'), { target: { value: 'Latn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save orthography' }));
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByDisplayValue('Unique scheme')).toBeDisabled();
    expect(retry).toHaveFocus();
    expect(await screen.findByText(/The save result is unconfirmed/)).toHaveClass(
      'transcription-toast-text',
    );
    expect(document.querySelector('.directory-content')).not.toHaveTextContent(
      'The save result is unconfirmed',
    );
    const schemes = () =>
      callDesktopSession(f.sessionId, 'orthographies.list', { languageId: 'language' });
    expect(schemes()).toHaveLength(1);
    f.allow();
    fireEvent.click(retry);
    await screen.findByRole('heading', { name: 'Unique scheme' });
    expect(schemes()).toHaveLength(1);
    const saved = schemes();
    fireEvent.click(screen.getByRole('tab', { name: 'Basic information' }));
    expect(await screen.findByDisplayValue('Discard me')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull();
    await waitFor(() => expect(f.close).toHaveBeenCalledOnce());
    expect(f.read().title.und).toBe('Original');
    cleanup();
    resetDesktopSessions();
    const reopened = openDesktopSession(f.folder, [f.folder]);
    expect(
      callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
    ).toMatchObject({ title: { und: 'Original' } });
    expect(
      callDesktopSession(reopened.sessionId, 'orthographies.list', { languageId: 'language' }),
    ).toEqual(saved);
  } finally {
    Object.assign(featureFlags, {
      desktopProjectInfoTabsEnabled: tabs,
      desktopFieldworkPanelsEnabled: enabled,
    });
  }
});

it.each([false, true])(
  'preserves directory data on a title edit with fieldwork off and tabs=%s',
  async (tabs) => {
    const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
    Object.assign(featureFlags, {
      desktopProjectInfoTabsEnabled: tabs,
      desktopFieldworkPanelsEnabled: false,
    });
    try {
      const f = fixture();
      const name = await screen.findByDisplayValue('Original');
      expect(screen.queryByRole('tab', { name: 'Orthographies' })).toBeNull();
      const place = {
        id: '',
        description: 'Offline',
        country_code: null,
        latitude: 0,
        longitude: 0,
      };
      const saved = callDesktopSession(f.sessionId, 'catalog.updateLanguage', {
        id: 'language',
        operationId: 'offline-place',
        expectedRevision: 0,
        change: { action: 'place', value: place },
      });
      fireEvent.change(name, { target: { value: 'Renamed' } });
      fireEvent.click(screen.getByRole('button', { name: tabs ? 'Save changes' : 'Save' }));
      await waitFor(() => expect(f.close).toHaveBeenCalledOnce());
      expect(f.read().title.und).toBe('Renamed');
      resetDesktopSessions();
      const reopened = openDesktopSession(f.folder, [f.folder]);
      expect(
        callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'language' }),
      ).toEqual(saved);
    } finally {
      Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
    }
  },
);

it('keeps the parent draft when retrying a failed refresh after a successful role write', async () => {
  const enabled = featureFlags.desktopFieldworkPanelsEnabled;
  const tabs = featureFlags.desktopProjectInfoTabsEnabled;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture();
    fireEvent.change(await screen.findByDisplayValue('Original'), {
      target: { value: 'Draft project' },
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    fireEvent.click(await screen.findByRole('button', { name: 'New language' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Island' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Working languages' }));
    f.interruptRefresh();
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    const retry = await screen.findByRole('button', { name: 'Retry' });
    const committed = f.read();
    expect(committed.objectLanguages).toHaveLength(2);
    expect(committed.title.und).toBe('Original');
    fireEvent.click(retry);
    await screen.findByRole('heading', { name: 'Island' });
    fireEvent.click(screen.getByRole('tab', { name: 'Basic information' }));
    expect(screen.getByDisplayValue('Draft project')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(f.close).toHaveBeenCalledOnce());
    expect(f.read()).toMatchObject({
      title: { und: 'Draft project' },
      objectLanguages: committed.objectLanguages,
      workingLanguages: committed.workingLanguages,
    });
  } finally {
    Object.assign(featureFlags, {
      desktopProjectInfoTabsEnabled: tabs,
      desktopFieldworkPanelsEnabled: enabled,
    });
  }
});

it('ignores a late place lookup after cancellation and switching languages, without writing either draft', async () => {
  const {
    desktopProjectInfoTabsEnabled,
    desktopFieldworkPanelsEnabled,
    desktopDistributionOnlineEnabled,
  } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
    desktopDistributionOnlineEnabled: true,
  });
  try {
    const f = fixture();
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole('button', { name }));
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    await click('New language');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Island' } });
    await click('Save language');
    await screen.findByRole('heading', { name: 'Island' });
    const ids = new Set(
      [...f.read().objectLanguages, ...f.read().workingLanguages].map((r) => r.languageId),
    );
    const profiles = () =>
      [...ids].map((id) => callDesktopSession(f.sessionId, 'catalog.getLanguage', { id }));
    const before = profiles();
    expect(before).toHaveLength(2);
    let finish!: () => void;
    const search = vi.fn(
      () =>
        new Promise<PlaceSuggestion[]>((resolve) => {
          finish = () =>
            resolve([
              { description: 'Late result', country_code: null, latitude: 12, longitude: 23 },
            ]);
        }),
    );
    f.host.searchPlace = search;
    f.host.getPlaceSearchConfig = async () => ({ provider: 'locationiq' });
    fireEvent.click(screen.getByRole('tab', { name: 'Language distribution' }));
    await click('Add place');
    await click('Search online');
    fireEvent.change(await screen.findByLabelText('Enter a place name'), {
      target: { value: 'Island' },
    });
    expect(search).not.toHaveBeenCalled();
    await click('Search online');
    expect(search).toHaveBeenCalledOnce();
    await click('Cancel');
    await click('Karang');
    await screen.findByRole('heading', { name: 'Karang' });
    await click('Add place');
    const description = screen.getByLabelText('Administrative area or description');
    fireEvent.change(description, { target: { value: 'Manual draft' } });
    await click('Search online');
    await act(async () => {
      finish();
    });
    expect(description).toHaveValue('Manual draft');
    expect(await screen.findByLabelText('Enter a place name')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Use' })).toBeNull();
    await click('Cancel');
    expect(profiles()).toEqual(before);
  } finally {
    Object.assign(featureFlags, {
      desktopProjectInfoTabsEnabled,
      desktopFieldworkPanelsEnabled,
      desktopDistributionOnlineEnabled,
    });
  }
});

it('confirms deletion of a different directory row and retains the unrelated project draft', async () => {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    const f = fixture();
    fireEvent.change(await screen.findByDisplayValue('Original'), { target: { value: 'Pending' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole('button', { name }));
    await click('New language');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Island' } });
    await click('Save language');
    await screen.findByRole('heading', { name: 'Island' });
    const id = f.read().objectLanguages[1]!.languageId;
    fireEvent.click(screen.getByRole('button', { name: /^Karang/ }));
    await screen.findByRole('heading', { name: 'Karang' });
    await click('Delete Island');
    await click('Cancel');
    expect(f.read().objectLanguages).toHaveLength(2);
    await click('Delete Island');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Delete language' })).toBeEnabled(),
    );
    await click('Delete language');
    await screen.findByRole('heading', { name: 'Karang' });
    expect(f.read().objectLanguages).toHaveLength(1);
    expect(f.read().title).toEqual({ und: 'Original' });
    fireEvent.click(screen.getByRole('tab', { name: 'Basic information' }));
    expect(screen.getByDisplayValue('Pending')).toBeVisible();
    cleanup();
    resetDesktopSessions();
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id })).toBeNull();
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
});

async function withDirectory(
  run: (f: ReturnType<typeof fixture>) => Promise<void>,
  prepare?: (sessionId: string) => void,
) {
  const { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopProjectInfoTabsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  try {
    await run(fixture(false, false, false, undefined, prepare));
  } finally {
    Object.assign(featureFlags, { desktopProjectInfoTabsEnabled, desktopFieldworkPanelsEnabled });
  }
}

it('identifies an existing Glottocode before submitting a language draft', () =>
  withDirectory(
    async (f) => {
      await screen.findByDisplayValue('Original');
      fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
      await screen.findByDisplayValue('Karang');
      const code = screen.getByLabelText('Glottocode');
      fireEvent.change(code, { target: { value: 'demo1234' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
      expect(code).toHaveFocus();
      expect(code).toHaveAccessibleDescription(/Other/);
      fireEvent.change(code, { target: { value: 'demo1235' } });
      expect(code).toHaveAttribute('aria-invalid', 'false');
      expect(f.read().revision).toBe(0);
    },
    (sessionId) => {
      callDesktopSession(sessionId, 'catalog.ensureProjectDefinition', {
        name: { und: 'Other' },
        sourceType: 'user-custom',
        glottocode: 'demo1234',
      });
    },
  ));

it('recovers the detail after a read error and focuses invalid codes across folded sections', () =>
  withDirectory(async (f) => {
    await screen.findByDisplayValue('Original');
    f.interruptDetail();
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(retry.closest('[data-narrow-detail]')).toHaveAttribute('data-narrow-detail', 'true');
    fireEvent.click(retry);
    expect(await screen.findByRole('textbox', { name: 'Name' })).toHaveFocus();
    const codes = ['glottocode', 'iso6391', 'iso6392b', 'iso6392t'].map((key) =>
      document.querySelector<HTMLInputElement>('input[name=' + key + ']')!,
    );
    for (const input of codes) fireEvent.change(input, { target: { value: 'X' } });
    const save = screen.getByRole('button', { name: 'Save language' });
    for (const input of codes) {
      fireEvent.click(save);
      expect(input).toHaveFocus();
      expect(input).toHaveAttribute('aria-invalid', 'true');
      fireEvent.change(input, { target: { value: '' } });
    }
    expect(save).not.toBeInTheDocument();
    expect(f.read().revision).toBe(0);
  }));

it('keeps the whole draft and names the referenced dialect when a batch deletion fails', () =>
  withDirectory(async (f) => {
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    const showChildren = async () => {
      await screen.findByText('Dialects and local varieties', { selector: 'summary span' });
    };
    await showChildren();
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    for (const [index, value] of ['First', 'Second'].entries()) {
      click('Add dialect');
      fireEvent.change(screen.getByRole('textbox', { name: 'Dialects, entry ' + (index + 1) }), {
        target: { value },
      });
    }
    click('Save language');
    await waitFor(() => expect(f.read().revision).toBe(1));
    await showChildren();
    const before = f.read();
    const secondId = before.objectLanguages.find(
      (row) =>
        (
          callDesktopSession(f.sessionId, 'catalog.getLanguage', { id: row.languageId }) as {
            name: { und: string };
          }
        ).name.und === 'Second',
    )!.languageId;
    const db = requireDesktopSession(f.sessionId).db;
    db.exec(
      "INSERT INTO speakers(id,name,code,code_key,created_at,updated_at) VALUES('speaker','S','S','S','now','now')",
    );
    db.prepare(
      "INSERT INTO person_languages(person_id,id,language_id) VALUES('speaker','link',?)",
    ).run(secondId);
    click('Delete First');
    click('Delete Second');
    const name = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: 'Changed parent' } });
    click('Save language');
    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent('Second');
    expect(error).toHaveFocus();
    expect(name).toHaveValue('Changed parent');
    expect(f.read()).toEqual(before);
    expect(screen.getByText('S')).toBeVisible();
    click('Keep Second');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save language' })).toBeEnabled(),
    );
    click('Save language');
    await screen.findByRole('heading', { name: 'Changed parent' });
    expect(f.read().objectLanguages.map((row) => row.languageId)).toEqual([secondId]);
  }));

it('shows defaults without repeating the orthography list and opens management only via the dedicated action', async () => {
  await withDirectory(
    async (f) => {
      await screen.findByDisplayValue('Original');
      const before = f.read();
      const tab = screen.getByRole('tab', { name: 'Project languages' });
      fireEvent.click(tab);
      const defaults = await screen.findByLabelText('Object language');
      const section = defaults.closest('details')!;
      expect(section.querySelector('summary')).toHaveTextContent('Default orthography');
      expect(section.querySelector('ul')).toBeNull();
      expect(defaults.querySelectorAll('option')).toHaveLength(3);
      expect(tab).toHaveAttribute('aria-selected', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Manage orthographies' }));
      const picker = (await screen.findByRole('combobox', {
        name: 'Orthographies',
      })) as HTMLSelectElement;
      expect(picker.options).toHaveLength(2);
      const other = picker.options[1]!;
      fireEvent.change(picker, { target: { value: other.value } });
      const otherName = other.text.split(' · ')[0]!;
      expect(screen.getByLabelText('Name')).toHaveValue(otherName);
      fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Draft' } });
      expect(picker).toBeDisabled();
      expect(screen.getByRole('button', { name: 'New orthography' })).toBeDisabled();
      expect(tab).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.getByLabelText('Name')).toHaveValue(otherName);
      expect(screen.getByRole('combobox', { name: 'Orthographies' })).toBeEnabled();
      expect(f.read()).toEqual(before);
    },
    (session) => {
      for (const name of ['Script A', 'Script B'])
        createOrthography(requireDesktopSession(session).db, {
          name: { und: name },
          languageId: 'language',
          sourceType: 'user-custom',
          scriptTag: 'Latn',
        });
    },
  );
});

it('adds the object role without sending removals and preserves the working default across reopen', async () => {
  let lang = '',
    scheme = '';
  await withDirectory(
    async (f) => {
      f.requireRoleOnly();
      await screen.findByDisplayValue('Original');
      fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
      fireEvent.click(await screen.findByRole('button', { name: /^Chinese/ }));
      await screen.findByRole('heading', { name: 'Chinese' });
      const object = screen.getByRole('checkbox', { name: 'Object languages' });
      expect(object).not.toBeChecked();
      fireEvent.click(object);
      fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
      await waitFor(() => expect(f.read().revision).toBe(2));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Manage orthographies' })).toBeEnabled(),
      );
      cleanup();
      resetDesktopSessions();
      const reopened = openDesktopSession(f.folder, [f.folder]);
      const saved = callDesktopSession(reopened.sessionId, 'project.metadata.get', {
        id: 'project',
      }) as MetadataSnapshot;
      expect(saved.objectLanguages).toContainEqual({ languageId: lang, orthographyId: null });
      expect(saved.workingLanguages).toEqual([{ languageId: lang, orthographyId: scheme }]);
    },
    (session) => {
      lang = (
        callDesktopSession(session, 'catalog.ensureProjectDefinition', {
          iso6393: 'zho',
          name: { und: 'Chinese' },
          sourceType: 'user-custom',
        }) as { id: string }
      ).id;
      scheme = (
        createOrthography(requireDesktopSession(session).db, {
          name: { und: 'Hanyu Pinyin' },
          languageId: lang,
          sourceType: 'user-custom',
          scriptTag: 'Latn',
        }) as { id: string }
      ).id;
      callDesktopSession(session, 'project.metadata.update', {
        id: 'project',
        operationId: 'setup',
        expectedRevision: 0,
        patch: {
          objectLanguages: [{ languageId: 'language', orthographyId: null }],
          workingLanguages: [{ languageId: lang, orthographyId: scheme }],
          newLanguages: [],
        },
      });
    },
  );
});

it('saves scheme details, cancels removal safely and deletes only the selected scheme on reopen', () =>
  withDirectory(async (f) => {
    await screen.findByDisplayValue('Original');
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole('button', { name }));
    fireEvent.click(screen.getByRole('tab', { name: 'Orthographies' }));
    await click('New orthography');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Field spelling' } });
    fireEvent.change(screen.getByLabelText('Script code'), { target: { value: 'Latn' } });
    await click('Save orthography');
    await screen.findByRole('heading', { name: 'Field spelling' });
    expect(screen.queryByRole('button', { name: 'Save orthography' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Revised spelling' } });
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
    await click('Save orthography');
    await screen.findByRole('heading', { name: 'Revised spelling' });
    const list = (sessionId: string) =>
      callDesktopSession(sessionId, 'orthographies.list', { languageId: 'language' });
    expect(list(f.sessionId)).toMatchObject([
      { name: { und: 'Revised spelling' }, scriptTag: 'Latn' },
    ]);
    await click('Remove');
    await click('Cancel');
    expect(screen.getByRole('button', { name: 'Remove' })).toHaveFocus();
    expect(list(f.sessionId)).toHaveLength(1);
    await click('Remove');
    await click('Remove orthography');
    expect(await screen.findByText(/Undo or redo history still references/)).toHaveClass(
      'transcription-toast-text',
    );
    expect(list(f.sessionId)).toHaveLength(1);
    cleanup();
    resetDesktopSessions();
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    rememberOpenProjectSession(sessionId);
    render(
      <RouterProvider
        router={createMemoryRouter([
          {
            path: '/',
            element: (
              <LocaleProvider locale="en-US">
                <ToastProvider>
                  <DesktopMetadataDialog
                    host={f.host}
                    sessionId={sessionId}
                    kind="project"
                    id="project"
                    onClose={f.close}
                  />
                </ToastProvider>
              </LocaleProvider>
            ),
          },
        ])}
      />,
    );
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Orthographies' }));
    await screen.findByRole('heading', { name: 'Revised spelling' });
    await click('Remove');
    await click('Remove orthography');
    await waitFor(() => expect(list(sessionId)).toHaveLength(0));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'New orthography' })).toBeEnabled(),
    );
    cleanup();
    resetDesktopSessions();
    expect(list(openDesktopSession(f.folder, [f.folder]).sessionId)).toEqual([]);
  }));

it('shows one action bar for the active draft and restores the project draft after cancelling language edits', () =>
  withDirectory(async (f) => {
    const title = await screen.findByDisplayValue('Original');
    const bar = () => document.querySelector('.form-action-bar');
    expect(bar()).toBeNull();
    fireEvent.change(title, { target: { value: 'New title' } });
    expect(bar()).toHaveTextContent('Save changes');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    const name = await screen.findByRole('textbox', { name: 'Name' });
    expect(bar()).toHaveTextContent('Save changes');
    fireEvent.change(name, { target: { value: 'Draft' } });
    expect(bar()).toHaveTextContent('Save language');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(bar()).toHaveTextContent('Save changes');
    fireEvent.click(screen.getAllByRole('tab')[0]!);
    fireEvent.change(title, { target: { value: 'Original' } });
    expect(bar()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(f.close).toHaveBeenCalledOnce();
    expect(f.read().revision).toBe(0);
  }));

it('groups same-named local varieties by saved dialect, moves roles to the most specific node and reopens the atomic edit', () =>
  withDirectory(async (f) => {
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    const button = (name: string) => screen.getByRole('button', { name });
    const click = (name: string) => fireEvent.click(button(name));
    const expand = async () => {
      await screen.findByText('Dialects and local varieties', { selector: 'summary span' });
    };
    await expand();
    for (const [i, name] of ['South', 'West'].entries()) {
      click('Add dialect');
      fireEvent.change(screen.getByRole('textbox', { name: 'Dialects, entry ' + (i + 1) }), {
        target: { value: name },
      });
    }
    click('Save language');
    await screen.findByRole('button', { name: 'South' });
    await expand();
    const root = { languageId: 'language' };
    const named = (name: string) =>
      f.read().objectLanguages.find(
        (row) =>
          (
            callDesktopSession(f.sessionId, 'catalog.getLanguage', {
              id: row.languageId,
            }) as { name: { und: string } }
          ).name.und === name,
      );
    const south = named('South');
    const west = named('West');
    expect(f.read().objectLanguages).toHaveLength(2);
    for (const name of ['South', 'West']) {
      click('Add local variety to ' + name);
      const input = screen.getByRole('textbox', { name: 'Local varieties, entry 1' });
      fireEvent.change(input, { target: { value: 'River' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(input).not.toBeInTheDocument();
      expect(button('Add local variety to ' + name)).toHaveFocus();
    }
    expect(button('Delete South')).toHaveAttribute('aria-disabled', 'true');
    click('Save language');
    await waitFor(() => expect(f.read().revision).toBe(2));
    await expand();
    const saved = f.read();
    expect(saved.workingLanguages.map((row) => row.languageId)).toEqual(['language']);
    expect(saved.objectLanguages).toHaveLength(2);
    expect(saved.objectLanguages.some((n) => n.languageId === root!.languageId)).toBe(false);
    expect(saved.objectLanguages.some((n) => n.languageId === south!.languageId)).toBe(false);
    const rows = screen
      .getAllByRole('listitem')
      .filter((li) => li.matches('.variety-tree > li > ul > li'));
    expect(rows).toHaveLength(2);
    for (const row of rows)
      expect(
        within(row).getByRole('button', { name: /^Karang › (South|West) › River$/ }),
      ).toBeVisible();
    const southRow = within(button('South').closest('li')!);
    fireEvent.click(southRow.getByRole('button', { name: 'Delete Karang › South › River' }));
    expect(screen.getByText(/South › River/, { selector: 'p' })).toBeVisible();
    await waitFor(() => expect(button('Add local variety to South')).toBeEnabled());
    click('Add local variety to South');
    const duplicate = screen.getByRole('textbox', { name: 'Local varieties, entry 1' });
    fireEvent.change(duplicate, { target: { value: 'River' } });
    expect(duplicate).toBeValid();
    fireEvent.click(southRow.getByRole('button', { name: /Use .*South › River/ }));
    expect(duplicate).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save language' })).toBeNull();
    cleanup();
    const state = (scopeId: string) =>
      callDesktopSession(f.sessionId, 'history.state', { scopeId }) as ReturnType<
        typeof import('../db/desktop/sessionHistory').historyState
      >;
    for (const direction of ['undo', 'redo'] as const) {
      const scopeId = 'project/project';
      const frame = state(scopeId)[direction].at(-1)!;
      await callDesktopSession(f.sessionId, 'history.' + direction, {
        scopeId,
        operationId: direction + '-variety',
        frameId: frame.frameId,
        revisions: Object.fromEntries(frame.scopeIds.map((id) => [id, state(id).revision])),
      });
      expect(f.read().objectLanguages).toHaveLength(2);
      expect(
        f
          .read()
          .objectLanguages.every((row) =>
            direction === 'undo'
              ? row.languageId === south!.languageId || row.languageId === west!.languageId
              : saved.objectLanguages.some((savedRow) => savedRow.languageId === row.languageId),
          ),
      ).toBe(true);
    }
    resetDesktopSessions();
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    for (const parent of [south, west]) {
      const river = saved.objectLanguages.find(
        (row) =>
          (
            callDesktopSession(sessionId, 'catalog.getLanguage', { id: row.languageId }) as {
              parentId: string;
            }
          ).parentId === parent!.languageId,
      );
      expect(
        await callDesktopSession(sessionId, 'catalog.getLanguage', { id: river!.languageId }),
      ).toMatchObject({
        parentId: parent!.languageId,
        varietyKind: 'vernacular',
        name: { und: 'River' },
      });
    }
  }));

function workspaceFixture(unknown = false, custom = true, schemes = false) {
  Object.assign(featureFlags, { desktopProjectInfoLayoutEnabled: true });
  return fixture(unknown, custom, false, undefined, (session) => {
    if (schemes)
      for (const name of ['Latin A', 'Latin B'])
        createOrthography(requireDesktopSession(session).db, {
          languageId: 'language',
          name: { und: name },
          sourceType: 'user-custom',
          scriptTag: 'Latn',
        });
    callDesktopSession(session, 'speakers.create', { name: 'Nima', operationId: 'nima' });
  });
}
it('keeps project edits scoped to the detail, guards tab navigation and reopens committed data', async () => {
  const context = workspaceFixture();
  const name = await screen.findByDisplayValue('Original');
  expect(screen.getAllByRole('tab')).toHaveLength(7);
  const edit = (value: string) => fireEvent.change(name, { target: { value } });
  edit('Draft');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(name).toHaveValue('Original');
  edit('Revised');
  fireEvent.click(screen.getByRole('tab', { name: 'Participants' }));
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(name).toHaveValue('Revised');
  const summary = within(document.querySelector<HTMLElement>('.info-module-list')!)
    .getByText('Participants')
    .closest('summary')!;
  fireEvent.click(summary);
  expect(summary.parentElement).toHaveAttribute('open');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(name).toHaveValue('Revised');
  fireEvent.click(summary);
  expect(summary.parentElement).not.toHaveAttribute('open');
  fireEvent.click(screen.getByRole('tab', { name: 'Participants' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
  expect(await screen.findByRole('searchbox')).toBeVisible();
  expect(await screen.findByRole('heading', { name: 'Nima' })).toBeVisible();
  expect(context.close).not.toHaveBeenCalled();
  expect(context.read().title.und).toBe('Revised');
  fireEvent.click(screen.getByRole('tab', { name: 'Basic information' }));
  expect(await screen.findByDisplayValue('Revised')).toBeVisible();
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
it('hides undefined custom fields and keeps language directories free of search', async () => {
  workspaceFixture(false, false);
  await screen.findByDisplayValue('Original');
  expect(screen.getAllByRole('tab')).toHaveLength(6);
  for (const id of ['languages', 'orthographies', 'distribution', 'usage']) {
    fireEvent.click(document.getElementById('project-info-' + id + '-tab')!);
    await waitFor(() => expect(document.querySelector('.directory-choice')).toBeEnabled());
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(document.querySelector('.directory-choice')).toHaveTextContent('Karang');
  }
});

it('keeps the target after an uncertain project save and checks the receipt before navigating', async () => {
  const context = workspaceFixture(true);
  const name = await screen.findByDisplayValue('Original');
  const revision = context.read().revision;
  fireEvent.change(name, { target: { value: 'Once' } });
  fireEvent.click(screen.getByRole('tab', { name: 'Participants' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(name).toBeDisabled();
  expect(screen.getByRole('tab', { name: 'Participants' })).toBeDisabled();
  context.allow();
  fireEvent.click(check);
  await screen.findByRole('searchbox');
  expect(context.read().revision).toBe(revision + 1);
  expect(context.close).not.toHaveBeenCalled();
});
it('discards or commits the active language before changing modules without closing the workspace', async () => {
  const context = workspaceFixture();
  await screen.findByDisplayValue('Original');
  const tab = (id: string) =>
    fireEvent.click(document.getElementById('project-info-' + id + '-tab')!);
  tab('languages');
  const edit = async (value: string) => {
    const field = await screen.findByDisplayValue('Karang');
    fireEvent.change(field, { target: { value } });
    tab('people');
    await screen.findByRole('dialog', { name: 'Save your changes?' });
  };
  await edit('Discard me');
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  await screen.findByRole('searchbox');
  tab('languages');
  await edit('Revised language');
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
  await screen.findByRole('searchbox');
  expect(context.close).not.toHaveBeenCalled();
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(context.folder, [context.folder]);
  expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: 'language' })).toMatchObject({
    name: { und: 'Revised language' },
  });
});

it('clears an invalid navigation intent when the user restores the project name', async () => {
  const context = workspaceFixture();
  const field = await screen.findByDisplayValue('Original');
  fireEvent.change(field, { target: { value: '' } });
  fireEvent.click(screen.getByRole('tab', { name: 'Participants' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
  expect(field).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(field, { target: { value: 'Original' } });
  fireEvent.change(field, { target: { value: 'Second edit' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(context.read().title.und).toBe('Second edit'));
  await waitFor(() => expect(field).toBeEnabled());
  expect(screen.getByRole('tab', { name: 'Basic information' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});
it('inspects the original language receipt before resuming a pending tab change', async () => {
  const context = workspaceFixture(true);
  await screen.findByDisplayValue('Original');
  const calls = vi.spyOn(context.host, 'desktopCall');
  fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
  fireEvent.change(await screen.findByDisplayValue('Karang'), { target: { value: 'Saved once' } });
  fireEvent.click(screen.getByRole('tab', { name: 'Participants' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
  const retry = await screen.findByRole('button', { name: 'Retry' });
  context.allow();
  calls.mockClear();
  fireEvent.click(retry);
  await screen.findByRole('searchbox');
  expect(calls.mock.calls[0]?.[1]).toBe('units.inspectEdit');
  expect(calls.mock.calls.map((call) => call[1])).not.toContain('project.metadata.update');
});
it('reloads the catalog after a conflict and preserves working language order on recheck', async () => {
  const context = workspaceFixture();
  const field = await screen.findByDisplayValue('Original');
  const extra = addWorkingLanguage(context);
  fireEvent.change(field, { target: { value: 'Stale' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByRole('button', { name: 'Load latest content' });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await screen.findByRole('checkbox', { name: 'Chinese' });
  const first = screen.getByRole('checkbox', { name: 'Karang' });
  fireEvent.click(first);
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  fireEvent.click(first);
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  fireEvent.change(field, { target: { value: 'Latest' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(context.read().title.und).toBe('Latest'));
  resetDesktopSessions();
  const reopened = openDesktopSession(context.folder, [context.folder]);
  const saved = callDesktopSession(reopened.sessionId, 'project.metadata.get', {
    id: 'project',
  }) as MetadataSnapshot;
  expect(saved.workingLanguages.map((row) => row.languageId)).toEqual(['language', extra]);
});

function addWorkingLanguage(
  context: Pick<ReturnType<typeof workspaceFixture>, 'sessionId' | 'read'>,
) {
  const extra = (
    callDesktopSession(context.sessionId, 'catalog.ensureProjectDefinition', {
      iso6393: 'zho',
      name: { und: 'Chinese' },
      sourceType: 'user-custom',
    }) as { id: string }
  ).id;
  const before = context.read();
  callDesktopSession(context.sessionId, 'project.metadata.update', {
    id: 'project',
    expectedRevision: before.revision,
    operationId: 'external-lang',
    patch: {
      objectLanguages: before.objectLanguages,
      workingLanguages: [...before.workingLanguages, { languageId: extra, orthographyId: null }],
      newLanguages: [],
    },
  });
  return extra;
}
it('refreshes the whole catalog after another edit intervenes before receipt inspection', async () => {
  const context = workspaceFixture(true);
  const field = await screen.findByDisplayValue('Original');
  fireEvent.change(field, { target: { value: 'Once' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  addWorkingLanguage(context);
  context.allow();
  fireEvent.click(check);
  expect(await screen.findByRole('checkbox', { name: 'Chinese' })).toBeChecked();
  expect(field).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Check save result' })).toBeNull();
  expect(context.read().revision).toBe(2);
});

async function displayFixture(enabled: boolean) {
  Object.assign(featureFlags, {
    desktopProjectInfoLayoutEnabled: true,
    desktopLanguageDisplayEnabled: enabled,
  });
  const f = fixture(false, false, false, undefined, (session) => {
    const project = m1Call<MetadataSnapshot>(session, 'project.metadata.get', { id: 'project' });
    m1Call(session, 'project.metadata.update', {
      id: 'project',
      expectedRevision: project.revision,
      operationId: 'seed-display',
      patch: {
        objectLanguages: [{ languageId: 'south' }],
        workingLanguages: project.workingLanguages,
        newLanguages: [
          {
            draftId: 'south',
            parentId: 'language',
            varietyKind: 'dialect',
            definition: { name: { und: 'South' }, sourceType: 'user-custom' },
          },
        ],
        languageDisplays: [
          { languageId: 'language', mode: 'custom', customValue: 'Village' },
          { languageId: 'south', mode: 'path', customValue: null },
        ],
      },
    });
  });
  await screen.findByDisplayValue('Original');
  fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
  await screen.findByDisplayValue('South');
  return f;
}

it('validates, cancels and saves a display name on switch without changing registration', async () => {
  const f = await displayFixture(true);
  const display = () => screen.getByRole('textbox', { name: 'Display name' });
  const change = (value: string) => fireEvent.change(display(), { target: { value } });
  expect(display()).toHaveValue('Karang › South');
  expect(screen.getByRole('heading', { name: 'Karang › South' })).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Registered name' })).toHaveValue('South');
  await screen.findByText('Dialects and local varieties', { selector: 'summary span' });
  expect(document.querySelector('.variety-tree strong')).toHaveTextContent('Karang › South');
  change('  ');
  fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
  expect(await screen.findByText('Enter a display name')).toBeVisible();
  expect(display()).toHaveFocus();
  change('Discard me');
  fireEvent.click(document.querySelector('[data-form-command=cancel]')!);
  expect(display()).toHaveValue('Karang › South');
  change(' Village ');
  fireEvent.click(screen.getByText('Karang', { selector: '.directory-node' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Save and continue' }));
  await screen.findByDisplayValue('Karang');
  expect(screen.getByRole('heading', { name: 'Village' })).toBeVisible();
  expect(screen.getByText('Karang', { selector: '.directory-node' })).toBeVisible();
  cleanup();
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  expect(m1Language(sessionId, 'south')).toMatchObject({ name: { und: 'South' } });
  expect(
    m1Call<MetadataSnapshot>(sessionId, 'project.metadata.get', { id: 'project' }).languageDisplays,
  ).toEqual([
    { languageId: 'language', mode: 'custom', customValue: 'Village' },
    { languageId: 'south', mode: 'custom', customValue: 'Village' },
  ]);
});

it.each([false, true])(
  'keeps saved path and custom names on unrelated edits (editor %s)',
  async (enabled) => {
    const f = await displayFixture(enabled);
    const saved = f.read();
    if (!enabled) expect(screen.queryByRole('textbox', { name: 'Display name' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Karang › South' })).toBeVisible();
    fireEvent.change(screen.getByDisplayValue('South'), { target: { value: 'South II' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await screen.findByText('Karang › South II', { selector: '.directory-node' });
    expect(f.read().languageDisplays).toEqual(saved.languageDisplays);
    if (!enabled) return;
    fireEvent.change(await screen.findByDisplayValue('Karang › South II'), {
      target: { value: 'South II' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await waitFor(() =>
      expect(f.read().languageDisplays).toContainEqual({
        languageId: 'south',
        mode: 'root',
        customValue: null,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save language' })).toBeNull());
    fireEvent.change(screen.getByRole('textbox', { name: 'Display name' }), {
      target: { value: 'Karang › South II' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await waitFor(() =>
      expect(f.read().languageDisplays).toContainEqual({
        languageId: 'south',
        mode: 'path',
        customValue: null,
      }),
    );
  },
);

it('previews a dialect and its local variety before a single save, undo, redo and reopen', async () => {
  const f = workspaceFixture();
  await screen.findByDisplayValue('Original');
  fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
  const add = async (action: string, label: string, value: string) => {
    fireEvent.click(await screen.findByRole('button', { name: action }));
    const input = screen.getByRole('textbox', { name: label });
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });
  };
  const tree = () => within(document.querySelector('aside[data-tab=languages]') as HTMLElement);
  const pair = async () => {
    await add('Add dialect', 'Dialects, entry 1', 'South');
    expect(tree().getByText('Karang › South')).toBeVisible();
    await add('Add local variety to South', 'Local varieties, entry 1', 'River');
    expect(tree().getByText('Karang › South › River')).toBeVisible();
    expect(f.read().objectLanguages).toHaveLength(1);
  };
  await pair();
  fireEvent.click(document.querySelector('[data-form-command=cancel]')!);
  expect(tree().queryByText(/South/)).toBeNull();
  expect(tree().queryByText(/River/)).toBeNull();
  await pair();
  fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
  await waitFor(() => expect(f.read().objectLanguages).toHaveLength(1));
  await waitFor(() =>
    expect(tree().getByText('Karang › South › River').closest('button')).toBeEnabled(),
  );
  const saved = f.read();
  expect(saved.workingLanguages.map((row) => row.languageId)).toEqual(['language']);
  const [local] = saved.objectLanguages;
  const dialect = {
    languageId: (
      callDesktopSession(f.sessionId, 'catalog.getLanguage', { id: local!.languageId }) as {
        parentId: string;
      }
    ).parentId,
  };
  cleanup();
  const state = (scopeId: string) =>
    callDesktopSession(f.sessionId, 'history.state', { scopeId }) as ReturnType<
      typeof import('../db/desktop/sessionHistory').historyState
    >;
  for (const direction of ['undo', 'redo'] as const) {
    const scopeId = 'project/project';
    const frame = state(scopeId)[direction].at(-1)!;
    await callDesktopSession(f.sessionId, 'history.' + direction, {
      scopeId,
      operationId: direction + '-pair',
      frameId: frame.frameId,
      revisions: Object.fromEntries(frame.scopeIds.map((id) => [id, state(id).revision])),
    });
    expect(f.read().objectLanguages).toHaveLength(1);
    expect(f.read().objectLanguages[0]!.languageId).toBe(
      direction === 'undo' ? 'language' : local!.languageId,
    );
  }
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(sessionId, 'catalog.getLanguage', { id: dialect!.languageId }),
  ).toMatchObject({ parentId: 'language', varietyKind: 'dialect' });
  expect(
    callDesktopSession(sessionId, 'catalog.getLanguage', { id: local!.languageId }),
  ).toMatchObject({ parentId: dialect!.languageId, varietyKind: 'vernacular' });
});

it('adds a sibling local variety from a variety page and hands the role back on delete', async () => {
  const f = workspaceFixture();
  await screen.findByDisplayValue('Original');
  fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
  const add = async (action: string, label: string, value: string) => {
    fireEvent.click(await screen.findByRole('button', { name: action }));
    const input = screen.getByRole('textbox', { name: label });
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });
  };
  const tree = () => within(document.querySelector('aside[data-tab=languages]') as HTMLElement);
  const row = (path: string) => tree().getByText(path, { selector: '.directory-node' });
  await add('Add dialect', 'Dialects, entry 1', 'South');
  await add('Add local variety to South', 'Local varieties, entry 1', 'River');
  fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
  await waitFor(() => expect(row('Karang › South › River').closest('button')).toBeEnabled());
  fireEvent.click(row('Karang › South › River'));
  await screen.findByRole('heading', { name: 'River' });

  fireEvent.click(screen.getByRole('button', { name: 'New language' }));
  expect(screen.getByRole('combobox', { name: 'Level' })).toHaveValue('vernacular');
  const parent = screen.getByRole('combobox', { name: 'Parent dialect' });
  expect(parent).toHaveDisplayValue('Karang › South');
  const name = screen.getByRole('textbox', { name: 'Name' });
  fireEvent.change(name, { target: { value: 'River' } });
  expect(screen.getByRole('button', { name: 'Save language' })).toBeDisabled();
  fireEvent.change(name, { target: { value: 'Creek' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
  await waitFor(() => expect(f.read().objectLanguages).toHaveLength(2));
  await screen.findByRole('heading', { name: 'Creek' });

  for (const variety of ['Creek', 'River']) {
    await waitFor(() => expect(row('Karang › South › ' + variety).closest('button')).toBeEnabled());
    fireEvent.click(row('Karang › South › ' + variety));
    await screen.findByRole('heading', { name: variety });
    fireEvent.click(document.querySelector('[data-delete-language]')!);
    const confirm = await screen.findByRole('button', { name: 'Delete language' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() => expect(tree().queryByText('Karang › South › ' + variety)).toBeNull());
  }
  cleanup();
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  const saved = m1Call<MetadataSnapshot>(sessionId, 'project.metadata.get', { id: 'project' });
  expect(saved.objectLanguages).toHaveLength(1);
  expect(m1Language(sessionId, saved.objectLanguages[0]!.languageId)).toMatchObject({
    name: { und: 'South' },
    parentId: 'language',
  });
});

it('adds population from the section, cancels a draft, then persists zero after reopening', async () => {
  const f = workspaceFixture();
  await screen.findByDisplayValue('Original');
  fireEvent.click(document.querySelector('#project-info-usage-tab')!);
  const count = () => document.querySelector<HTMLInputElement>('[name=speaker_count_l1]')!;
  const addRecord = (await screen.findAllByRole('button', { name: 'Add record' }))[0]!;
  const pane = addRecord.closest<HTMLElement>('.directory-content')!;
  Object.defineProperties(pane, {
    scrollHeight: { configurable: true, value: 900 },
    clientHeight: { configurable: true, value: 530 },
  });
  pane.scrollTop = 83;
  const reveal = vi.fn(() => pane.dataset.scrolled);
  addRecord.scrollIntoView = reveal;
  fireEvent.click(addRecord);
  await waitFor(() => expect(count()).toBeVisible());
  expect(addRecord).toBeDisabled();
  fireEvent.change(count(), { target: { value: '22' } });
  pane.scrollTop = 0;
  pane.dataset.scrolled = 'false';
  fireEvent.click(document.querySelector('[data-form-command=cancel]')!);
  await waitFor(() => expect(addRecord).toHaveFocus());
  expect(pane.scrollTop).toBe(83);
  expect(reveal).toHaveLastReturnedWith('true');
  fireEvent.click(addRecord);
  await waitFor(() => expect(count()).toHaveValue(null));
  fireEvent.change(count(), { target: { value: '0' } });
  fireEvent.click(document.querySelector('[data-form-command=submit]')!);
  await waitFor(() => expect(document.querySelector('.observation-table')).toBeVisible());
  expect(count()).toBeNull();
  fireEvent.click(addRecord);
  expect(count()).toHaveValue(null);
  expect(document.querySelector('.observation-table')).toBeNull();
  fireEvent.click(document.querySelector('[data-form-command=cancel]')!);
  expect(count()).toBeNull();
  expect(document.querySelector('.observation-table')).toBeVisible();
  cleanup();
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: 'language' })).toMatchObject({
    profile: { observations: [{ kind: 'population', values: { speaker_count_l1: 0 } }] },
  });
});

async function editDefaults() {
  await screen.findByDisplayValue('Original');
  fireEvent.click(document.getElementById('project-info-languages-tab')!);
  const object = (await screen.findByLabelText('Object language')) as HTMLSelectElement;
  const working = screen.getByLabelText('Working language');
  const [, a, b] = Array.from(object.options, (o) => o.value);
  const section = object.closest('details')!;
  if (!section.open) fireEvent.click(section.querySelector('summary')!);
  fireEvent.change(object, { target: { value: b } });
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
  return { a, b, object, working, save };
}
it('discards both role defaults on language cancel without writing to the project', async () => {
  const f = workspaceFixture(false, true, true);
  const initial = f.read();
  const { a, working } = await editDefaults();
  fireEvent.change(working, { target: { value: a } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.getByLabelText('Object language')).toHaveValue(''));
  expect(screen.getByLabelText('Working language')).toHaveValue('');
  expect(f.read()).toEqual(initial);
});
it('sets defaults per role in Project languages only and reopens independent defaults', async () => {
  const f = workspaceFixture(false, true, true);
  const { a, b, working, save } = await editDefaults();
  fireEvent.change(working, { target: { value: a } });
  expect(f.read().objectLanguages[0]?.orthographyId).toBeNull();
  save();
  await waitFor(() => expect(f.read().workingLanguages[0]?.orthographyId).toBe(a));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Save language' })).toBeNull());
  const revision = f.read().revision;
  fireEvent.click(document.getElementById('project-info-orthographies-tab')!);
  const select = await screen.findByRole('combobox', { name: 'Orthographies' });
  expect(screen.getByRole('heading', { name: 'Language directory' })).toBeVisible();
  expect(document.querySelectorAll('.directory-choice[data-node=language]')).toHaveLength(1);
  expect(screen.queryByRole('switch')).toBeNull();
  fireEvent.change(select, { target: { value: b } });
  expect(document.querySelector('.scheme-profile')).toHaveTextContent(
    'Default forObject languages',
  );
  fireEvent.change(select, { target: { value: a } });
  expect(document.querySelector('.scheme-profile')).toHaveTextContent(
    'Default forWorking languages',
  );
  expect(f.read().revision).toBe(revision);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ orthographyId: b }],
    workingLanguages: [{ orthographyId: a }],
  });
});
it.each(['lost response', 'stale readback'])(
  'recovers a default save after %s without writing twice',
  async (failure) => {
    const f = workspaceFixture(false, true, true);
    const { save, b, object } = await editDefaults();
    if (failure === 'lost response') f.loseResponse();
    else f.interruptRefresh();
    save();
    const retry = await screen.findByRole('button', { name: 'Retry' });
    if (object.isConnected) expect(object).toBeDisabled();
    const revision = f.read().revision;
    f.allow();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull());
    await waitFor(() => expect(screen.getByLabelText('Object language')).toHaveValue(b));
    expect(f.read().revision).toBe(revision);
  },
);
it('does not overwrite competing project edits when saving defaults', async () => {
  const f = workspaceFixture(false, true, true);
  const { save } = await editDefaults();
  f.renameExternally();
  save();
  await screen.findAllByText('Could not save. Check the fields and the latest revision.');
  expect(f.read().objectLanguages[0]?.orthographyId).toBeNull();
  expect(f.read().title.und).toBe('External name');
});
it('confirms the intended place, keeps the draft on cancel and reopens only surviving places', async () => {
  const f = workspaceFixture();
  await screen.findByDisplayValue('Original');
  fireEvent.click(screen.getByRole('tab', { name: 'Language distribution' }));
  const button = (name: string | RegExp) => screen.getByRole('button', { name });
  const input = () => screen.getByLabelText('Place name or description');
  const read = (session = f.sessionId) =>
    (
      callDesktopSession(session, 'catalog.getLanguage', { id: 'language' }) as {
        profile: { places: { description: string }[] };
      }
    ).profile.places;
  await screen.findByRole('button', { name: 'Add place' });
  for (const name of ['Valley', 'Harbor']) {
    fireEvent.click(button('Add place'));
    fireEvent.change(input(), { target: { value: name } });
    fireEvent.click(button('Save place'));
    await screen.findByText(name);
  }
  const original = read();
  fireEvent.click(button(/Edit · Valley/));
  fireEvent.change(input(), { target: { value: 'Uncommitted' } });
  fireEvent.click(button('Delete place'));
  expect(button('Cancel')).toHaveFocus();
  expect(screen.getByRole('form')).toHaveTextContent('Valley');
  fireEvent.click(button('Cancel'));
  expect(input()).toHaveValue('Uncommitted');
  expect(button('Delete place')).toHaveFocus();
  fireEvent.click(button('Cancel'));
  const remove = () => button(/Delete place · Valley/);
  fireEvent.click(remove());
  fireEvent.click(button('Cancel'));
  expect(remove()).toHaveFocus();
  expect(read()).toEqual(original);
  fireEvent.click(remove());
  f.rejectRemoval(true);
  fireEvent.click(button('Delete place'));
  await screen.findByText(/Could not save/);
  expect(read()).toEqual(original);
  f.rejectRemoval(false);
  f.loseResponse();
  fireEvent.click(button('Delete place'));
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(button('Delete place')).toBeDisabled();
  expect(read()).toEqual([original[1]]);
  f.allow();
  fireEvent.click(retry);
  await waitFor(() => expect(button(/Edit · Harbor/)).toHaveFocus());
  expect(read()).toEqual([original[1]]);
  cleanup();
  const scopeId = 'project/project';
  const state = (id: string) =>
    callDesktopSession(f.sessionId, 'history.state', { scopeId: id }) as ReturnType<
      typeof import('../db/desktop/sessionHistory').historyState
    >;
  for (const direction of ['undo', 'redo'] as const) {
    const frame = state(scopeId)[direction].at(-1)!;
    await callDesktopSession(f.sessionId, 'history.' + direction, {
      scopeId,
      operationId: direction + '-place',
      frameId: frame.frameId,
      revisions: Object.fromEntries(frame.scopeIds.map((id) => [id, state(id).revision])),
    });
    expect(read()).toEqual(direction === 'undo' ? original : [original[1]]);
  }
  resetDesktopSessions();
  expect(read(openDesktopSession(f.folder, [f.folder]).sessionId)).toEqual([original[1]]);
});

it('edits custom search aliases and language fields without replacing project fields or protected names', async () => {
  Object.assign(featureFlags, { desktopProjectInfoLayoutEnabled: true });
  const f = fixture(false, true, false, undefined, (session) => {
    const { db } = requireDesktopSession(session);
    createDefinition(db, {
      targetType: 'language',
      name: { und: 'Local field' },
      fieldType: 'text',
      required: true,
    });
    db.prepare(
      `INSERT INTO language_aliases(id,language_id,alias,normalized_alias,alias_type,source_type,created_at,updated_at)
      VALUES('reference-name','language','Shared','shared','search','built-in-reviewed','2026','2026')`,
    ).run();
  });
  await screen.findByDisplayValue('Original');
  fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
  const input = () => screen.getByRole('textbox', { name: 'Search aliases' });
  const read = () =>
    callDesktopSession(f.sessionId, 'catalog.getLanguage', {
      id: 'language',
    }) as import('../app/desktopProjectReadPageAccess').ProjectLanguage;
  await screen.findByRole('textbox', { name: 'Search aliases' });
  expect(input().closest('details')!.querySelector('summary')).toHaveTextContent(
    'Basic information',
  );
  expect(input()).toHaveValue('');
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
  fireEvent.change(input(), {
    target: { value: 'Shared' },
  });
  save();
  expect(screen.getByLabelText(/Local field/)).toHaveAttribute('aria-invalid', 'true');
  expect(read().aliases).toHaveLength(1);
  fireEvent.change(screen.getByLabelText(/Local field/), { target: { value: 'Local value' } });
  save();
  await waitFor(() => expect(read().aliases).toHaveLength(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Save language' })).toBeNull());
  const id = read().aliases.find(
    (row) => row.aliasType === 'search' && row.sourceType === 'user-custom',
  )!.id;
  const editAlias = async (text: string) =>
    fireEvent.click(await screen.findByRole('button', { name: 'Edit ' + text }));
  await editAlias('Shared');
  expect(input()).toHaveValue('Shared');
  expect(screen.getByLabelText(/Local field/)).toHaveValue('Local value');
  fireEvent.change(input(), { target: { value: 'Discard' } });
  fireEvent.click(document.querySelector('[data-form-command=cancel]')!);
  await editAlias('Shared');
  expect(input()).toHaveValue('Shared');
  fireEvent.change(input(), { target: { value: 'East' } });
  save();
  await waitFor(() =>
    expect(read().aliases).toContainEqual(
      expect.objectContaining({ id, alias: 'East', sourceType: 'user-custom' }),
    ),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Remove East' }));
  save();
  await waitFor(() =>
    expect(read().aliases).toMatchObject([{ id: 'reference-name', alias: 'Shared' }]),
  );
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Save language' })).toBeNull());
  cleanup();
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  const saved = callDesktopSession(reopened.sessionId, 'catalog.getLanguage', {
    id: 'language',
  }) as import('../app/desktopProjectReadPageAccess').ProjectLanguage;
  expect(saved.aliases).toMatchObject([{ id: 'reference-name', alias: 'Shared' }]);
  expect(Object.values(saved.profile!.fieldValues)).toEqual(['Local value']);
  const project = callDesktopSession(reopened.sessionId, 'project.metadata.get', {
    id: 'project',
  }) as MetadataSnapshot;
  expect(Object.values(project.fieldValues)).toEqual(['Remove this note']);
  expect(project.objectLanguages[0]!.languageId).toBe('language');
});

it('refreshes a late Glottocode conflict, keeps the draft and allows removing only the new code', () =>
  withDirectory(async (f) => {
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    fireEvent.click(await screen.findByRole('button', { name: 'New language' }));
    const name = screen.getByLabelText('Name');
    const iso = screen.getByLabelText('ISO 639-3');
    const code = screen.getByLabelText('Glottocode');
    fireEvent.change(name, { target: { value: 'River' } });
    fireEvent.change(iso, { target: { value: 'QAA' } });
    fireEvent.change(code, { target: { value: 'rive1234' } });
    const other = callDesktopSession(f.sessionId, 'catalog.ensureProjectDefinition', {
      name: { und: 'Other' },
      sourceType: 'user-custom',
      glottocode: 'rive1234',
      iso6393: 'qaa',
    }) as { id: string };
    const save = screen.getByRole('button', { name: 'Save language' });
    fireEvent.click(save);
    expect(await screen.findByText(/Glottocode belongs to .*Other/)).toBeVisible();
    expect(code).toHaveFocus();
    expect(name).toHaveValue('River');
    expect(iso).toHaveValue('qaa');
    expect(save).toBeDisabled();
    expect(f.read().revision).toBe(0);
    fireEvent.change(code, { target: { value: '' } });
    fireEvent.click(save);
    await screen.findByRole('heading', { name: 'River' });
    const added = f.read().objectLanguages.at(-1)!;
    expect(added.languageId).not.toEqual(other.id);
    cleanup();
    resetDesktopSessions();
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    const read = (id: string) => callDesktopSession(sessionId, 'catalog.getLanguage', { id });
    expect(read(other.id)).toMatchObject({ glottocode: 'rive1234', name: { und: 'Other' } });
    expect(read(added.languageId)).toMatchObject({
      glottocode: null,
      iso6393: 'qaa',
      name: { und: 'River' },
    });
  }));

it('chooses the second same-ISO candidate by ID and explicitly creates a third', () =>
  withDirectory(
    async (f) => {
      await screen.findByDisplayValue('Original');
      fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
      const open = async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'New language' }));
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'River' } });
        fireEvent.change(screen.getByLabelText('ISO 639-3'), { target: { value: 'qaa' } });
      };
      await open();
      const choices = screen.getByRole('combobox', { name: 'Select language' });
      const options = within(choices).getAllByRole('option') as HTMLOptionElement[];
      expect(options).toHaveLength(3);
      expect(options[1]!.textContent).not.toEqual(options[2]!.textContent);
      const id = options[2]!.value;
      fireEvent.change(choices, { target: { value: id } });
      fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
      await waitFor(() => expect(f.read().objectLanguages.at(-1)?.languageId).toBe(id));
      await open();
      fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
      await waitFor(() => expect(f.read().objectLanguages).toHaveLength(3));
      expect(options.map((o) => o.value)).not.toContain(
        f.read().objectLanguages.at(-1)!.languageId,
      );
      cleanup();
      resetDesktopSessions();
      const { sessionId } = openDesktopSession(f.folder, [f.folder]);
      const rows = callDesktopSession(sessionId, 'catalog.listLanguages', {}) as {
        iso6393: string;
      }[];
      expect(rows.filter((row) => row.iso6393 === 'qaa')).toHaveLength(3);
    },
    (sessionId) => {
      for (const glottocode of ['rive1234', 'rive1235']) {
        callDesktopSession(sessionId, 'catalog.ensureProjectDefinition', {
          name: { und: 'River' },
          sourceType: 'user-custom',
          glottocode,
          iso6393: 'qaa',
        });
      }
    },
  ));

it('keeps the edited language when a Glottocode is taken after opening the detail', () =>
  withDirectory(async (f) => {
    await screen.findByDisplayValue('Original');
    fireEvent.click(screen.getByRole('tab', { name: 'Project languages' }));
    const name = await screen.findByDisplayValue('Karang');
    const code = screen.getByLabelText('Glottocode');
    fireEvent.change(name, { target: { value: 'Edited name' } });
    fireEvent.change(code, { target: { value: 'late1234' } });
    const late = callDesktopSession(f.sessionId, 'catalog.ensureProjectDefinition', {
      name: { und: 'Late owner' },
      sourceType: 'user-custom',
      glottocode: 'late1234',
    }) as { id: string };
    const before = f.read();
    const working = [...before.workingLanguages, { languageId: late.id, orthographyId: null }];
    callDesktopSession(f.sessionId, 'project.metadata.update', {
      id: before.id,
      expectedRevision: before.revision,
      operationId: 'concurrent-registration',
      patch: {
        newLanguages: [],
        objectLanguages: before.objectLanguages,
        workingLanguages: working,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await waitFor(() => expect(code).toHaveAccessibleDescription(/Late owner/));
    await waitFor(() => expect(code).toHaveFocus());
    expect(f.read().revision).toBe(1);
    expect(name).toHaveValue('Edited name');
    fireEvent.change(code, { target: { value: 'late1235' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save language' }));
    await waitFor(() => expect(f.read().revision).toBe(2));
    expect(f.read().workingLanguages).toEqual(working);
    expect(
      callDesktopSession(f.sessionId, 'catalog.getLanguage', { id: 'language' }),
    ).toMatchObject({ name: { und: 'Edited name' }, glottocode: 'late1235' });
  }));

it('corrects a stale inline registration while keeping its parent project draft', async () => {
  useLegacyMetadataDialog();
  const f = fixture(false, false, true);
  fireEvent.change(await screen.findByDisplayValue('Original'), {
    target: { value: 'Pending title' },
  });
  const object = screen.getByRole('combobox', { name: 'Object languages (at least one)' });
  fireEvent.click(
    within(object.closest('section')!).getByRole('button', { name: 'Language list' }),
  );
  const register = await screen.findByRole('button', { name: 'Register a language…' });
  await waitFor(() => expect(register).toBeEnabled());
  fireEvent.click(register);
  const form = within(screen.getByRole('dialog', { name: 'Register language' }));
  fireEvent.change(form.getByLabelText('Language name (required)'), { target: { value: 'River' } });
  fireEvent.change(form.getByLabelText('Glottocode'), { target: { value: 'rive1234' } });
  fireEvent.click(form.getByRole('button', { name: 'Register language' }));
  callDesktopSession(f.sessionId, 'catalog.ensureProjectDefinition', {
    name: { und: 'Other' },
    sourceType: 'user-custom',
    glottocode: 'rive1234',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const edit = await screen.findByRole('button', { name: 'Edit River' });
  expect(f.read().title.und).toBe('Original');
  fireEvent.click(edit);
  const correction = within(screen.getByRole('dialog', { name: 'Register language' }));
  fireEvent.change(correction.getByLabelText('Glottocode'), { target: { value: 'rive1235' } });
  fireEvent.click(correction.getByRole('button', { name: 'Register language' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(f.close).toHaveBeenCalledOnce());
  expect(f.read().title.und).toBe('Pending title');
  expect(
    callDesktopSession(f.sessionId, 'catalog.getLanguage', {
      id: f.read().objectLanguages.at(-1)!.languageId,
    }),
  ).toMatchObject({ name: { und: 'River' }, glottocode: 'rive1235' });
});

function m1Call<T>(session: string, method: string, args: unknown) {
  return callDesktopSession(session, method, args) as T;
}
function m1Language(session: string, id = 'language') {
  return m1Call<import('../db/desktop/catalog').ProjectLanguage>(session, 'catalog.getLanguage', {
    id,
  });
}
function m1Write(session: string, change: import('../db/desktop/languageProfile').ProfileChange) {
  m1Call(session, 'catalog.updateLanguage', {
    id: 'language',
    expectedRevision: m1Language(session).revision,
    operationId: crypto.randomUUID(),
    change,
  });
}
function m1Replay(session: string, direction: 'undo' | 'redo') {
  const scopeId = 'project/project';
  const state = (scopeId: string) =>
    m1Call<ReturnType<typeof import('../db/desktop/sessionHistory').historyState>>(
      session,
      'history.state',
      { scopeId },
    );
  const frame = state(scopeId)[direction].at(-1)!;
  m1Call(session, 'history.' + direction, {
    scopeId,
    operationId: crypto.randomUUID(),
    frameId: frame.frameId,
    revisions: Object.fromEntries(frame.scopeIds.map((s) => [s, state(s).revision])),
  });
}
it('M1 isolates a pending project title while switching preferred population, editing domains and navigating both languages', () =>
  withDirectory(
    async (f) => {
      const read = () => m1Language(f.sessionId).profile!;
      const initial = read();
      const project = f.read();
      const island = project.workingLanguages[1]!.languageId;
      const islandBefore = m1Language(f.sessionId, island);
      const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
      const button = async (name: string | RegExp) =>
        fireEvent.click(await screen.findByRole('button', { name }));
      fireEvent.change(await screen.findByDisplayValue('Original'), {
        target: { value: 'Parent draft' },
      });
      tab('Population and use');
      const edit = () => button(/Edit · 2025 · Alt population/);
      await edit();
      fireEvent.change(screen.getByLabelText('Year (optional)'), { target: { value: '2022' } });
      await button('Cancel');
      expect(read()).toEqual(initial);
      const alt = initial.observations.find((r) => r.source === 'Alt population')!;
      await edit();
      fireEvent.change(screen.getByLabelText('Year (optional)'), { target: { value: '2022' } });
      await button('Save record');
      await button(/Edit · 2022 · Alt population/);
      expect(read().observations.find((r) => r.id === alt.id)).toEqual({ ...alt, year: 2022 });
      fireEvent.change(screen.getByLabelText('Year (optional)'), { target: { value: '2025' } });
      await button('Save record');
      await edit();
      expect(read()).toEqual(initial);
      fireEvent.click(screen.getByLabelText('Preferred for this year'));
      await button('Save record');
      await waitFor(() =>
        expect(read().observations.find((r) => r.source === 'Alt population')?.is_preferred).toBe(
          1,
        ),
      );
      const preferred = read();
      expect(preferred.observations).toHaveLength(12);
      for (const r of preferred.observations) {
        const prior = initial.observations.find((o) => o.id === r.id)!;
        expect(r).toEqual({
          ...prior,
          is_preferred:
            r.kind === 'population' && r.year === 2025
              ? Number(r.source === 'Alt population')
              : prior.is_preferred,
        });
      }
      fireEvent.click(screen.getByText('Use and documentation', { selector: 'summary span' }));
      fireEvent.click(document.getElementById('research-edit')!);
      fireEvent.change(screen.getByLabelText('Domains'), { target: { value: 'Home' } });
      await button('Save');
      await waitFor(() =>
        expect(JSON.parse(read().fields.domains_json!)).toEqual(['北岸\n南岸', '学校', 'Home']),
      );
      const saved = read();
      expect(saved.observations).toEqual(preferred.observations);
      await button('Island');
      await screen.findByRole('button', { name: 'Karang' });
      expect(screen.queryByText('Alt population')).toBeNull();
      await button('Karang');
      await screen.findByText('Alt population');
      tab('Basic information');
      expect(await screen.findByDisplayValue('Parent draft')).toBeVisible();
      expect(f.read()).toEqual(project);
      cleanup();
      for (const [direction, data] of [
        ['undo', preferred],
        ['undo', initial],
        ['redo', preferred],
        ['redo', saved],
      ] as const) {
        m1Replay(f.sessionId, direction);
        expect(read()).toEqual(data);
        expect(m1Language(f.sessionId, island)).toEqual(islandBefore);
      }
      resetDesktopSessions();
      const { sessionId } = openDesktopSession(f.folder, [f.folder]);
      expect(m1Language(sessionId).profile).toEqual(saved);
      expect(m1Language(sessionId, island)).toEqual(islandBefore);
      expect(
        callDesktopSession(sessionId, 'project.metadata.get', { id: 'project' }),
      ).toMatchObject({ title: project.title, workingLanguages: project.workingLanguages });
    },
    (session) => {
      const project = m1Call<MetadataSnapshot>(session, 'project.metadata.get', { id: 'project' });
      m1Call(session, 'project.metadata.update', {
        id: 'project',
        expectedRevision: project.revision,
        operationId: 'island',
        patch: {
          objectLanguages: project.objectLanguages,
          workingLanguages: [
            ...project.workingLanguages,
            { languageId: 'island', orthographyId: null },
          ],
          newLanguages: [
            {
              draftId: 'island',
              definition: { name: { und: 'Island' }, sourceType: 'user-custom' },
            },
          ],
        },
      });
      m1Write(session, {
        action: 'profile',
        fields: { domains_json: JSON.stringify(['北岸\n南岸', '学校']) },
      });
      for (const [kind, key, value] of [
        ['population', 'speaker_count_l1', 0],
        ['vitality', 'aes_status', 'shifting'],
        ['transmission', 'intergenerational_transmission', 'all_ages'],
        ['literacy', 'literacy_rate', 100],
      ] as const) {
        for (const [prefix, year, is_preferred] of [
          ['First', 2025, 1],
          ['Alt', 2025, 0],
          ['Unknown', null, 1],
        ] as const) {
          m1Write(session, {
            action: 'observation',
            value: {
              kind,
              id: '',
              year,
              is_preferred,
              source: prefix + ' ' + kind,
              values: { [key]: kind === 'population' && prefix === 'Alt' ? 123 : value },
            },
          });
        }
      }
    },
  ));

it('M1 keeps coincident pins, rows and the editing draft keyed by place ID through replay and reopen', async () => {
  // Substitute only the WebGL renderer. The real map component builds and wires the markers.
  vi.doMock('maplibre-gl', () => ({
    addProtocol: vi.fn(),
    removeProtocol: vi.fn(),
    setWorkerUrl: vi.fn(),
    NavigationControl: class {},
    Map: class {
      container: HTMLElement;
      constructor(opts: { container: HTMLElement }) {
        this.container = opts.container;
      }
      on = vi.fn();
      addControl = vi.fn();
      fitBounds = vi.fn();
      remove = vi.fn();
      once(_event: string, ready: () => void) {
        ready();
      }
    },
    LngLatBounds: class {
      extend = vi.fn();
      isEmpty = () => false;
    },
    Marker: class {
      button: HTMLButtonElement;
      constructor(opts: { element: HTMLButtonElement; draggable: boolean }) {
        this.button = opts.element;
        this.button.dataset.drag = String(opts.draggable);
      }
      setLngLat(coords: number[]) {
        this.button.dataset.coordinates = coords.join(',');
        return this;
      }
      addTo(map: { container: HTMLElement }) {
        map.container.append(this.button);
        return this;
      }
      on = vi.fn();
      remove() {
        this.button.remove();
      }
    },
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      ready: () => void;
      constructor(notify: () => void) {
        this.ready = notify;
      }
      observe(node: HTMLElement) {
        if (node.matches('.distribution-map-panel')) {
          Object.defineProperty(node, 'clientWidth', { value: 640 });
          this.ready();
        }
      }
      disconnect = vi.fn();
    },
  );
  onTestFinished(() => {
    vi.doUnmock('maplibre-gl');
    vi.unstubAllGlobals();
  });
  Object.assign(featureFlags, {
    desktopProjectInfoLayoutEnabled: true,
    desktopDistributionOnlineEnabled: true,
  });
  const f = fixture(false, false, false, undefined, (session) => {
    for (const description of ['North', 'South'])
      m1Write(session, {
        action: 'place',
        value: { id: '', description, country_code: 'CN', latitude: 12, longitude: 123 },
      });
  });
  f.host.mapTile = async () => new ArrayBuffer(0);
  f.host.getBasemap = async () => ({ provider: 'osm', host: 'example.test', key: 'fixture' });
  await screen.findByDisplayValue('Original');
  const before = m1Language(f.sessionId);
  const [north, south] = before.profile!.places;
  const pin = (id: string) => document.getElementById('map-place-' + id)!;
  const row = (id: string) => document.getElementById('place-' + id)!;
  fireEvent.click(screen.getByRole('tab', { name: 'Language distribution' }));
  await waitFor(() => expect(pin(south!.id)).toHaveAttribute('data-coordinates', '123,12'));
  expect(pin(north!.id)).toHaveAttribute('data-coordinates', '123,12');
  fireEvent.click(pin(south!.id));
  expect(row(south!.id)).toHaveFocus();
  expect(row(south!.id)).toHaveAttribute('aria-current', 'true');
  fireEvent.keyDown(row(north!.id), { key: 'Enter' });
  expect(pin(north!.id)).toHaveAttribute('aria-pressed', 'true');
  expect(pin(south!.id)).toHaveAttribute('aria-pressed', 'false');
  expect(m1Language(f.sessionId)).toEqual(before);
  fireEvent.click(within(row(south!.id)).getByRole('button', { name: /Edit/ }));
  expect(pin(south!.id)).toHaveAttribute('data-drag', 'true');
  expect(pin(north!.id)).toHaveAttribute('data-drag', 'false');
  fireEvent.change(screen.getByLabelText('Place name or description'), {
    target: { value: 'South bank' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save place' }));
  await waitFor(() => expect(row(south!.id)).toHaveTextContent('South bank'));
  const saved = m1Language(f.sessionId).profile!;
  expect(saved.places).toEqual([north, { ...south, description: 'South bank' }]);
  cleanup();
  m1Replay(f.sessionId, 'undo');
  expect(m1Language(f.sessionId).profile).toEqual(before.profile);
  m1Replay(f.sessionId, 'redo');
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  expect(m1Language(sessionId).profile).toEqual(saved);
});

it('M1 keeps the selected language and its independent record through a cancelled role change, conflict and undo', async () => {
  Object.assign(featureFlags, { desktopProjectInfoLayoutEnabled: true });
  const f = fixture(false, false, false, undefined, (sessionId) =>
    addWorkingLanguage({
      sessionId,
      read: () => m1Call<MetadataSnapshot>(sessionId, 'project.metadata.get', { id: 'project' }),
    }),
  );
  await screen.findByDisplayValue('Original');
  const id = f.read().workingLanguages[1]!.languageId;
  const before = m1Language(f.sessionId, id);
  const first = m1Language(f.sessionId);
  const role = () => screen.getByRole('checkbox', { name: 'Chinese' });
  const usage = () => fireEvent.click(screen.getByRole('tab', { name: 'Population and use' }));
  fireEvent.click(role());
  usage();
  fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
  expect(role()).not.toBeChecked();
  expect(f.read().workingLanguages[1]!.languageId).toBe(id);
  usage();
  fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
  fireEvent.click(await screen.findByRole('button', { name: /Chinese/ }));
  const count = () => document.querySelector<HTMLInputElement>('[name=speaker_count_l1]')!;
  const addRecord = (await screen.findAllByRole('button', { name: 'Add record' }))[0]!;
  fireEvent.click(addRecord);
  await waitFor(() => expect(count()).toBeVisible());
  fireEvent.change(count(), { target: { value: '120' } });
  fireEvent.click(document.querySelector('[data-form-command=submit]')!);
  await waitFor(() => expect(m1Language(f.sessionId, id).profile!.observations).toHaveLength(1));
  const saved = m1Language(f.sessionId, id);
  expect(saved.profile!.observations[0]!.values.speaker_count_l1).toBe(120);
  expect(m1Language(f.sessionId)).toEqual(first);
  fireEvent.click(screen.getByRole('tab', { name: 'Basic information' }));
  expect(role()).toBeChecked();
  fireEvent.click(role());
  f.renameExternally();
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Load latest content' }));
  await screen.findByDisplayValue('External name');
  expect(role()).toBeChecked();
  usage();
  await waitFor(() =>
    expect(document.querySelector('.observation-table')).toHaveTextContent('120'),
  );
  expect(m1Language(f.sessionId, id)).toEqual(saved);
  cleanup();
  m1Replay(f.sessionId, 'undo');
  expect(f.read().title.und).toBe('Original');
  expect(m1Language(f.sessionId, id).profile).toEqual(saved.profile);
  m1Replay(f.sessionId, 'undo');
  expect(m1Language(f.sessionId, id).profile).toEqual(before.profile);
  m1Replay(f.sessionId, 'redo');
  expect(m1Language(f.sessionId, id).profile).toEqual(saved.profile);
  expect(m1Language(f.sessionId)).toEqual(first);
});

it('explains an in-use direction only on activation and does not issue a write', async () => {
  const f = workspaceFixture(false, true, true);
  const call = f.host.desktopCall;
  const calls = vi
    .spyOn(f.host, 'desktopCall')
    .mockImplementation(async (session, method, args) => {
      const result = await call(session, method, args);
      if (method !== 'bridges.list' || !Array.isArray(result)) return result;
      return result.map((row) => ({ ...row, referenced: true }));
    });
  const click = async (name: string) =>
    fireEvent.click(await screen.findByRole('button', { name }));
  await screen.findByDisplayValue('Original');
  fireEvent.click(document.getElementById('project-info-orthographies-tab')!);
  await screen.findByRole('button', { name: 'New orthography' });
  fireEvent.click(document.querySelector('[data-remove-scheme]')!);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Conversion rules' }));
  const edit = async () => {
    await click('New rule set');
    const fill = (name: string, value: string) =>
      fireEvent.change(screen.getByLabelText(name), { target: { value } });
    fill('Original 1', 'b');
    fill('Replace with 1', 'B');
    await click('Add sample');
    fill('Input 1', 'b');
    fill('Expected result 1', 'B');
  };
  await edit();
  await click('Save and activate');
  await screen.findByText('Active');
  await edit();
  const message =
    'The active rule set for this direction is in use by a layer and cannot be deactivated.';
  expect(screen.queryByText(message)).toBeNull();
  calls.mockClear();
  await click('Save and activate');
  expect(await screen.findByText(message)).toBeVisible();
  expect(calls.mock.calls.map((c) => c[1])).not.toContain('bridges.create');
  await click('Save draft');
  await screen.findByText('Draft');
  await waitFor(() => expect(screen.queryByText(message)).toBeNull());
  expect(callDesktopSession(f.sessionId, 'bridges.list', {})).toHaveLength(2);
});

it('edits rule rows, checks samples, recovers one receipt and reopens an active table', async () => {
  expect(featureFlags.desktopOrthographyRulesEnabled).toBe(true);

  const f = workspaceFixture(false, true, true);
  const click = async (name: string) =>
    fireEvent.click(await screen.findByRole('button', { name }));
  const fill = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  await screen.findByDisplayValue('Original');
  fireEvent.click(document.getElementById('project-info-orthographies-tab')!);
  await screen.findByRole('button', { name: 'New orthography' });
  fireEvent.click(document.querySelector('[data-remove-scheme]')!);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Conversion rules' }));
  await screen.findByText('No conversion rules for this orthography.');
  await click('New rule set');
  fill('Original 1', 's');
  fill('Replace with 1', 'S');
  await click('Add rule');
  fill('Original 2', 'sh');
  fill('Replace with 2', 'X');
  await click('Actions for rule 2');
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }));
  expect(screen.getByLabelText('Original 1')).toHaveValue('sh');
  fill('Input', 'shs');
  expect(screen.getByLabelText('Conversion result')).toHaveValue('XS');
  await click('Add sample');
  expect(screen.queryByText('1 failed')).toBeNull();
  expect(screen.queryByText('1 passed')).toBeNull();
  expect(screen.getByLabelText('Conversion result')).toHaveValue('XS');
  await click('Save draft');
  expect(screen.getByLabelText('Input 1')).toHaveFocus();
  await screen.findByText('Enter sample text or remove the sample.');
  fill('Input 1', 'sh');
  expect(screen.getByLabelText('Actual result 1')).toHaveValue('X');
  fireEvent.blur(screen.getByLabelText('Input 1'), {
    relatedTarget: screen.getByLabelText('Expected result 1'),
  });
  fill('Expected result 1', 'Y');
  expect(screen.queryByText('1 failed')).toBeNull();
  fireEvent.blur(screen.getByLabelText('Expected result 1'));
  expect(screen.getByText('1 failed')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Save and activate' })).toBeDisabled();
  f.loseResponse();
  await click('Save draft');
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(screen.getByLabelText('Original 1')).toBeDisabled();
  f.allow();
  fireEvent.click(retry);
  await click('Edit');
  fill('Expected result 1', 'X');
  fireEvent.blur(screen.getByLabelText('Expected result 1'));
  expect(screen.getByText('1 passed')).toBeVisible();
  await click('Add sample');
  expect(screen.getByText('1 passed')).toBeVisible();
  expect(screen.getByLabelText('Actual result 1')).toHaveValue('X');
  fill('Replace with 2', '');
  fill('Input 2', 's');
  fireEvent.blur(screen.getByLabelText('Input 2'));
  expect(screen.getByText('2 passed')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Save and activate' })).toBeEnabled();
  await click('Remove 2');
  fill('Replace with 2', 'S');
  await click('Save and activate');
  await screen.findByText('Active');
  await click('New rule set');
  const conflict = 'Another rule set is active for this direction. Deactivate it first.';
  expect(screen.queryByText(conflict)).toBeNull();
  fill('Original 1', 'a');
  fill('Replace with 1', 'A');
  await click('Add sample');
  fill('Input 1', 'a');
  fill('Expected result 1', 'A');
  expect(screen.queryByText(conflict)).toBeNull();
  await click('Save and activate');
  expect(await screen.findByText(conflict)).toBeVisible();
  expect(screen.getByLabelText('Original 1')).toHaveValue('a');
  expect(callDesktopSession(f.sessionId, 'bridges.list', {})).toMatchObject([
    { status: 'active', revision: 1 },
  ]);
  await click('Cancel');
  await click('Deactivate');
  await screen.findByText('Draft');
  await click('Edit');
  await click('Save and activate');
  await screen.findByText('Active');
  await click('Back to orthographies');
  fireEvent.click(
    document.getElementById('project-info-general-tab') ??
      screen.getByRole('tab', { name: 'Basic information' }),
  );
  await screen.findByDisplayValue('Original');
  expect(f.read().title.und).toBe('Original');
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(reopened.sessionId, 'bridges.list', {})).toMatchObject([
    {
      status: 'active',
      revision: 3,
      rules: {
        mappings: [
          { from: 'sh', to: 'X' },
          { from: 's', to: 'S' },
        ],
      },
      sampleCases: [{ input: 'sh', expectedOutput: 'X' }],
    },
  ]);
});
