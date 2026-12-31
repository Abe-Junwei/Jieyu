// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { batchFailure, initialDraft, previewBatch, type Options } from './fieldworkBatchDraft';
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
    languagePaths: new Map([['l', { path: 'English' }]]),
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
  expect(preview.changes).toMatchObject([{ id: 'b', fields: ['languages'] }]);
  expect(preview.input?.termRevisions).toEqual({});
  expect(preview.input?.patch).not.toHaveProperty('genres');
});
it('computes the final roster per target and never accepts an empty replacement', () => {
  const { draft, data, options } = fixture();
  draft.actions.people = 'replace';
  expect(previewBatch(data, draft, options)).toMatchObject({
    field: 'people',
    error: 'incomplete',
  });
  draft.people = ['p', 'q'];
  for (const change of previewBatch(data, draft, options).changes) {
    expect(change.after.relations.people).toEqual([
      { personId: 'p', roles: [] },
      { personId: 'q', roles: [] },
    ]);
  }
  draft.people = ['q'];
  expect(previewBatch(data, draft, options).changes[0]?.after.relations.people).toEqual([
    { personId: 'q', roles: [] },
  ]);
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

it('compares the IDs of identically rendered keyword collections', () => {
  const props = fixture();
  const { options, draft, data } = props;
  options.keywords = new Map([
    ['a', 'North'],
    ['b', 'South'],
    ['c', 'North · South'],
  ]);
  data.targets[0]!.relations.keywords = ['a', 'b'];
  data.targets[1]!.relations.keywords = ['c'];
  data.termRevisions.c = 0;
  draft.actions.keywords = 'replace';
  draft.keywords = ['c'];
  render(
    <LocaleProvider locale="en-US">
      <FieldworkBatchFields {...props} change={() => {}} />
    </LocaleProvider>,
  );
  expect(screen.getAllByText('Multiple values')).toHaveLength(2);
  expect(previewBatch(data, draft, options).changes).toMatchObject([
    { id: 'a', fields: ['keywords'] },
  ]);
});
it.each([3, 9])('lists all %i languages without a search box', (count) => {
  const props = fixture();
  props.draft.actions.languages = 'add';
  for (let i = 1; i < count; i++) props.options.languages.set(String(i), 'Hill > ' + i);
  render(
    <LocaleProvider locale="en-US">
      <FieldworkBatchFields {...props} change={() => {}} />
    </LocaleProvider>,
  );
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getAllByRole('checkbox')).toHaveLength(count);
  expect(screen.getByText('Hill > 1')).toBeVisible();
});
it('reads exact IDs and fields across the IPC error wrapper', () => {
  const error = new Error(
    'Error invoking remote method: BatchError: ' +
      JSON.stringify({
        code: 'INVALID_PATCH',
        fieldPath: 'patch.capturePeriod.endDate',
        target: { kind: 'asset', id: 'abc' },
      }),
  );
  expect(batchFailure(error, 'asset')).toEqual({ target: 'abc', field: 'endDate' });
  expect(batchFailure(new Error('asset abc failed'), 'asset')).toEqual({});
});
it.each([
  ['2020', '2023-02-29', 'endDate'],
  ['2023-02-29', '2025', 'startDate'],
  ['2025', '2020', 'endDate'],
  ['2025', '', 'startDate'],
  ['', '2018', 'endDate'],
])('locates invalid or reversed %s to %s', (startDate, endDate, field) => {
  const { data, draft, options } = fixture();
  data.targets[0]!.capture!.capturePeriod = {
    start: { date: { precision: 'year', value: '2019' }, time: null },
    end: { date: { precision: 'year', value: '2023' }, time: null },
    estimated: false,
    timeZone: null,
  };
  draft.actions = { startDate: startDate ? 'set' : 'keep', endDate: endDate ? 'set' : 'keep' };
  draft.startDate = startDate;
  draft.endDate = endDate;
  expect(previewBatch(data, draft, options)).toMatchObject({
    error: 'invalid',
    field,
    ...(startDate.includes('-') || endDate.includes('-')
      ? { issue: 'invalidDate' }
      : { issue: 'reversed', target: 'a' }),
  });
});

it.each([true, false])(
  'keeps an unavailable language out of choices and hides its UUID (catalog=%s)',
  (known) => {
    const props = fixture();
    const id = '117a073d-07cd-47b9-b148-6e3eb61467ca';
    for (const row of props.data.targets) row.languages = [{ languageId: id, orthographyId: null }];
    props.options.languagePaths = new Map(known ? [[id, { path: 'Hill > East' }]] : []);
    props.draft.actions.languages = 'add';
    props.draft.languages = ['l'];
    render(
      <LocaleProvider locale="en-US">
        <FieldworkBatchFields {...props} change={() => {}} />
      </LocaleProvider>,
    );
    expect(screen.getByTitle(known ? 'Hill > East' : 'Languages not registered')).toBeVisible();
    expect(document.body.innerHTML).not.toContain(id);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(previewBatch(props.data, props.draft, props.options).input?.patch.languages).toEqual({
      action: 'add',
      values: ['l'],
    });
  },
);

it('shows display names for current languages and keeps choice paths', () => {
  const props = fixture();
  for (const row of props.data.targets) row.languages = [{ languageId: 'l', orthographyId: null }];
  props.options.languageNames = new Map([['l', 'Village']]);
  props.draft.actions.languages = 'add';
  render(
    <LocaleProvider locale="en-US">
      <FieldworkBatchFields {...props} change={() => {}} />
    </LocaleProvider>,
  );
  expect(screen.getByTitle('Village')).toBeVisible();
  expect(screen.getByRole('checkbox', { name: 'English' })).toBeVisible();
  expect(screen.queryByRole('checkbox', { name: 'Village' })).toBeNull();
});

it('normalizes batch endpoints, skips kept inputs and validates a zero pair', () => {
  const { data, draft, options } = fixture();
  draft.actions = { startDate: 'set', endDate: 'set', coordinates: 'set' };
  Object.assign(draft, {
    startDate: '2024-2',
    endDate: '2024-2-29',
    latitude: '0',
    longitude: '0',
  });
  const read = () => previewBatch(data, draft, options);
  expect(read().input?.patch).toMatchObject({
    capturePeriod: {
      startDate: { value: { precision: 'month', value: '2024-02' } },
      endDate: { value: { precision: 'day', value: '2024-02-29' } },
    },
    coordinates: { value: { latitude: 0, longitude: 0 } },
  });
  draft.longitude = '181';
  expect(read()).toMatchObject({ issue: 'invalidPair', field: 'coordinates' });
  draft.actions.coordinates = 'keep';
  draft.startDate = '2-29';
  expect(read()).toMatchObject({ issue: 'dateFormat', field: 'startDate' });
  draft.actions.startDate = 'keep';
  expect(read().input).toBeDefined();
});

it.each(['startDate', 'endDate'])(
  'reports a reversed batch range as soon as the calendar sets %s',
  (key) => {
    const { data, options, draft } = fixture();
    draft.actions = { startDate: 'set', endDate: 'set' };
    draft.startDate = '2025';
    draft.endDate = '2026';
    function Form() {
      const [value, set] = useState(draft);
      const preview = previewBatch(data, value, options);
      return (
        <LocaleProvider locale="en-US">
          <FieldworkBatchFields
            data={data}
            options={options}
            draft={value}
            preview={preview}
            targetName="River"
            change={set}
          />
        </LocaleProvider>
      );
    }
    render(<Form />);
    const start = key === 'startDate';
    const open = () =>
      fireEvent.click(
        screen.getByRole('button', { name: start ? 'Select Collection date' : 'Select End date' }),
      );
    const end = screen.getByRole('textbox', { name: 'End date' });
    open();
    fireEvent.click(screen.getByText(start ? '2027' : '2024'));
    expect(end).toHaveAttribute('aria-invalid', 'true');
    expect(end).toHaveAccessibleDescription('River The end cannot precede the start.');
    open();
    fireEvent.click(screen.getByText(start ? '2025' : '2026'));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(end, { target: { value: '2' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(end);
    expect(end).toHaveAttribute('aria-invalid', 'true');
  },
);
