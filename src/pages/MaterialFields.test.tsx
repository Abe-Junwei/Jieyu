// @vitest-environment jsdom
import { featureFlags } from '../ai/config/featureFlags';
import { beforeEach } from 'vitest';
import { useState } from 'react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { MaterialFields } from './MaterialFields';
import type { MaterialEdit, MaterialOptions } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';

beforeEach(() => {
  const { desktopParticipantsEnabled, desktopFieldworkPanelsEnabled } = featureFlags;
  Object.assign(featureFlags, {
    desktopParticipantsEnabled: true,
    desktopFieldworkPanelsEnabled: true,
  });
  return () => {
    Object.assign(featureFlags, { desktopParticipantsEnabled, desktopFieldworkPanelsEnabled });
  };
});
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
const button = (name: string) => screen.getByRole('button', { name });
async function fixture(unavailable = false) {
  const values: MaterialOptions = {
    sourceError: unavailable,
    revision: 1,
    generation: 0,
    terms: [
      { id: 'bank', label: 'River bank', kind: 'keyword', revision: 1, builtin: false },
      { id: 'known', label: 'River', kind: 'keyword', revision: 3, builtin: false },
      ...['speaker', 'translator', 'annotator'].map((id) => ({
        id,
        kind: 'role' as const,
        label: id,
        revision: 0,
        builtin: true,
      })),
    ],
    timeline: [{ personId: 'b', roles: ['speaker'] }],
    source: {
      assetId: 'first',
      generation: 0,
      revision: 1,
      people: [{ personId: 'a', roles: ['translator', 'speaker'] }],
    },
  };
  let draft: MaterialEdit | undefined;
  const host = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (_session, method) => {
      if (method === 'participants.directory')
        return [
          { id: 'a', pseudonym: 'River', name: 'private real name', code: 'P01', restricted: true },
          { id: 'b', code: 'P02' },
        ];
      if (method === 'customFields.listDefinitions') return [];
      if (method === 'material.options') return structuredClone(values);
      throw Error('unexpected ' + method);
    },
  } satisfies DesktopReadHost;
  function Form() {
    const [edit, change] = useState<MaterialEdit>();
    return (
      <LocaleProvider locale="en-US">
        <MaterialFields
          target={{ kind: 'manuscript', id: 'story' }}
          sessionId="session"
          revision={1}
          generation={0}
          host={host}
          disabled={false}
          initial={{ people: [], genres: [], keywords: [] }}
          edit={edit}
          change={(value) => {
            draft = value;
            change(value);
          }}
        />
      </LocaleProvider>
    );
  }
  if (unavailable) values.source = null;
  render(<Form />);
  expect(screen.getByText('Participants').closest('details')?.open).toBe(true);
  await screen.findByRole('button', { name: 'Add participant' });
  return { values, read: () => draft };
}
it('rejects a stale source preview, merges chosen roles and keeps them through a later source change', async () => {
  const f = await fixture();
  expect(document.body.textContent).not.toContain('private real name');
  fireEvent.click(button('Add participant'));
  fireEvent.click(await screen.findByRole('option', { name: /P01/ }));
  const role = await screen.findByRole('combobox', { name: /Material role/ });
  fireEvent.change(role, { target: { value: 'annotator' } });
  fireEvent.keyDown(role, { key: 'Enter' });
  const preview = async () => {
    fireEvent.click(button('From source'));
    const dialog = within(await screen.findByRole('dialog'));
    expect(button('Add to draft')).toBeDisabled();
    fireEvent.click(dialog.getByRole('checkbox', { name: /River.*P01/ }));
    return dialog;
  };
  await preview();
  f.values.source!.assetId = 'other';
  fireEvent.click(button('Add to draft'));
  await screen.findByRole('alert');
  expect(f.read()?.people).toEqual([{ personId: 'a', roles: ['annotator'] }]);
  const dialog = await preview();
  fireEvent.click(dialog.getByRole('checkbox', { name: 'Translator' }));
  fireEvent.click(button('Add to draft'));
  await waitFor(() =>
    expect(f.read()?.people).toEqual([{ personId: 'a', roles: ['annotator', 'speaker'] }]),
  );
  f.values.source = null;
  fireEvent.click(button('From timeline'));
  const timeline = within(await screen.findByRole('dialog'));
  expect(button('Add to draft')).toBeDisabled();
  fireEvent.click(timeline.getByRole('checkbox', { name: /P02/ }));
  fireEvent.click(button('Add to draft'));
  await waitFor(() =>
    expect(f.read()?.people).toEqual([
      { personId: 'a', roles: ['annotator', 'speaker'] },
      { personId: 'b', roles: ['speaker'] },
    ]),
  );
  fireEvent.click(screen.getByRole('button', { name: /Remove.*P02/ }));
  fireEvent.click(screen.getByRole('button', { name: /Remove.*River/ }));
  expect(f.read()).toBeUndefined();
});
it('discards temporary people and terms without submitting a separate operation', async () => {
  const f = await fixture();
  fireEvent.click(button('Add participant'));
  fireEvent.click(await screen.findByRole('button', { name: 'New participant' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add to draft' }));
  expect(f.read()?.newPeople).toMatchObject([
    { pseudonym: '', fieldValues: {}, definitionRevisions: {} },
  ]);
  const term = screen.getByRole('combobox', { name: 'Keyword' });
  fireEvent.change(term, { target: { value: 'Hills' } });
  fireEvent.click(screen.getByRole('option', { name: 'Create “Hills”' }));
  expect(f.read()?.newTerms).toMatchObject([{ kind: 'keyword', label: 'Hills' }]);
  fireEvent.click(screen.getByRole('button', { name: /Remove.*Pending/ }));
  expect(f.read()?.newPeople).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: /Remove.*Hills/ }));
  expect(f.read()).toBeUndefined();
});

