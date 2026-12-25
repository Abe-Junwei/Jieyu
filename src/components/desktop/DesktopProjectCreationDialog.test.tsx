// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../../i18n';
import { ToastProvider } from '../../contexts/ToastContext';
import { DesktopProjectCreationDialog } from './DesktopProjectCreationDialog';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import type { ProjectCreationFields } from '../../desktop/projectCreationTypes';
import { featureFlags } from '../../ai/config/featureFlags';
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
    fireEvent.change(input, { target: { value: 'English' } });
    fireEvent.click(await screen.findByRole('option', { name: 'English' }));
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Deselect English' })).toBeVisible();
    expect(
      within(input.closest('section')!).queryByRole('button', { name: 'Remove language English' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 language' }));
    fireEvent.blur(input);
  }
}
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
  fireEvent.click(
    within(object.closest('section')!).getByRole('button', { name: 'Language list' }),
  );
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
it('keeps the catalog open when the register button is pressed', async () => {
  show();
  const object = screen.getByRole('combobox', { name: 'Object languages (at least one)' });
  fireEvent.click(
    within(object.closest('section')!).getByRole('button', { name: 'Language list' }),
  );
  const register = await screen.findByRole('button', { name: 'Register a language…' });
  await waitFor(() => expect(register).toBeEnabled());
  fireEvent.pointerDown(register);
  fireEvent.mouseDown(register);
  fireEvent.blur(object, { relatedTarget: null });
  fireEvent.pointerUp(register);
  expect(register).toBeVisible();
  fireEvent.click(register);
  expect(screen.getByRole('dialog', { name: 'Register language' })).toBeVisible();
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
  fireEvent.click(screen.getAllByRole('button', { name: 'Add language' })[0]!);
  const input = screen.getByRole('combobox', { name: 'Object languages (at least one)' });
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

it('shares variety drafts across roles and submits them as catalog children', async () => {
  const app = show();
  await fill();
  const object = within(screen.getByRole('region', { name: 'Object languages (at least one)' }));
  const working = within(screen.getByRole('region', { name: 'Working languages (at least one)' }));
  fireEvent.click(object.getByLabelText('More · English'));
  fireEvent.click(object.getByRole('menuitem', { name: 'Add dialect' }));
  const dialect = object.getByRole('textbox', { name: 'Add dialect to English' });
  fireEvent.change(dialect, { target: { value: ' River Valley ' } });
  fireEvent.keyDown(dialect, { key: 'Enter', isComposing: true });
  expect(dialect).toHaveValue(' River Valley ');
  fireEvent.keyDown(dialect, { key: 'Enter' });
  expect(object.getByRole('group', { name: 'English › River Valley' })).toBeVisible();
  expect(working.getByRole('group', { name: 'English' })).toBeVisible();
  fireEvent.click(object.getByLabelText('More · English › River Valley'));
  fireEvent.click(object.getByRole('menuitem', { name: 'Add local variety' }));
  const local = object.getByRole('textbox', { name: 'Add local variety to River Valley' });
  fireEvent.change(local, { target: { value: 'Stone Bridge' } });
  fireEvent.click(object.getByRole('button', { name: 'Add' }));
  expect(local).not.toBeInTheDocument();
  fireEvent.click(object.getByLabelText('More · English › River Valley › Stone Bridge'));
  fireEvent.click(object.getByRole('menuitem', { name: 'Add local variety' }));
  const retry = object.getByRole('textbox', { name: 'Add local variety to River Valley' });
  fireEvent.change(retry, { target: { value: 'Stone Bridge' } });
  expect(retry).toBeValid();
  expect(object.getByRole('status')).toHaveTextContent('Stone Bridge');
  fireEvent.click(object.getByRole('button', { name: /Use .*Stone Bridge/ }));
  expect(working.getByRole('group', { name: 'English' })).toBeVisible();
  fireEvent.click(object.getByLabelText('More · English › River Valley › Stone Bridge'));
  fireEvent.click(object.getByRole('menuitem', { name: 'Add local variety' }));
  const again = object.getByRole('textbox', { name: 'Add local variety to River Valley' });
  fireEvent.change(again, { target: { value: 'Stone Bridge' } });
  fireEvent.click(object.getByRole('button', { name: 'Create a separate node' }));
  const names = object
    .getAllByRole('group')
    .map((item) => item.getAttribute('aria-label'))
    .filter((item) => item?.includes('Stone Bridge'));
  expect(names).toHaveLength(2);
  expect(new Set(names).size).toBe(2);
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  await waitFor(() => expect(app.submitted()).not.toBeNull());
  const fields = app.submitted()!;
  expect(fields.newLanguages).toHaveLength(4);
  expect(new Set(fields.newLanguages.map((row) => row.draftId)).size).toBe(4);
  expect(
    fields.newLanguages.filter((row) => row.definition.name.und === 'Stone Bridge'),
  ).toHaveLength(2);
  const child = fields.newLanguages.find((entry) => entry.varietyKind === 'dialect')!;
  expect(child).toMatchObject({
    parentId: english.draftId,
    definition: { name: { und: 'River Valley' } },
  });
  expect(fields.newLanguages.find((entry) => entry.varietyKind === 'vernacular')).toMatchObject({
    parentId: child.draftId,
    definition: { name: { und: 'Stone Bridge' } },
  });
  const vernacularIds = fields.newLanguages
    .filter((entry) => entry.varietyKind === 'vernacular')
    .map((entry) => entry.draftId);
  expect(fields.objectLanguages.map((row) => row.languageId).sort()).toEqual(vernacularIds.sort());
  expect(fields.workingLanguages).toEqual([{ languageId: english.draftId, orthographyId: null }]);
});

it('submits one edited display name per language from the display cards', async () => {
  const enabled = featureFlags.desktopLanguageDisplayEnabled;
  Object.assign(featureFlags, { desktopLanguageDisplayEnabled: true });
  try {
    const app = show();
    await fill();
    const object = within(screen.getByRole('region', { name: 'Object languages (at least one)' }));
    fireEvent.click(object.getByLabelText('More · English'));
    fireEvent.click(object.getByRole('menuitem', { name: 'Add dialect' }));
    fireEvent.change(object.getByRole('textbox', { name: 'Add dialect to English' }), {
      target: { value: 'River' },
    });
    fireEvent.click(object.getByRole('button', { name: 'Add' }));
    const name = object.getByRole('textbox', { name: 'Display name' });
    expect(name).toHaveValue('River');
    fireEvent.change(name, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect(object.getByRole('alert')).toBeVisible();
    expect(app.submitted()).toBeNull();
    fireEvent.change(name, { target: { value: 'English (River)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    await waitFor(() => expect(app.submitted()).not.toBeNull());
    const fields = app.submitted()!;
    const [dialect] = fields.newLanguages.filter((entry) => entry.varietyKind === 'dialect');
    expect(fields.languageDisplays).toEqual([
      { languageId: dialect!.draftId, mode: 'custom', customValue: 'English (River)' },
    ]);
    expect(fields.objectLanguages.map((row) => row.languageId)).toEqual([dialect!.draftId]);
    expect(fields.workingLanguages.map((row) => row.languageId)).toEqual([english.draftId]);
  } finally {
    Object.assign(featureFlags, { desktopLanguageDisplayEnabled: enabled });
  }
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

it('cancels pending additions independently and returns to direct search after the last removal', async () => {
  const french: CreationCatalogLanguage = {
    ...english,
    draftId: 'catalog:fra',
    label: 'French',
    english: 'French',
    iso6393: 'fra',
    definition: { ...english.definition, name: { und: 'French' }, iso6393: 'fra' },
  };
  show({
    searchCreationLanguages: async () => ({ entries: [english, french], total: 2, next: null }),
  });
  await fill();
  for (const name of ['Object languages (at least one)', 'Working languages (at least one)']) {
    const group = within(screen.getByRole('region', { name }));
    const append = group.getByRole('button', { name: 'Add language' });
    expect(group.queryByRole('combobox', { name })).toBeNull();
    fireEvent.click(append);
    const input = group.getByRole('combobox', { name });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: 'fra' } });
    fireEvent.click(await group.findByRole('option', { name: 'French' }));
    expect(group.getByRole('button', { name: 'Deselect French' })).toBeVisible();
    fireEvent.click(group.getByRole('button', { name: 'Cancel search' }));
    expect(append).toHaveFocus();
    expect(group.queryByText('French')).toBeNull();
    fireEvent.click(append);
    expect(group.getByRole('combobox', { name })).toHaveValue('');
    expect(group.queryByRole('button', { name: 'Deselect French' })).toBeNull();
    fireEvent.keyDown(group.getByRole('combobox', { name }), { key: 'Escape' });
    fireEvent.click(group.getByLabelText('More · English'));
    fireEvent.click(group.getByRole('menuitem', { name: 'Remove English' }));
    expect(group.getByRole('combobox', { name })).toBeVisible();
    expect(group.queryByRole('button', { name: 'Add language' })).toBeNull();
  }
});

it('retains the first page on a failed append, retries once and ignores late pages after filtering', async () => {
  const next = { ...english, draftId: 'catalog:fra', label: 'French' };
  let attempts = 0;
  let resolvePage!: (value: {
    entries: CreationCatalogLanguage[];
    next: null;
    total: number;
  }) => void;
  show({
    searchCreationLanguages: async ({ query, offset }) => {
      if (query)
        return {
          entries: [{ ...english, draftId: 'catalog:deu', label: 'German' }],
          next: null,
          total: 1,
        };
      if (!offset) return { entries: [english], next: 1, total: 3 };
      attempts++;
      if (attempts === 1) throw new Error('offline');
      if (offset === 1) return { entries: [next], next: 2, total: 3 };
      return new Promise((resolve) => {
        resolvePage = resolve;
      });
    },
  });
  const input = screen.getByRole('combobox', { name: 'Object languages (at least one)' });
  fireEvent.click(within(input.closest('section')!).getByRole('button', { name: 'Language list' }));
  const list = await screen.findByRole('listbox');
  expect(list.closest('.creation-language-popover')).toHaveClass('desktop-popover');
  await screen.findByRole('option', { name: 'English' });
  Object.defineProperties(list, { scrollHeight: { value: 500 }, clientHeight: { value: 100 } });
  fireEvent.scroll(list, { target: { scrollTop: 400 } });
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(screen.getByRole('option', { name: 'English' })).toBeVisible();
  fireEvent.click(retry);
  await screen.findByRole('option', { name: 'French' });
  expect(screen.getAllByRole('option')).toHaveLength(2);
  fireEvent.scroll(list);
  fireEvent.scroll(list);
  expect(attempts).toBe(3);
  fireEvent.change(input, { target: { value: 'ger' } });
  await screen.findByRole('option', { name: 'German' });
  resolvePage({ entries: [english], total: 3, next: null });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.getAllByRole('option')).toHaveLength(1);
  expect(screen.getByRole('option', { name: 'German' })).toBeVisible();
});

it('opens Project details on Orthographies and returns to the working language draft', async () => {
  const app = show();
  await fill();
  const selects = () => document.querySelectorAll('select[data-language-id]');
  fireEvent.change(selects()[1]!, { target: { value: 'new-scheme' } });
  const info = screen.getByRole('region', { name: 'Project details' });
  expect(info.querySelector('#project-info-orthographies-tab')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const form = info.querySelector('form')!;
  for (const [name, value] of Object.entries({
    name: 'Local',
    script: 'Latn',
    notes: 'Field notes',
  })) {
    fireEvent.change(form.querySelector('[name="' + name + '"]')!, { target: { value } });
  }
  const variants = form.querySelector('textarea[name="variantGroups"]')!;
  fireEvent.change(variants, { target: { value: 'a b\nb c' } });
  fireEvent.submit(form);
  await waitFor(() => expect(variants).toHaveFocus());
  expect(variants).toHaveAccessibleDescription(/Each variant can appear only once/);
  fireEvent.change(variants, { target: { value: 'a b' } });
  fireEvent.submit(form);
  expect(screen.getByDisplayValue('Fieldwork')).toBeVisible();
  expect(selects()[0]).toHaveValue('');
  expect(selects()[1]).not.toHaveValue('');
  expect(app.submitted()).toBeNull();
});

it('checks conflicting references in one selection before changing either role', async () => {
  const rows = ['South', 'North'].map((label) => ({
    ...english,
    label,
    english: label,
    draftId: 'catalog:' + label,
    definition: { ...english.definition, name: { und: label }, glottocode: 'demo1234' },
  }));
  const app = show({
    searchCreationLanguages: async () => ({ entries: rows, total: rows.length, next: null }),
  });
  const object = within(screen.getByRole('region', { name: 'Object languages (at least one)' }));
  fireEvent.click(object.getByRole('button', { name: 'Language list' }));
  fireEvent.click(await object.findByRole('option', { name: 'South' }));
  fireEvent.click(object.getByRole('option', { name: 'North' }));
  fireEvent.click(object.getByRole('button', { name: 'Add 2 languages' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Register language' }));
  expect(dialog.getByText(/Glottocode belongs to .*South/)).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Create a separate node' })).toBeDisabled();
  fireEvent.change(dialog.getByLabelText('Glottocode'), { target: { value: 'demo1235' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Create a separate node' }));
  fireEvent.click(object.getByLabelText('More · North'));
  expect(object.getByRole('menuitem', { name: 'Remove North' })).toBeVisible();
  fireEvent.click(object.getByLabelText('More · South'));
  expect(object.getByRole('menuitem', { name: 'Remove South' })).toBeVisible();
  expect(app.submitted()).toBeNull();
});

it('opens the language list from the dropdown button rather than focusing the search field', async () => {
  show();
  const object = screen.getByRole('combobox', { name: 'Object languages (at least one)' });
  fireEvent.focus(object);
  fireEvent.click(object);
  expect(screen.queryByRole('listbox', { name: 'Object languages (at least one)' })).toBeNull();
  fireEvent.click(
    within(object.closest('section')!).getByRole('button', { name: 'Language list' }),
  );
  expect(
    await screen.findByRole('listbox', { name: 'Object languages (at least one)' }),
  ).toBeVisible();
  fireEvent.click(
    within(object.closest('section')!).getByRole('button', { name: 'Language list' }),
  );
  expect(screen.queryByRole('listbox', { name: 'Object languages (at least one)' })).toBeNull();
});
