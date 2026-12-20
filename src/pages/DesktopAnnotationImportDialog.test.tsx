// @vitest-environment jsdom
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { openConfiguredFixture } from '../test/desktopConfiguredFixture';
import { createDefinition, readFieldValue } from '../db/desktop/customFields';
import { createSpeaker } from '../db/desktop/speakers';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { grantExchangePath, resetExchangePathGrants } from '../desktop/exchangePathGrant';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import { DesktopAnnotationImportDialog } from './DesktopAnnotationImportDialog';
import type { DesktopReadHost } from '../desktop/projectReadHost';

const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  resetDesktopSessions();
  forgetOpenProjectSession();
  resetExchangePathGrants();
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
});
function fixture(lost = false, named = false) {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-import-ui-'));
  roots.push(folder);
  const project = openConfiguredFixture(folder);
  const text = createDefinition(project.db, {
    targetType: 'manuscript',
    name: { und: 'Source note' },
    fieldType: 'text',
    required: true,
  });
  const bool = createDefinition(project.db, {
    targetType: 'manuscript',
    name: { und: 'Checked' },
    fieldType: 'boolean',
    required: true,
  });
  const num = createDefinition(project.db, {
    targetType: 'layer',
    name: { und: 'Rank' },
    fieldType: 'number',
    required: true,
    minValue: 0,
  });
  const ref = createDefinition(project.db, {
    targetType: 'manuscript',
    name: { und: 'Speaker' },
    fieldType: 'ref',
    required: true,
    targetTypes: ['speaker'],
    cardinality: 'one',
  });
  const speaker = createSpeaker(project.db, { name: 'Field speaker' });
  project.close();
  writeFileSync(join(folder, 'source.wav'), Buffer.from('synthetic-chain'));
  const file = join(folder, 'source.flextext');
  writeFileSync(
    file,
    `<document><interlinear-text><paragraphs><paragraph><phrases><phrase ${named ? 'speaker="Field speaker"' : ''} begin-time-offset="0" end-time-offset="1000"><item type="txt" lang="und">kept sentence</item></phrase></phrases></paragraph></paragraphs></interlinear-text></document>`,
  );
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  let drop = lost;
  let cancelSelection = true;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    chooseImportFile: async () =>
      cancelSelection
        ? { cancelled: true }
        : { grantId: grantExchangePath(sessionId, file, 'import'), fileName: 'source.flextext' },
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (id, method, input) => {
      const result = await callDesktopSession(id, method, input);
      if (drop && (method === 'exchange.importFile' || method === 'units.inspectEdit'))
        throw new Error('lost reply');
      return result;
    },
  };
  const picked = {
    grantId: grantExchangePath(sessionId, file, 'import'),
    fileName: 'source.flextext',
  };
  const close = vi.fn(),
    refreshed = vi.fn(async () => undefined);
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={query}>
        <LocaleProvider locale="en-US">
          <ToastProvider>
            <DesktopAnnotationImportDialog
              host={host}
              sessionId={sessionId}
              picked={picked}
              onImported={refreshed}
              onClose={close}
            />
          </ToastProvider>
        </LocaleProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return {
    folder,
    selectAgain: () => {
      cancelSelection = false;
    },
    sessionId,
    text,
    bool,
    num,
    ref,
    speaker,
    close,
    refreshed,
    allow: () => {
      drop = false;
    },
  };
}
async function fill() {
  fireEvent.change(await screen.findByLabelText('Source note (required)'), {
    target: { value: 'Observed' },
  });
  fireEvent.change(screen.getByLabelText('Checked (required)'), { target: { value: 'false' } });
  fireEvent.change(screen.getByLabelText('Rank (required)'), { target: { value: '0' } });
  fireEvent.click(screen.getByLabelText('Speaker (required)'));
  const picker = await screen.findByRole('dialog', { name: 'Choose related objects' });
  fireEvent.click(await within(picker).findByRole('radio', { name: /Field speaker/ }));
  await waitFor(() =>
    expect(
      (within(picker).getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(within(picker).getByRole('button', { name: 'Apply' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Choose related objects' })).toBeNull(),
  );
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByLabelText('Speaker (required)')),
  );
}
it('validates required dynamic fields, imports once, and keeps false/zero/reference values after reopen', async () => {
  const f = fixture();
  await screen.findByLabelText('Source note (required)');
  fireEvent.click(screen.getByRole('button', { name: 'Import file' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Source note (required)').getAttribute('aria-invalid')).toBe(
      'true',
    ),
  );
  expect(requireDesktopSession(f.sessionId).db.prepare('SELECT id FROM manuscripts').all()).toEqual(
    [],
  );
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Import file' }));
  await waitFor(() => expect(f.close).toHaveBeenCalledTimes(1));
  expect(f.refreshed).toHaveBeenCalledTimes(1);
  resetDesktopSessions();
  const reopened = openConfiguredFixture(f.folder);
  const manuscript = reopened.db.prepare('SELECT id FROM manuscripts').get() as { id: string };
  const layer = reopened.db.prepare('SELECT id,language_id FROM layers').get() as {
    id: string;
    language_id: string;
  };
  expect(layer.language_id).toBe('synthetic-fixture-language');
  expect(readFieldValue(reopened.db, f.text.id, 'manuscript', manuscript.id)).toBe('Observed');
  expect(readFieldValue(reopened.db, f.bool.id, 'manuscript', manuscript.id)).toBe(false);
  expect(readFieldValue(reopened.db, f.num.id, 'layer', layer.id)).toBe(0);
  expect(readFieldValue(reopened.db, f.ref.id, 'manuscript', manuscript.id)).toEqual({
    targetType: 'speaker',
    targetId: f.speaker.id,
  });
  reopened.close();
});
it('checks the original receipt after a lost response without duplicating the imported manuscript', async () => {
  const f = fixture(true);
  const before = readFileSync(join(f.folder, 'source.flextext'));
  await fill();
  fireEvent.click(screen.getByRole('button', { name: 'Import file' }));
  await screen.findByRole('button', { name: 'Check save result' });
  expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
  f.allow();
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: 'Check save result' }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Check save result' }));
  await waitFor(() => expect(f.close).toHaveBeenCalledTimes(1));
  expect(
    requireDesktopSession(f.sessionId).db.prepare('SELECT id FROM manuscripts').all(),
  ).toHaveLength(1);
  expect(readFileSync(join(f.folder, 'source.flextext')).equals(before)).toBe(true);
});

it('keeps entered values when a failed import reselect is cancelled, then uses a fresh grant', async () => {
  const f = fixture();
  await screen.findByLabelText('Source note (required)');
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByLabelText('Transcript name (required)')),
  );
  await fill();
  rmSync(join(f.folder, 'source.wav'));
  fireEvent.click(screen.getByRole('button', { name: 'Import file' }));
  const reselect = await screen.findByRole('button', { name: 'Select source file again…' });
  await waitFor(() => expect((reselect as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(reselect);
  await waitFor(() => expect((reselect as HTMLButtonElement).disabled).toBe(false));
  expect((screen.getByLabelText('Source note (required)') as HTMLInputElement).value).toBe(
    'Observed',
  );
  expect((screen.getByLabelText('Checked (required)') as HTMLSelectElement).value).toBe('false');
  f.selectAgain();
  writeFileSync(join(f.folder, 'source.wav'), Buffer.from('synthetic-chain'));
  fireEvent.click(reselect);
  const submit = screen.getByRole('button', { name: 'Import file' });
  await waitFor(() => expect((submit as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(submit);
  await waitFor(() => expect(f.close).toHaveBeenCalledTimes(1));
  expect(
    requireDesktopSession(f.sessionId).db.prepare('SELECT id FROM manuscripts').all(),
  ).toHaveLength(1);
});
it('cancels a fresh import without a database write or deleting the source', async () => {
  const f = fixture();
  await screen.findByLabelText('Source note (required)');
  const before = readFileSync(join(f.folder, 'project.sqlite'));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(f.close).toHaveBeenCalledTimes(1));
  expect(readFileSync(join(f.folder, 'project.sqlite')).equals(before)).toBe(true);
  expect(requireDesktopSession(f.sessionId).db.prepare('SELECT id FROM manuscripts').all()).toEqual(
    [],
  );
  expect(readFileSync(join(f.folder, 'source.flextext')).length).toBeGreaterThan(0);
});

it('requires an explicit choice for a named source before reusing its selected profile ID', async () => {
  const f = fixture(false, true);
  await fill();
  const selector = screen.getByRole('combobox', { name: /Field speaker/ });
  fireEvent.click(screen.getByRole('button', { name: 'Import file' }));
  await waitFor(() => expect(selector.getAttribute('aria-invalid')).toBe('true'));
  const db = requireDesktopSession(f.sessionId).db;
  expect(db.prepare('SELECT id FROM manuscripts').all()).toEqual([]);
  fireEvent.change(selector, { target: { value: 'id:' + f.speaker.id } });
  fireEvent.click(screen.getByRole('button', { name: 'Import file' }));
  await waitFor(() => expect(f.close).toHaveBeenCalledTimes(1));
  resetDesktopSessions();
  const project = openConfiguredFixture(f.folder);
  try {
    expect(project.db.prepare('SELECT speaker_id FROM units').all()).toEqual([
      { speaker_id: f.speaker.id },
    ]);
    expect(project.db.prepare('SELECT id FROM speakers').all()).toEqual([{ id: f.speaker.id }]);
  } finally {
    project.close();
  }
});
