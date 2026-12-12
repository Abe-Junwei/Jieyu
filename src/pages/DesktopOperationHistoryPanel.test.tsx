// @vitest-environment jsdom
import { afterEach, beforeAll, it, expect } from 'vitest';
import { cleanup, render, fireEvent, screen } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { DesktopOperationHistoryPanel } from './DesktopOperationHistoryPanel';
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
  await press(/Start of available/);
  await press(/Cancel/);
  expect(writes).toEqual([]);
  await press(/Start of available/);
  await press(/^Undo 2/);
  await screen.findByText(/Other edits in Manuscript · Clip/);
  expect(current).toBe('b');
  await press(/Jump to before/);
  await screen.findByRole('button', { name: /Edit project material.*Current/ });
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
  inspect = true;
  await press(/Check result/);
  await screen.findByText(/out of date/);
  await press(/Reload/);
  await screen.findByRole('button', { name: /Edit project material.*Current/ });
  expect(writes).toHaveLength(1);
  const { operationId, ...payload } = writes[0] as Record<string, unknown>;
  expect(receipt).toEqual({ kind: 'historyJump', operationId, payload });
});
