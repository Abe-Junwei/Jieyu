// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createDesktopClient } from '../db/desktop/client';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { openDesktopSession, resetDesktopSessions } from '../db/desktop/projectSession';
import { createConfiguredProject } from '../db/desktop/projectCreation';
import { createDefinition } from '../db/desktop/customFields';
import { openProject } from '../db/desktop/openProject';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { languagePaths } from '../desktop/languagePaths';
import { DesktopAssetLanguages } from './DesktopAssetLanguages';
import { metadataCatalog } from './desktopMetadataDraft';

const folders: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  resetDesktopSessions();
  for (const root of folders.splice(0)) rmSync(root, { recursive: true, force: true });
});

function setup() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-language-choices-'));
  folders.push(folder);
  const { db, close } = openProject(folder);
  const definition = (und: string) => ({ name: { und }, sourceType: 'user-custom' });
  const aliases = ['Valley', 'Valley speech', 'ＡＢＣ％'].map((alias) => ({
    alias,
    aliasType: 'search',
  }));
  const locals = ['common-AA', 'common-AB'].map((draftId) => ({
    draftId,
    parentId: 'dialect',
    varietyKind: 'vernacular',
    definition: { ...definition('River'), aliases },
  }));
  const newLanguages = [
    { draftId: 'root', definition: definition('Root') },
    {
      draftId: 'dialect',
      parentId: 'root',
      varietyKind: 'dialect',
      definition: definition('Hill'),
    },
    ...locals,
  ];
  // ADR-0204: one role per path; Hill keeps the working role so it stays selectable.
  const localRoles = locals.map((row) => ({ languageId: row.draftId }));
  createConfiguredProject(db, {
    operationId: 'create',
    projectId: 'project',
    authorizedTarget: folder,
    title: { und: 'Choices' },
    newLanguages,
    objectLanguages: localRoles,
    workingLanguages: [{ languageId: 'dialect' }],
  });
  const field = createDefinition(db, {
    targetType: 'project',
    name: { und: 'Reference' },
    fieldType: 'ref',
    cardinality: 'one',
    targetTypes: ['language'],
  });
  close();
  const { sessionId } = openDesktopSession(folder, [folder]);
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (id, method, input) =>
      method === 'assets.inspect'
        ? { previewKind: (input as { assetId: string }).assetId }
        : callDesktopSession(id, method, input),
  };
  return { sessionId, host, client: createDesktopClient({ desktopCall: host.desktopCall }), field };
}

it('keeps distinct language identities and long prefixes in metadata, people, references and removal after reopening', async () => {
  const { sessionId, host, client, field } = setup();
  const nodes = await client.listLanguages(sessionId);
  const entries = await metadataCatalog(nodes, [], 'en-US', host, []);
  const first = 'Root › Hill › River · #common-AA';
  const second = 'Root › Hill › River · #common-AB';
  expect(entries.find((item) => item.draftId === 'common-AB')).toMatchObject({
    label: second,
    definition: { name: { und: 'River' } },
  });
  const detail = await client.participantDetail(sessionId, null);
  expect(detail.languages.find((item) => item.id === 'common-AB')).toMatchObject({
    label: 'Root › Hill › River · #common-AB',
    aliases: expect.arrayContaining(['Valley']),
  });
  const references = await client.searchCustomReferences(sessionId, {
    definitionId: field.id,
    query: 'aＢc%',
    offset: 0,
    selected: [{ targetType: 'language', targetId: 'common-AB' }],
  });
  expect(references.entries.map((row) => row.label['en-US'])).toEqual([first, second]);
  expect(references.selected[0]?.label['en-US']).toBe(second);
  const [removal] = await client.getLanguageRemoval(sessionId, ['dialect']);
  expect(removal?.uses.filter((row) => row.kind === 'child').map((row) => row.name)).toEqual([
    first,
    second,
  ]);
});

