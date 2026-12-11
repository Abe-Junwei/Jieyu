/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  openDesktopSession,
  closeDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { callDesktopFixture } from '../test/desktopLayerFixture';
import { DesktopScopeNote } from './DesktopScopeNote';
const roots: string[] = [];
afterEach(() => {
  cleanup();
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
it('recovers a lost save reply so retrying Save cannot duplicate the project note after reopen', async () => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-scope-note-'));
  roots.push(root);
  const { sessionId } = openDesktopSession(root, [root]);
  let lost = false;
  const desktopCall = async (id: string, method: string, args: unknown) => {
    const result = callDesktopFixture(id, method, args);
    if (method === 'notes.create' && !lost) {
      lost = true;
      throw new Error('lost reply after commit');
    }
    return result;
  };
  render(
    <DesktopScopeNote
      sessionId={sessionId}
      desktopCall={desktopCall}
      scope={{ kind: 'project' }}
      label="Project note"
      saveLabel="Save note"
    />,
  );
  await act(async () => {});
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'keep me' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await act(async () => {});
  cleanup();
  closeDesktopSession(sessionId);
  const reopened = openDesktopSession(root, [root]);
  const notes = callDesktopFixture(reopened.sessionId, 'notes.list', { anchorKind: 'project' });
  expect(notes).toHaveLength(1);
  expect(notes).toMatchObject([{ content: { default: 'keep me' } }]);
});
