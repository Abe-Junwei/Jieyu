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
        ? { previewKind: 'audio' }
        : callDesktopSession(id, method, input),
  };
  return { sessionId, host, client: createDesktopClient({ desktopCall: host.desktopCall }), field };
}

it('keeps distinct language identities and long prefixes in metadata, people, references and removal after reopening', async () => {
  const { sessionId, host, client, field } = setup();
  const nodes = await client.listLanguages(sessionId);
  const entries = await metadataCatalog(nodes, [], 'en-US', host, []);
  const first = 'Root / Hill / River · #common-AA';
  const second = 'Root / Hill / River · #common-AB';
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

it('filters by shared search alias once per ID and selects the second same-named audio language with no orthography', async () => {
  const { sessionId, host } = setup();
  const change = vi.fn();
  const ui = (id?: string) => (
    <LocaleProvider locale="en-US">
      <DesktopAssetLanguages
        host={host}
        sessionId={sessionId}
        assetId="audio"
        rows={id ? [{ languageId: id, orthographyId: null }] : []}
        pending={null}
        confirm={vi.fn()}
        change={change}
        disabled={false}
      />
    </LocaleProvider>
  );
  const view = render(ui());
  const search = await screen.findByRole('searchbox');
  expect(screen.getByRole('option', { name: 'Root / Hill' })).toBeEnabled();
  fireEvent.change(search, { target: { value: 'ＶＡＬＬＥＹ' } });
  expect(screen.queryByRole('option', { name: 'Root / Hill' })).toBeNull();
  expect(screen.getAllByRole('option', { name: /Root \/ Hill \/ River/ })).toHaveLength(2);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'common-AB' } });
  expect(change).toHaveBeenCalledWith([{ languageId: 'common-AB', orthographyId: null }]);
  view.rerender(ui('common-AB'));
  fireEvent.change(search, { target: { value: 'No such alias' } });
  expect(screen.getByRole('combobox', { name: /River · #common-AB/ })).toHaveValue('common-AB');
  expect(
    screen.getByRole('button', { name: /Remove · Root \/ Hill \/ River · #common-AB/ }),
  ).toBeEnabled();
  expect(screen.getAllByRole('combobox')).toHaveLength(1);
});

it('uses codes before ID hints, preserves parent distinctions and terminates on damaged chains', () => {
  const paths = languagePaths([
    { id: 'A', label: 'Root', iso6393: 'aaa', glottocode: 'abcd1234' },
    { id: 'B', label: 'Root', iso6393: 'aaa', glottocode: 'abcd1235' },
    { id: 'C', parentId: 'B', label: 'Child' },
    { id: 'D', parentId: 'D', label: 'Loop' },
  ]);
  expect(paths.get('C')?.path).toBe('Root · aaa · abcd1235 / Child');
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
