// @vitest-environment jsdom
import { afterEach, beforeAll, it, expect } from 'vitest';
import { act, cleanup, render, fireEvent, screen, waitFor } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { DesktopOperationHistoryPanel } from './DesktopOperationHistoryPanel';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import type { DesktopReadHost } from '../desktop/projectReadHost';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
const project = 'project/p',
  other = 'manuscript/b';
const book = {
  scopeId: project,
  sessionId: 's',
  epoch: 2,
  current: 'b',
  scopes: [
    { scopeId: project, title: { und: 'Fieldwork' } },
    { scopeId: other, title: { und: 'Clip' } },
  ],
  revisions: { [project]: 7, [other]: 3 },
  rows: [
    { frameId: 'a', kind: 'projectAsset', scopeIds: [project, other] },
    { frameId: 'b', kind: 'metadata', scopeIds: [project] },
  ],
};
function show(desktopCall: DesktopReadHost['desktopCall']) {
  render(
    <LocaleProvider locale="en-US">
      <DesktopOperationHistoryPanel
        host={{ projectReadEnabled: true, desktopCall } as DesktopReadHost}
        sessionId="s"
        scopeId={project}
        onClose={() => {}}
      />
    </LocaleProvider>,
  );
}
const press = async (name: RegExp) => fireEvent.click(await screen.findByRole('button', { name }));
it('only applies the safe prefix after a separate decision and excludes unrelated revisions', async () => {
  let current = 'b';
  const writes: unknown[] = [];
  show(async (_s, method, input) => {
    if (method === 'history.readSummary') return { ...book, current };
    if (method !== 'history.jump') throw new Error(method);
    writes.push(input);
    if (writes.length === 1)
      return {
        status: 'blocked',
        reason: 'shared',
        scopeId: other,
        frameId: 'a',
        safeSteps: 1,
        safeTarget: { kind: 'after', frameId: 'a' },
      };
    current = 'a';
    return { status: 'committed' };
  });
  const start = await screen.findByRole('button', { name: /Start of available/ });
  const currentRow = screen.getByRole('button', { name: /Current/ });
  const shared = screen.getByRole('button', { name: /Edit project material/ });
  expect(currentRow.nextElementSibling).toBe(shared);
  expect(shared.nextElementSibling).toBe(start);
  fireEvent.keyDown(currentRow, { key: 'ArrowDown' });
  expect(shared).toHaveFocus();
  expect(screen.getByText('Undo 1 step')).toBeVisible();
  fireEvent.pointerEnter(start);
  expect(screen.getByText('Undo 2 steps')).toBeVisible();
  fireEvent.pointerLeave(start);
  expect(screen.getByText('Undo 1 step')).toBeVisible();
  fireEvent.keyDown(shared, { key: 'ArrowUp' });
  expect(currentRow).toHaveFocus();
  await press(/Start of available/);
  await press(/Cancel/);
  expect(writes).toEqual([]);
  await press(/Start of available/);
  await press(/^Undo 2/);
  await screen.findByText(/Other edits in Manuscript · Clip/);
  expect(current).toBe('b');
  await press(/Jump to before/);
  const restored = await screen.findByRole('button', { name: /Edit project material.*Current/ });
  expect(restored.previousElementSibling).toHaveTextContent('Can redo');
  expect(restored.nextElementSibling).toHaveTextContent('Start of available');
  expect(writes).toHaveLength(2);
  expect(writes[0]).toMatchObject({ revisions: book.revisions });
  expect(writes[1]).toMatchObject({ target: { kind: 'after', frameId: 'a' } });
  expect((writes[1] as { revisions: unknown }).revisions).toEqual({ [project]: 7 });
});
it('checks the original receipt on an unknown outcome and retries only reads after a refresh fault', async () => {
  let committed = false,
    inspect = false,
    failRead = true;
  const writes: unknown[] = [];
  let receipt: unknown;
  show(async (_s, method, input) => {
    if (method === 'history.readSummary') {
      if (committed && failRead) {
        failRead = false;
        throw new Error('read failed');
      }
      return { ...book, current: committed ? 'a' : 'b' };
    }
    if (method === 'history.jump') {
      committed = true;
      writes.push(input);
      throw new Error('lost');
    }
    if (method === 'units.inspectEdit' && inspect) {
      receipt = input;
      return { status: 'committed' };
    }
    throw new Error('unreachable');
  });
  await press(/Edit project material/);
  await screen.findByText(/outcome is unknown/);
  await act(async () => {
    await emitDesktopDomainEvent({ type: 'project.contentsChanged', sessionId: 's' });
  });
  expect(screen.getByRole('button', { name: 'Check result' })).toHaveFocus();
  inspect = true;
  await press(/Check result/);
  await screen.findByText(/out of date/);
  await press(/Reload/);
  await screen.findByRole('button', { name: /Edit project material.*Current/ });
  expect(writes).toHaveLength(1);
  const { operationId, ...payload } = writes[0] as Record<string, unknown>;
  expect(receipt).toEqual({ kind: 'historyJump', operationId, payload });
});

