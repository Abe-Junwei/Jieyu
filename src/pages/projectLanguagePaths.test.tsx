// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
  const members = newLanguages.map((row) => ({ languageId: row.draftId }));
  createConfiguredProject(db, {
    operationId: 'create',
    projectId: 'project',
    authorizedTarget: folder,
    title: { und: 'Choices' },
    newLanguages,
    objectLanguages: members,
    workingLanguages: members,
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
  const first = 'Root > Hill > River · #common-AA';
  const second = 'Root > Hill > River · #common-AB';
  expect(entries.find((item) => item.draftId === 'common-AB')).toMatchObject({
    label: second,
    definition: { name: { und: 'River' } },
  });
  const detail = await client.participantDetail(sessionId, null);
  expect(detail.languages.find((item) => item.id === 'common-AB')).toMatchObject({
    label: 'Root > Hill > River · #common-AB',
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

it.each(['audio', 'video'])(
  'selects multiple existing project languages for %s and distinguishes same-named varieties',
  async (kind) => {
    const { sessionId, host } = setup();
    const change = vi.fn();
    const ui = (id?: string) => (
      <LocaleProvider locale="en-US">
        <DesktopAssetLanguages
          host={host}
          sessionId={sessionId}
          assetId={kind}
          rows={id ? [{ languageId: id, orthographyId: null }] : []}
          pending={null}
          confirm={vi.fn()}
          change={change}
          disabled={false}
        />
      </LocaleProvider>
    );
    const view = render(ui());
    const open = await screen.findByRole('button', { name: 'Select project languages' });
    fireEvent.click(open);
    const checkbox = (name: RegExp) => screen.getByRole('checkbox', { name });
    expect(screen.getByRole('button', { name: 'Add selected (0)' })).toBeDisabled();
    expect(screen.getAllByRole('checkbox', { name: /Root > Hill > River/ })).toHaveLength(2);
    fireEvent.click(checkbox(/common-AA/));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(open);
    expect(checkbox(/common-AA/)).not.toBeChecked();
    fireEvent.click(checkbox(/common-AB/));
    fireEvent.click(checkbox(/^Root > Hill$/));
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Add selected (2)' }));
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith(
      expect.arrayContaining([
        { languageId: 'common-AB', orthographyId: null },
        { languageId: 'dialect', orthographyId: null },
      ]),
    );
    view.rerender(ui('common-AB'));
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('combobox', { name: /River · #common-AB/ })).toHaveValue('common-AB');
    expect(
      screen.getByRole('button', { name: /Remove · Root > Hill > River · #common-AB/ }),
    ).toBeEnabled();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    fireEvent.click(open);
    expect(screen.queryByRole('checkbox', { name: /common-AB/ })).toBeNull();
  },
);

it('uses codes before ID hints, preserves parent distinctions and terminates on damaged chains', () => {
  const paths = languagePaths([
    { id: 'A', label: 'Root', iso6393: 'aaa', glottocode: 'abcd1234' },
    { id: 'B', label: 'Root', iso6393: 'aaa', glottocode: 'abcd1235' },
    { id: 'C', parentId: 'B', label: 'Child / IPA' },
    { id: 'D', parentId: 'D', label: 'Loop' },
  ]);
  expect(paths.get('C')?.path).toBe('Root · aaa · abcd1235 > Child / IPA');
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

it('scopes document schemes to language IDs and preserves the other binding through cancel and confirm', async () => {
  const { sessionId, host } = setup();
  const documentHost: DesktopReadHost = {
    ...host,
    desktopCall: async (id, method, input) =>
      method === 'assets.inspect'
        ? { previewKind: null, kind: 'document', mimeType: 'text/plain' }
        : callDesktopSession(id, method, input),
  };
  const scheme = (languageId: string) =>
    (
      callDesktopSession(sessionId, 'orthographies.create', {
        languageId,
        name: { und: 'Practical' },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      }) as { id: string }
    ).id;
  const a = scheme('common-AA'),
    b = scheme('common-AB'),
    root = scheme('root');
  const rows = [
    { languageId: 'common-AA', orthographyId: a },
    { languageId: 'root', orthographyId: root },
  ];
  const change = vi.fn(),
    confirm = vi.fn();
  const ui = (pending: { from: string; to: string } | null) => (
    <LocaleProvider locale="en-US">
      <DesktopAssetLanguages
        host={documentHost}
        sessionId={sessionId}
        assetId="document"
        rows={rows}
        pending={pending}
        confirm={confirm}
        change={change}
        disabled={false}
      />
    </LocaleProvider>
  );
  const view = render(ui(null));
  const language = await screen.findByRole('combobox', { name: /Select language .*#common-AA/ });
  const spelling = screen.getByRole('combobox', { name: /Orthographies .*#common-AA/ });
  expect(spelling).toHaveValue(a);
  expect(Array.from((spelling as HTMLSelectElement).options, (o) => o.value)).toEqual(['', a]);
  expect(a).not.toEqual(b);
  const pending = { from: 'common-AA', to: 'common-AB' };
  const switchLanguage = () => {
    fireEvent.change(language, { target: { value: pending.to } });
    expect(confirm).toHaveBeenLastCalledWith(pending);
    view.rerender(ui(pending));
    expect(screen.getByRole('alert')).toHaveTextContent(/common-AA.*common-AB/);
  };
  switchLanguage();
  fireEvent.click(screen.getByRole('button', { name: 'Keep original language' }));
  expect(confirm).toHaveBeenLastCalledWith(null);
  expect(change).not.toHaveBeenCalled();
  view.rerender(ui(null));
  expect(spelling).toHaveValue(a);
  switchLanguage();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm change' }));
  expect(change).toHaveBeenCalledWith([{ languageId: 'common-AB', orthographyId: null }, rows[1]]);
  expect(confirm).toHaveBeenLastCalledWith(null);
});
