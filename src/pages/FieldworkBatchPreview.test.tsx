// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { BatchRead } from '../app/desktopProjectReadPageAccess';
import { initialDraft, previewBatch, type Options } from './fieldworkBatchDraft';
import { BatchSummary } from './FieldworkBatchPreview';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
const options: Options = {
  people: new Map([
    ['a', 'Ada · P002'],
    ['q', 'Qing · P001'],
  ]),
  roles: new Map([
    ['r', 'Translator'],
    ['s', 'Speaker'],
  ]),
  genres: new Map(),
  keywords: new Map(),
  languagePaths: new Map([
    ['v', { path: 'Valley' }],
    ['east', { path: 'Valley > East > A' }],
  ]),
  languages: new Map([['east', 'Valley > East > A']]),
};
function fixture() {
  const data: BatchRead = {
    kind: 'asset',
    projectId: 'p',
    termRevisions: { r: 0, s: 0 },
    targets: ['Take', 'Clip'].map((id) => ({
      id,
      expectedGeneration: 1,
      expectedRevision: 1,
      relations: {
        people: [
          { personId: 'a', roles: [] },
          ...(id === 'Clip' ? [{ personId: 'q', roles: ['r'] }] : []),
        ],
        genres: [],
        keywords: [],
      },
      languages: id === 'Clip' ? [{ languageId: 'v', orthographyId: null }] : [],
      capture:
        id === 'Clip'
          ? { id: 'c', locationText: 'Bank', coordinates: null, capturePeriod: null }
          : null,
    })),
  };
  const draft = initialDraft();
  const names = new Map(data.targets.map((row) => [row.id, row.id]));
  const view = () => (
    <LocaleProvider locale="en-US">
      <BatchSummary options={options} names={names} preview={previewBatch(data, draft, options)} />
    </LocaleProvider>
  );
  return { data, draft, view };
}
const table = (name: string) => within(screen.getByRole('table', { name }));
it('shows only final people and their roles for each changed manuscript', () => {
  const { draft, view, data } = fixture();
  data.kind = 'manuscript';
  draft.actions.people = 'replace';
  draft.people = ['q'];
  draft.roles.set('q', ['s']);
  const ui = render(view());
  for (const name of ['Take', 'Clip']) {
    const result = table(name);
    expect(result.getAllByRole('rowheader')).toHaveLength(1);
    expect(result.getByRole('cell')).toHaveTextContent('Qing · P001 · Speaker');
  }
  expect(
    screen.queryByText(/Before|Added|Removed|Remove roles|Remove people|Ada|Translator/),
  ).toBeNull();
  draft.actions.people = 'add';
  draft.roles.set('q', ['r']);
  ui.rerender(view());
  expect(screen.queryByRole('table', { name: 'Clip' })).toBeNull();
  expect(table('Take').getByRole('cell')).toHaveTextContent('Ada · P002');
  expect(table('Take').getByRole('cell')).toHaveTextContent('Qing · P001 · Translator');
  draft.actions.people = 'keep';
  ui.rerender(view());
  expect(screen.queryByRole('table')).toBeNull();
});
it('shows paths, empty cells and explicit clears against each source separately', () => {
  const { draft, view } = fixture();
  draft.actions = { languages: 'add', locationText: 'clear' };
  draft.languages = ['east'];
  render(view());
  expect(table('Take').getAllByRole('rowheader')).toHaveLength(1);
  expect(table('Take').getByRole('cell')).toHaveTextContent('Valley > East > A');
  expect(table('Clip').getAllByRole('cell')[0]).toHaveTextContent('Valley > East > A · Valley');
  expect(screen.queryByText('Bank')).toBeNull();
  expect(table('Clip').getByText('Empty')).toBeVisible();
});
