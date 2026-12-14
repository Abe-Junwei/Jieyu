// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../../i18n';
import { ToastProvider } from '../../contexts/ToastContext';
import { DesktopProjectCreationDialog } from './DesktopProjectCreationDialog';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import type { ProjectCreationFields } from '../../desktop/projectCreationTypes';
const english: CreationCatalogLanguage = {
  draftId: 'catalog:eng',
  label: 'English',
  english: 'English',
  iso6393: 'eng',
  orthographies: [],
  definition: { name: { und: 'English' }, iso6393: 'eng', sourceType: 'built-in-reviewed' },
};
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
function show(overrides: Partial<DesktopReadHost> = {}) {
  let submitted: ProjectCreationFields | null = null;
  const onOpened = vi.fn();
  const onClose = vi.fn();
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopCall: async () => null,
    desktopMediaUrl: async () => ({ url: '' }),
    searchCreationLanguages: async () => ({ entries: [english], total: 1, next: null }),
    chooseProjectCreationParent: async () => ({
      status: 'granted',
      grantId: 'native',
      parentPath: '/fieldwork',
    }),
    createConfiguredProject: async (_id, fields) => {
      submitted = fields;
      return { state: 'unknown', reason: 'creator-busy' };
    },
    ...overrides,
  };
  const view = render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <DesktopProjectCreationDialog host={host} onOpened={onOpened} onClose={onClose} />
      </ToastProvider>
    </LocaleProvider>,
  );
  return { ...view, host, onOpened, onClose, submitted: () => submitted };
}
async function fill() {
  fireEvent.change(screen.getByLabelText('Project name (required)'), {
    target: { value: 'Fieldwork' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Choose location…' }));
  await screen.findByDisplayValue('/fieldwork');
  for (const role of ['Object languages (at least one)', 'Working languages (at least one)']) {
    const input = screen.getByRole('combobox', { name: role });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'English' } });
    fireEvent.click(await screen.findByRole('option', { name: 'English' }));
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Deselect English' })).toBeVisible();
    expect(
      within(input.closest('section')!).queryByRole('button', { name: 'Remove language English' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    fireEvent.blur(input);
  }
}
it('restores the folded dialect picker and submits the selected child with its parent', async () => {
  const app = show();
  await fill();
  const object = screen.getByRole('region', { name: 'Object languages (at least one)' });
  const toggle = within(object).getByRole('button', { name: 'Dialects of English' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(toggle);
  expect(within(object).getByRole('combobox', { name: 'Dialects of English' })).toBeVisible();
  fireEvent.click(within(object).getByRole('button', { name: 'Register dialect' }));
  fireEvent.change(screen.getByLabelText('Language name (required)'), {
    target: { value: 'Local English' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Register dialect' }));
  const restored = await screen.findByRole('region', { name: 'Object languages (at least one)' });
  const restoredToggle = within(restored).getByRole('button', { name: 'Dialects of English' });
  expect(restoredToggle).toHaveAttribute('aria-expanded', 'true');
  await waitFor(() =>
    expect(within(restored).getByRole('combobox', { name: 'Dialects of English' })).toHaveFocus(),
  );
  fireEvent.click(restoredToggle);
  fireEvent.click(restoredToggle);
  expect(within(restored).getByText('Local English')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  await waitFor(() => expect(app.submitted()).not.toBeNull());
  const submitted = app.submitted()!;
  const child = submitted.newLanguages.find((row) => row.definition.name.und === 'Local English')!;
  expect(child.parentId).toBe('catalog:eng');
  expect(submitted.objectLanguages.map((row) => row.languageId)).toEqual([
    'catalog:eng',
    child.draftId,
  ]);
  expect(submitted.workingLanguages.map((row) => row.languageId)).toEqual(['catalog:eng']);
});

it('shows required fields inline without submitting', async () => {
  const app = show();
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  await screen.findByText('Enter a project name that can be used as a folder name.');
  expect(screen.getByRole('button', { name: 'Choose location…' })).toHaveAccessibleDescription(
    'Choose a save location.',
  );
  expect(screen.getByText('Select at least one working language.')).toBeVisible();
  expect(document.querySelector('.panel-form-error, .transcription-toast')).toBeNull();
  expect(app.submitted()).toBe(null);
  expect(screen.getByRole('dialog', { name: 'New project' })).toBeTruthy();
});
it('keeps the chosen location and full preview when a replacement is cancelled', async () => {
  const parentPath = `/fieldwork/${'research-archive/'.repeat(10)}projects`;
  show({
    chooseProjectCreationParent: vi
      .fn<NonNullable<DesktopReadHost['chooseProjectCreationParent']>>()
      .mockResolvedValueOnce({ status: 'granted', grantId: 'native', parentPath })
      .mockResolvedValueOnce({ status: 'cancelled' }),
  });
  fireEvent.change(screen.getByLabelText('Project name (required)'), {
    target: { value: 'Fieldwork' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Choose location…' }));
  const change = await screen.findByRole('button', { name: 'Change location…' });
  fireEvent.click(change);
  await waitFor(() => expect(change).toBeEnabled());
  expect(screen.getByDisplayValue(parentPath)).toHaveAttribute('title', parentPath);
  expect(screen.getByText(`New folder: ${parentPath}/Fieldwork`)).toBeVisible();
});
it('registers a code-less language only in the form, independently of role membership', async () => {
  const app = show();
  const object = screen.getByRole('combobox', { name: 'Object languages (at least one)' });
  fireEvent.focus(object);
  const register = await screen.findByRole('button', { name: 'Register a language…' });
  await waitFor(() => expect(register).toBeEnabled());
  fireEvent.click(register);
  const dialog = screen.getByRole('dialog', { name: 'Register language' });
  fireEvent.change(within(dialog).getByLabelText('Language name (required)'), {
    target: { value: 'Karang draft' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Register language' }));
  expect(await screen.findByText('Karang draft')).toBeTruthy();
  expect(
    within(screen.getByRole('region', { name: 'Working languages (at least one)' })).queryByText(
      'Karang draft',
    ),
  ).toBe(null);
  expect(app.submitted()).toBe(null);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(app.onClose).toHaveBeenCalledOnce();
});
it('does not submit an IME composition and refuses abandonment while a creator is active', async () => {
  const app = show();
  await fill();
  const form = screen.getByRole('dialog').querySelector('form')!;
  fireEvent.compositionStart(screen.getByLabelText('Project name (required)'));
  fireEvent.submit(form);
  expect(app.submitted()).toBe(null);
  fireEvent.compositionEnd(screen.getByLabelText('Project name (required)'));
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  await screen.findByRole('button', { name: 'Check creation result' });
  expect(app.submitted()?.objectLanguages).toEqual([
    { languageId: 'catalog:eng', orthographyId: null },
  ]);
  expect(screen.getByRole('button', { name: 'Abandon this creation' })).toBeDisabled();
  expect(app.onOpened).not.toHaveBeenCalled();
});
it('preserves selected languages when the catalog fails and only offers an explicit retry', async () => {
  let fails = false;
  show({
    searchCreationLanguages: async () => {
      if (fails) throw new Error('offline');
      return { entries: [english], total: 1, next: null };
    },
  });
  await fill();
  fails = true;
  const input = screen.getByRole('combobox', { name: 'Object languages (at least one)' });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'other' } });
  await screen.findByText('The language list is unavailable. Your selections are kept.');
  expect(screen.getAllByText('English').length).toBeGreaterThanOrEqual(2);
  expect(screen.getByRole('button', { name: 'Register a language…' })).toBeDisabled();
  fails = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() =>
    expect(screen.queryByText('The language list is unavailable. Your selections are kept.')).toBe(
      null,
    ),
  );
});

it('ignores a committed reply after the creation panel is unmounted', async () => {
  let finish!: (result: import('../../desktop/projectCreationTypes').ProjectCreationResult) => void;
  const open = vi.fn();
  const app = show({
    createConfiguredProject: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    openCreatedProject: open,
  });
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  app.unmount();
  finish({
    state: 'committed',
    result: {
      project: { id: 'project', title: { und: 'Fieldwork' }, createdAt: '', updatedAt: '' },
      metadataRevision: 0,
      objectLanguages: [],
      workingLanguages: [],
    },
    needsCleanup: false,
  });
  await Promise.resolve();
  expect(open).not.toHaveBeenCalled();
  expect(app.onOpened).not.toHaveBeenCalled();
});

it('closes an already archived successful creation without offering a new write', async () => {
  const app = show({ createConfiguredProject: async () => ({ state: 'closed-committed' }) });
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  await waitFor(() => expect(app.onClose).toHaveBeenCalledOnce());
  expect(app.onOpened).not.toHaveBeenCalled();
});

it('requires a separate abandonment confirmation and keeps checking as the default', async () => {
  const commands: string[] = [];
  const app = show({
    createConfiguredProject: async () => ({ state: 'unknown' }),
    projectCreationCommand: async (_grant, action) => {
      commands.push(action);
      return action === 'abandon' ? { state: 'abandoned' } : { state: 'unknown' };
    },
  });
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Abandon this creation' }));
  const confirmation = screen.getByRole('dialog', { name: 'Abandon this creation record?' });
  expect(commands).toEqual([]);
  expect(within(confirmation).getByRole('button', { name: 'Check creation result' })).toHaveFocus();
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Check creation result' }));
  await screen.findByRole('dialog', { name: 'Check project creation' });
  expect(commands).toEqual(['inspect']);
  fireEvent.click(screen.getByRole('button', { name: 'Abandon this creation' }));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Abandon this creation record?' })).getByRole(
      'button',
      { name: 'Abandon this creation' },
    ),
  );
  await waitFor(() => expect(app.onClose).toHaveBeenCalledOnce());
  expect(commands).toEqual(['inspect', 'abandon']);
});

it('closes an unverified creation without abandoning its record', async () => {
  const commands: string[] = [];
  const app = show({
    createConfiguredProject: async () => ({ state: 'unknown', reason: 'unverified' }),
    projectCreationCommand: async (_grant, action) => {
      commands.push(action);
      return { state: 'unknown', reason: 'unverified' };
    },
  });
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  expect(await screen.findByText(/original save location can no longer be checked/)).toBeTruthy();
  const dialog = screen.getByRole('dialog', { name: 'Check project creation' });
  fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!);
  await waitFor(() => expect(app.onClose).toHaveBeenCalledOnce());
  expect(commands).toEqual([]);
});

it('finishes a recovered committed result before Done can close it', async () => {
  const onClose = vi.fn();
  const command = vi.fn(async () => ({ state: 'unknown' as const }));
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    desktopCall: async () => null,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    projectCreationCommand: command,
  };
  const project = {
    id: 'project',
    title: { und: 'Recovered project' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <DesktopProjectCreationDialog
          host={host}
          onOpened={vi.fn()}
          onClose={onClose}
          recovery={{
            status: 'granted',
            grantId: 'recovered',
            parentPath: '/fieldwork',
            name: 'Recovered project',
            result: {
              state: 'committed',
              needsCleanup: true,
              result: {
                project,
                metadataRevision: 0,
                objectLanguages: [],
                workingLanguages: [],
              },
            },
          }}
        />
      </ToastProvider>
    </LocaleProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(command).toHaveBeenCalledWith('recovered', 'resume'));
  expect(onClose).not.toHaveBeenCalled();
});

it('does not offer retired variety arrays during creation', async () => {
  show();
  await fill();
  expect(screen.queryByRole('button', { name: /Dialects and vernaculars/ })).toBeNull();
});

it('removes the name validation toast when its field is corrected', async () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  await screen.findByText('Enter a project name that can be used as a folder name.');
  expect(screen.getByRole('button', { name: 'Choose location…' })).toHaveAccessibleDescription(
    'Choose a save location.',
  );
  expect(screen.getByText('Select at least one working language.')).toBeVisible();
  expect(document.querySelector('.panel-form-error, .transcription-toast')).toBeNull();
  fireEvent.change(screen.getByLabelText('Project name (required)'), {
    target: { value: 'Corrected project' },
  });
  await waitFor(() =>
    expect(
      screen.queryByText('Enter a project name that can be used as a folder name.'),
    ).toBeNull(),
  );
});

it('keeps an occupied target in the editable creation form with a specific correction', async () => {
  show({ createConfiguredProject: async () => ({ state: 'rejected', code: 'target-exists' }) });
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  await screen.findByText(
    'A file or folder already exists here. Change the project name or choose another location.',
  );
  expect(screen.getByDisplayValue('Fieldwork')).toBeVisible();
  expect(screen.getByDisplayValue('/fieldwork')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Check creation result' })).toBeNull();
});