it('keeps the roster closed without issuing reads when participant editing is disabled', () => {
  Object.assign(featureFlags, { desktopParticipantsEnabled: false });
  const host = {
    desktopCall: () => {
      throw Error('unexpected read');
    },
  } as unknown as DesktopReadHost;
  render(
    <MaterialFields
      target={{ kind: 'asset', id: 'a' }}
      sessionId="session"
      revision={1}
      generation={0}
      host={host}
      disabled={false}
      initial={{ people: [], genres: [], keywords: [] }}
      edit={undefined}
      change={() => {}}
    />,
  );
  expect(screen.queryByText('Participants')).toBeNull();
});

it('keeps manual editing available when the source roster cannot be read, then hides an empty source', async () => {
  const f = await fixture(true);
  expect(screen.getByRole('alert')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'From source' })).toBeNull();
  fireEvent.click(button('Add participant'));
  fireEvent.click(await screen.findByRole('option', { name: /P01/ }));
  f.values.sourceError = false;
  f.values.source = { assetId: 'new', generation: 0, revision: 1, people: [] };
  fireEvent.click(button('Retry'));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(screen.queryByRole('button', { name: 'From source' })).toBeNull();
  expect(f.read()?.people).toEqual([{ personId: 'a', roles: [] }]);
});
it('recognizes localized builtin roles and equivalent keyword spellings', async () => {
  const f = await fixture();
  fireEvent.click(button('Add participant'));
  fireEvent.click(await screen.findByRole('option', { name: /P01/ }));
  const role = screen.getByRole('combobox', { name: /Material role/ });
  fireEvent.change(role, {
    target: { value: '发音人' },
  });
  fireEvent.keyDown(role, { key: 'Enter' });
  expect(f.read()?.people).toEqual([{ personId: 'a', roles: ['speaker'] }]);
  for (const name of ['Straße', 'STRASSE']) {
    const input = screen.getByRole('combobox', { name: 'Keyword' });
    fireEvent.change(input, { target: { value: name } });
    if (name === 'Straße') fireEvent.keyDown(input, { key: 'Enter' });
    else expect(screen.queryByRole('listbox')).toBeNull();
  }
  expect(f.read()?.newTerms).toHaveLength(1);
});

