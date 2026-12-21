// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { initialDraft, previewBatch, type Options } from './fieldworkBatchDraft';
import { FieldworkBatchFields } from './FieldworkBatchFields';
import type { BatchRead } from '../app/desktopProjectReadPageAccess';
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
function fixture() {
  const options: Options = {
    people: new Map([
      ['p', 'River'],
      ['q', 'Lee'],
    ]),
    roles: new Map([['r', 'Translator']]),
    genres: new Map([['g', 'Story']]),
    keywords: new Map(),
    languages: new Map([['l', 'English']]),
  };
  const data: BatchRead = {
    kind: 'asset',
    projectId: 'project',
    termRevisions: { r: 0, g: 1 },
    targets: ['a', 'b'].map((id) => ({
      id,
      expectedGeneration: 1,
      expectedRevision: 2,
      relations: { people: [{ personId: 'p', roles: ['r'] }], genres: [], keywords: [] },
      languages: id === 'a' ? [{ languageId: 'l', orthographyId: 'existing' }] : [],
      capture:
        id === 'a'
          ? { id: 'capture', locationText: null, coordinates: null, capturePeriod: null }
          : null,
    })),
  };
  return { data, options, draft: initialDraft() };
}
it('counts only actual changes and omits kept fields and their term revisions', () => {
  const { draft, data, options } = fixture();
  draft.actions = { people: 'add', languages: 'add', genres: 'keep' };
  draft.people = ['p'];
  draft.languages = ['l'];
  draft.genres = ['g'];
  const preview = previewBatch(data, draft, options);
  expect(preview.changes).toEqual([{ id: 'b', removed: [], fields: ['languages'] }]);
  expect(preview.input?.termRevisions).toEqual({});
  expect(preview.input?.patch).not.toHaveProperty('genres');
});
it('describes removed roles per target and never accepts an empty replacement', () => {
  const { draft, data, options } = fixture();
  draft.actions.people = 'replace';
  expect(previewBatch(data, draft, options).error).toBe('incomplete');
  draft.people = ['p', 'q'];
  expect(previewBatch(data, draft, options).changes.map((c) => c.removed)).toEqual([
    ['River · Translator'],
    ['River · Translator'],
  ]);
  draft.roles.set('p', ['r']);
  expect(previewBatch(data, draft, options).changes[0]?.removed).toEqual([]);
});
it('locates reversed dates and sends explicit clears only', () => {
  const { data, options, draft } = fixture();
  draft.actions = { startDate: 'set', endDate: 'set', coordinates: 'clear' };
  draft.startDate = '2026';
  draft.endDate = '2024';
  expect(previewBatch(data, draft, options)).toMatchObject({ error: 'invalid', target: 'a' });
  draft.actions.endDate = 'keep';
  expect(previewBatch(data, draft, options).changes.map((row) => row.fields)).toEqual([
    ['startDate'],
    ['startDate'],
  ]);
  expect(previewBatch(data, draft, options).input?.patch).toEqual({
    capturePeriod: { startDate: { action: 'set', value: { value: '2026', precision: 'year' } } },
    coordinates: { action: 'clear' },
  });
});
it('normalizes absent capture values and lets a user remove vanished choices after reload', () => {
  const props = fixture();
  props.draft.actions = { people: 'add', genres: 'add' };
  props.draft.people = ['p'];
  props.draft.roles.set('p', ['old']);
  props.draft.genres = ['g', 'old'];
  expect(previewBatch(props.data, props.draft, props.options).error).toBe('missing');
  render(
    <LocaleProvider locale="en-US">
      <FieldworkBatchFields
        {...props}
        change={(draft) => {
          props.draft = draft;
        }}
      />
    </LocaleProvider>,
  );
  expect(screen.getAllByText('Multiple values')).toHaveLength(1);
  const missing = screen
    .getAllByRole('checkbox')
    .filter((node) => node.closest('label')?.textContent?.includes('Unavailable'));
  expect(missing).toHaveLength(2);
  fireEvent.click(missing[1]!);
  expect(props.draft.genres).toEqual(['g']);
});