it('keeps the current step read-only and explains an interrupted empty scope without a title', async () => {
  const calls: string[] = [];
  show(async (_session, method, args) => {
    calls.push(method);
    if (method !== 'history.readSummary') throw new Error(method);
    if ((args as { scopeId: string }).scopeId === project) return book;
    return {
      ...book,
      scopeId: other,
      scopes: [{ scopeId: other, title: {}, deleted: true }],
      current: null,
      rows: [],
      interruption: { method: 'notes.update', scopes: [other], revision: 3 },
    };
  });
  await press(/Current/);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: other } });
  expect(await screen.findByText(/A note changed/)).toHaveTextContent('Manuscript · b (deleted)');
  expect(screen.queryByText(/No edits to undo/)).toBeNull();
  expect(calls).toEqual(['history.readSummary', 'history.readSummary']);
});

it('keeps the same list mounted across a jump, masks stale identities and focuses the result', async () => {
  let finish!: () => void;
  let reads = 0;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const people = {
    action: 'edit',
    areas: ['basic', 'languages'],
    proof: 'import',
    identities: [{ alias: 'Brook', code: 'P03' }],
    segments: [],
    segmentCount: 0,
  };
  show(async (_session, method) => {
    if (method === 'history.jump') return { status: 'committed' };
    if (method !== 'history.readSummary') throw new Error(method);
    const first = ++reads === 1;
    if (!first) await pending;
    return {
      ...book,
      current: first ? 'b' : null,
      rows: [
        {
          frameId: 'b',
          kind: 'participant',
          scopeIds: [project],
          people: first ? people : { ...people, identities: [{ code: 'P03' }] },
        },
      ],
    };
  });
  const original = await screen.findByRole('button', { name: /Brook P03/ });
  expect(original).toHaveTextContent(/basic information and language experience/i);
  expect(original).toHaveTextContent(/original/i);
  const start = screen.getByRole('button', { name: /Start of available/ });
  fireEvent.click(start);
  await screen.findByText(/Updating history/);
  expect(start).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('Brook');
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  finish();
  expect(await screen.findByRole('button', { name: /Start of available.*Current/ })).toBe(start);
  expect(start).toHaveFocus();
  expect(original).toHaveTextContent('P03');
  expect(original).toHaveTextContent('Can redo');
  expect(document.body).not.toHaveTextContent('Brook');
});

it('formats one row per assignment, including batches, without changing history on navigation', async () => {
  const base = { identities: [], areas: [], segmentCount: 1, segments: [1] };
  show(async (_session, method) => {
    if (method !== 'history.readSummary') throw new Error(method);
    return {
      ...book,
      rows: [
        {
          frameId: 'a',
          kind: 'assign',
          scopeIds: [project],
          people: {
            ...base,
            action: 'assignSpeaker',
            identities: [{ alias: 'Li', code: 'P03' }],
            segments: [1, 2],
            segmentCount: 2,
          },
        },
        {
          frameId: 'b',
          kind: 'assign',
          scopeIds: [project],
          people: { ...base, action: 'clearSpeaker' },
        },
      ],
    };
  });
  const active = await screen.findByRole('button', { name: /Clear speaker · Segment 1.*Current/ });
  const batch = screen.getByRole('button', { name: /Assign speaker · Li P03.*Segments 1 and 2/ });
  fireEvent.keyDown(active, { key: 'ArrowDown' });
  expect(batch).toHaveFocus();
  expect(active).toHaveAttribute('aria-current', 'step');
  fireEvent.keyDown(batch, { key: 'Home' });
  expect(active).toHaveFocus();
});