it('matches existing IDs before creation, protects IME confirmation and removes in two steps', async () => {
  const f = await fixture();
  const input = screen.getByRole('combobox', { name: 'Keyword' });
  fireEvent.change(input, { target: { value: 'Ｒi' } });
  const list = within(screen.getByRole('listbox'));
  expect(list.getAllByRole('option').map((o) => o.textContent)).toEqual([
    'River bank',
    'River',
    'Create “Ｒi”',
  ]);
  fireEvent.change(input, { target: { value: 'Ｒiver' } });
  expect(list.getAllByRole('option').map((o) => o.textContent)).toEqual(['River', 'River bank']);
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  expect(f.read()).toBeUndefined();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(f.read()?.keywords).toEqual(['known']);
  expect(f.read()?.newTerms).toEqual([]);
  fireEvent.change(input, { target: { value: 'Ｒiver' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(f.read()?.keywords).toEqual(['known']);
  fireEvent.keyDown(input, { key: 'Escape' });
  fireEvent.keyDown(input, { key: 'Backspace' });
  expect(f.read()?.keywords).toEqual(['known']);
  fireEvent.keyDown(input, { key: 'Backspace' });
  expect(f.read()).toBeUndefined();
});

it('searches only displayed identities and can restore a removed draft with a custom role', async () => {
  const f = await fixture();
  fireEvent.click(button('Add participant'));
  const q = await screen.findByRole('combobox', { name: 'Find a project participant' });
  fireEvent.change(q, { target: { value: 'private real name' } });
  expect(screen.queryByRole('option')).toBeNull();
  fireEvent.change(q, { target: { value: 'P02' } });
  fireEvent.keyDown(q, { key: 'Enter' });
  fireEvent.click(button('Add participant'));
  const input = await screen.findByRole('combobox', { name: 'Find a project participant' });
  expect(screen.queryByRole('option', { name: /P02/ })).toBeNull();
  fireEvent.change(input, { target: { value: 'Cloud' } });
  fireEvent.click(button('New participant'));
  expect(screen.getByRole('textbox', { name: 'Pseudonym (optional)' })).toHaveValue('Cloud');
  fireEvent.click(button('Add to draft'));
  const role = screen.getByRole('combobox', { name: /Cloud.*Material role/ });
  fireEvent.change(role, { target: { value: 'Guide' } });
  fireEvent.keyDown(role, { key: 'Enter' });
  const before = f.read();
  fireEvent.click(screen.getByRole('button', { name: /Remove.*Cloud/ }));
  fireEvent.click(screen.getByRole('button', { name: /Remove.*P02/ }));
  expect(f.read()).toBeUndefined();
  fireEvent.click(screen.getByRole('button', { name: /Keep.*Cloud/ }));
  fireEvent.click(screen.getByRole('button', { name: /Keep.*P02/ }));
  expect(f.read()).toEqual(before);
});

it('keeps Cancel and New participant together in the footer with and without matches', async () => {
  const f = await fixture();
  fireEvent.click(button('Add participant'));
  const field = await screen.findByRole('combobox', { name: 'Find a project participant' });
  const picker = field.closest('[role="dialog"]')!;
  const actions = () => Array.from(picker.querySelectorAll('.dialog-footer button'));
  expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
  for (const value of ['', 'No matching alias']) {
    fireEvent.change(field, { target: { value } });
    expect(actions()).toEqual([button('Cancel'), button('New participant')]);
    expect(actions()[0]).toHaveClass('panel-button--ghost');
    expect(actions()[1]).toHaveClass('panel-button--primary');
    expect(picker.querySelector('.dialog-body button')).toBeNull();
  }
  expect(screen.queryByRole('option')).toBeNull();
  fireEvent.click(button('Cancel'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(f.read()).toBeUndefined();
});