it('selects multiple existing project languages and distinguishes same-named varieties', async () => {
  const { sessionId, host } = setup();
  const change = vi.fn();
  const ui = (id?: string) => (
    <LocaleProvider locale="en-US">
      <DesktopAssetLanguages
        host={host}
        sessionId={sessionId}
        original={[]}
        rows={id ? [{ languageId: id, orthographyId: null }] : []}
        change={change}
        disabled={false}
      />
    </LocaleProvider>
  );
  const view = render(ui());
  const open = await screen.findByRole('button', { name: 'Select project languages' });
  await waitFor(() => expect(open).toBeEnabled());
  fireEvent.click(open);
  const checkbox = (name: RegExp) => screen.getByRole('checkbox', { name });
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  expect(screen.getAllByRole('checkbox', { name: /Root › Hill › River/ })).toHaveLength(2);
  fireEvent.click(checkbox(/common-AA/));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(open);
  expect(checkbox(/common-AA/)).not.toBeChecked();
  fireEvent.click(checkbox(/common-AB/));
  fireEvent.click(checkbox(/^Root › Hill$/));
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(change).toHaveBeenCalledTimes(1);
  expect(change).toHaveBeenCalledWith(
    expect.arrayContaining([
      { languageId: 'common-AB', orthographyId: null },
      { languageId: 'dialect', orthographyId: null },
    ]),
  );
  view.rerender(ui('common-AB'));
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.getByText('River')).toBeVisible();
  expect(screen.queryByText(/River · #common-AB/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Remove · River' })).toBeEnabled();
  expect(screen.queryByRole('combobox')).toBeNull();
  fireEvent.click(open);
  expect(checkbox(/common-AB/)).toBeChecked();
});

it('uses codes before ID hints, preserves parent distinctions and terminates on damaged chains', () => {
  const paths = languagePaths([
    { id: 'A', label: 'Root', iso6393: 'aaa', glottocode: 'abcd1234' },
    { id: 'B', label: 'Root', iso6393: 'aaa', glottocode: 'abcd1235' },
    { id: 'C', parentId: 'B', label: 'Child / IPA' },
    { id: 'D', parentId: 'D', label: 'Loop' },
  ]);
  expect(paths.get('C')?.path).toBe('Root · aaa · abcd1235 › Child / IPA');
  expect(paths.get('D')?.path).toBe('Loop');
});

it('keeps generated code suffixes distinct from user-entered names', () => {
  const paths = languagePaths([
    { id: 'x', label: 'River', iso6393: 'abc' },
    { id: 'y', label: 'River', iso6393: 'def' },
    { id: 'z', label: 'River · abc' },
  ]);
  expect(new Set([...paths.values()].map((node) => node.path)).size).toBe(3);
});

it('hides document schemes and preserves hidden bindings during multi-selection and re-selection', async () => {
  const { sessionId, host } = setup();
  const original = [
    { languageId: 'common-AA', orthographyId: 'existing' },
    { languageId: 'root', orthographyId: 'root-scheme' },
  ];
  const change = vi.fn();
  const ui = (rows: typeof original) => (
    <LocaleProvider locale="en-US">
      <DesktopAssetLanguages
        host={host}
        sessionId={sessionId}
        original={original}
        rows={rows}
        change={change}
        disabled={false}
      />
    </LocaleProvider>
  );
  const view = render(ui(original));
  const remove = await screen.findByRole('button', { name: 'Remove · River' });
  expect(screen.queryByRole('combobox')).toBeNull();
  fireEvent.click(remove);
  expect(change).toHaveBeenCalledWith([original[1]]);
  view.rerender(ui(original.slice(1)));
  fireEvent.click(screen.getByRole('button', { name: 'Select project languages' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /common-AA/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /common-AB/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(change).toHaveBeenLastCalledWith([
    original[1],
    original[0],
    { languageId: 'common-AB', orthographyId: null },
  ]);
});