it('focuses cancel on each confirmation and only offers discard for an unusable top step', async () => {
  show(async (_s, method) => {
    if (method === 'history.readSummary') return book;
    if (method === 'history.jump')
      return { status: 'blocked', reason: 'stale', frameId: 'b', safeSteps: 0, safeTarget: null };
    throw Error(method);
  });
  await press(/Edit project material/);
  const cancel = await screen.findByRole('button', { name: 'Cancel' });
  expect(cancel).toHaveFocus();
  const discard = screen.getByRole('button', { name: 'Discard step' });
  discard.focus();
  fireEvent.click(discard);
  await screen.findByText(/permanently/);
  expect(cancel).toHaveFocus();
  fireEvent.keyDown(cancel, { key: 'Escape' });
  expect(await screen.findByRole('button', { name: /Current/ })).toHaveFocus();
});

it('disables the scope until a matching summary arrives and recovers without a write', async () => {
  const calls: string[] = [];
  show(async (_session, method) => {
    calls.push(method);
    if (calls.length === 1)
      return { ...book, sessionId: 'old', rows: [{ ...book.rows[0], material: 'Stale' }] };
    return book;
  });
  expect(screen.getByRole('combobox')).toBeDisabled();
  const reload = await screen.findByRole('button', { name: 'Reload' });
  expect(screen.getByRole('combobox')).toBeDisabled();
  await waitFor(() => expect(reload).toHaveFocus());
  expect(document.body).not.toHaveTextContent('Stale');
  fireEvent.click(reload);
  expect(await screen.findByRole('button', { name: /Current/ })).toHaveFocus();
  expect(screen.getByRole('combobox')).toBeEnabled();
  expect(calls).toEqual(['history.readSummary', 'history.readSummary']);
});

it('explains why a linked proof blocks the whole save without offering discard', async () => {
  show(async (_session, method) => {
    if (method === 'history.readSummary') return book;
    if (method === 'history.jump')
      return {
        status: 'blocked',
        reason: 'proofReferenced',
        frameId: 'b',
        safeSteps: 0,
        safeTarget: null,
      };
    throw Error(method);
  });
  await press(/Edit project material/);
  await screen.findByText('Unable to undo this save');
  expect(screen.getByText(/Another item uses the original/)).toHaveTextContent(/unchanged/);
  expect(screen.queryByRole('button', { name: /Discard/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
});

it('drops stale names and pending confirmations on same-session changes only', async () => {
  let reads = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  show(async (_s, method) => {
    if (method !== 'history.readSummary') throw Error(method);
    const first = ++reads === 1;
    if (!first) await gate;
    const people = {
      action: 'edit',
      areas: [],
      segments: [],
      segmentCount: 0,
      identities: [first ? { alias: 'Brook', code: 'P01' } : { code: 'P01' }],
    };
    return {
      ...book,
      rows: [book.rows[0], { frameId: 'b', kind: 'participant', scopeIds: [project], people }],
    };
  });
  await press(/Start of available/);
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  const changed = (sessionId: string) =>
    act(async () => {
      await emitDesktopDomainEvent({ type: 'project.contentsChanged', sessionId });
    });
  await changed('other');
  expect(document.body).toHaveTextContent('Brook');
  await changed('s');
  expect(document.body).not.toHaveTextContent('Brook');
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  release();
  expect(await screen.findByRole('button', { name: /P01.*Current/ })).toHaveFocus();
  expect(reads).toBe(2);
});
