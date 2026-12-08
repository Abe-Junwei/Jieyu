// @vitest-environment jsdom
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, afterEach, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { openProject } from '../db/desktop/openProject';
import { createConfiguredProject, createConfiguredManuscript } from '../db/desktop/projectCreation';
import { createDefinition, readFieldValue } from '../db/desktop/customFields';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  openDesktopSession,
  resetDesktopSessions,
  requireDesktopSession,
} from '../db/desktop/projectSession';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import { useState } from 'react';
import { useDesktopLayerCreation } from './useDesktopLayerCreation';
import type { DesktopReadHost } from '../desktop/projectReadHost';
const roots: string[] = [];
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  resetDesktopSessions();
  forgetOpenProjectSession();
  delete (globalThis as { jieyuDesktop?: DesktopReadHost }).jieyuDesktop;
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
});
function setup(multiple = false, lost = false, inspect: 'lost' | 'conflict' = 'lost') {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-layer-gate-'));
  roots.push(folder);
  const project = openProject(folder);
  const members = (multiple ? ['a', 'b'] : ['a']).map((languageId) => ({
    languageId,
    orthographyId: null,
  }));
  createConfiguredProject(project.db, {
    encodingVersion: 1,
    operationId: 'project',
    projectId: 'p',
    authorizedTarget: folder,
    title: { und: 'Project' },
    fieldValues: {},
    objectLanguages: members,
    workingLanguages: [members[0]!],
    newLanguages: members.map((m) => ({
      draftId: m.languageId,
      definition: {
        name: { und: m.languageId === 'a' ? 'Karang' : 'Chinese' },
        sourceType: 'user-custom',
      },
    })),
  });
  const manuscript = createConfiguredManuscript(project.db, {
    encodingVersion: 1,
    operationId: 'manuscript',
    title: { und: 'Text' },
    mode: 'text',
    mediaId: null,
    layerName: { und: 'Initial' },
    defaultLanguageId: 'a',
    layerLanguages: members,
    objectLanguages: members,
    workingLanguages: [members[0]!],
    newLanguages: [],
    fieldValues: {},
    layerFieldValues: {},
  }).manuscript;
  const field = multiple
    ? createDefinition(project.db, {
        targetType: 'layer',
        name: { und: 'Rank' },
        fieldType: 'number',
        required: true,
      })
    : null;
  project.close();
  const { sessionId } = openDesktopSession(folder, [folder]);
  rememberOpenProjectSession(sessionId);
  let drop = lost;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (id, method, args) => {
      if (inspect === 'conflict' && method === 'layers.create') throw new Error('lost');
      if (inspect === 'conflict' && method === 'units.inspectEdit') return { status: 'conflict' };
      const result = await callDesktopSession(id, method, args);
      if (drop && (method === 'layers.create' || method === 'units.inspectEdit'))
        throw new Error('lost');
      return result;
    },
  };
  (globalThis as { jieyuDesktop?: DesktopReadHost }).jieyuDesktop = host;
  const refresh = vi.fn(async () => undefined);
  const results: unknown[] = [];
  const opened = manuscript.id;
  function Harness() {
    const [manuscriptId, setManuscriptId] = useState(opened);
    const model = useDesktopLayerCreation({
      sessionId,
      manuscriptId,
      desktopCall: host.desktopCall,
      refresh,
    });
    return (
      <>
        <button type="button" onClick={() => setManuscriptId('other-manuscript')}>
          Switch manuscript
        </button>
        <button
          onClick={() =>
            void model.create(
              {
                manuscriptId,
                key: 'extra',
                name: { und: 'Extra' },
                tierType: 'time-aligned',
                contentType: 'transcription',
              },
              'object',
              (result) => results.push(result),
            )
          }
        >
          Add layer
        </button>
        <button
          onClick={() =>
            void model.create(
              {
                manuscriptId,
                key: 'tr',
                name: { und: 'Translation' },
                tierType: 'symbolic-association',
                contentType: 'translation',
              },
              'working',
              (result) => results.push(result),
            )
          }
        >
          Add translation
        </button>
        <button
          onClick={() =>
            void model.create(
              {
                manuscriptId,
                key: 'bad',
                name: { und: 'Bad' },
                tierType: 'time-aligned',
                contentType: 'transcription',
                languageId: 'b',
              },
              'object',
              (result) => results.push(result),
            )
          }
        >
          Add mismatched
        </button>
        {model.dialog}
      </>
    );
  }
  render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <Harness />
      </ToastProvider>
    </LocaleProvider>,
  );
  return {
    folder,
    sessionId,
    field,
    refresh,
    results,
    allow: () => {
      drop = false;
    },
  };
}
it('creates directly when the manuscript has exactly one language and no required fields', async () => {
  const f = setup();
  fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
  await waitFor(() => expect(f.refresh).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(f.results).toMatchObject([{ languageId: 'a' }]);
  expect(
    requireDesktopSession(f.sessionId)
      .db.prepare("SELECT language_id FROM layers WHERE key='extra'")
      .get(),
  ).toEqual({ language_id: 'a' });
});
it('requires the default and enabled fields, then resolves a lost reply without creating twice', async () => {
  const f = setup(true, true);
  fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));
  await waitFor(() =>
    expect(
      screen.getByLabelText('Default language (choose one)').getAttribute('aria-invalid'),
    ).toBe('true'),
  );
  expect(
    requireDesktopSession(f.sessionId).db.prepare("SELECT id FROM layers WHERE key='extra'").all(),
  ).toEqual([]);
  fireEvent.change(screen.getByLabelText('Default language (choose one)'), {
    target: { value: 'b' },
  });
  fireEvent.change(screen.getByLabelText('Rank (required)'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  expect(f.results).toEqual([]);
  await waitFor(() => expect((check as HTMLButtonElement).disabled).toBe(false));
  f.allow();
  fireEvent.click(check);
  await waitFor(() => expect(f.refresh).toHaveBeenCalledTimes(1));
  resetDesktopSessions();
  const project = openProject(f.folder);
  const rows = project.db.prepare("SELECT id,language_id FROM layers WHERE key='extra'").all() as {
    id: string;
    language_id: string;
  }[];
  expect(rows).toHaveLength(1);
  expect(rows[0]!.language_id).toBe('b');
  expect(f.results).toMatchObject([{ id: rows[0]!.id, languageId: 'b' }]);
  expect(readFieldValue(project.db, f.field!.id, 'layer', rows[0]!.id)).toBe(0);
  project.close();
});

async function loseSave() {
  fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
  await screen.findByRole('dialog');
  fireEvent.change(screen.getByLabelText('Default language (choose one)'), {
    target: { value: 'b' },
  });
  fireEvent.change(screen.getByLabelText('Rank (required)'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));
  const check = await screen.findByRole('button', { name: 'Check save result' });
  await waitFor(() => expect((check as HTMLButtonElement).disabled).toBe(false));
  return check;
}

it('closes an unconfirmed layer without treating the save as failed', async () => {
  const failed = setup(true, true);
  await loseSave();
  fireEvent.click(screen.getByRole('button', { name: 'Close and check later' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(failed.results).toEqual([null]);
  expect(failed.refresh).toHaveBeenCalledTimes(1);
});

it('closes the unknown dialog when the manuscript changes', async () => {
  const switched = setup(true, true);
  await loseSave();
  fireEvent.click(screen.getByRole('button', { name: 'Switch manuscript' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(switched.results).toEqual([null]);
  expect(switched.refresh).not.toHaveBeenCalled();
});

it('unlocks the dialog without claiming nothing was written and refreshes on close after a mismatched record', async () => {
  const f = setup(true, true, 'conflict');
  const check = await loseSave();
  fireEvent.click(check);
  expect(await screen.findByText(/unclear whether the layer was created/)).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(
    false,
  );
  expect(screen.getByRole('button', { name: 'Create' })).toBeTruthy();
  expect(
    requireDesktopSession(f.sessionId).db.prepare("SELECT id FROM layers WHERE key='extra'").all(),
  ).toEqual([]);
  const before = f.refresh.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(f.refresh.mock.calls.length).toBe(before + 1);
});

it('says why a translation layer or a foreign default language cannot be created', async () => {
  const missing = setup();
  requireDesktopSession(missing.sessionId)
    .db.prepare("DELETE FROM manuscript_languages WHERE role = 'working'")
    .run();
  fireEvent.click(screen.getByRole('button', { name: 'Add translation' }));
  expect(await screen.findByText(/no working language/)).toBeTruthy();
  expect(missing.results).toEqual([null]);
  expect(screen.queryByRole('dialog')).toBeNull();
  cleanup();

  const foreign = setup();
  requireDesktopSession(foreign.sessionId)
    .db.prepare(
      `INSERT INTO languages (id, name_json, source_type, created_at, updated_at)
       VALUES ('b', '{"und":"Other"}', 'user-custom', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    )
    .run();
  fireEvent.click(screen.getByRole('button', { name: 'Add mismatched' }));
  expect(await screen.findByText(/not one of this layer's languages/)).toBeTruthy();
  expect(
    requireDesktopSession(foreign.sessionId)
      .db.prepare("SELECT id FROM layers WHERE key='bad'")
      .all(),
  ).toEqual([]);
});

it('cancels a dependent creation without publishing a layer or leaving its caller pending', async () => {
  const f = setup(true);
  fireEvent.click(screen.getByRole('button', { name: 'Add layer' }));
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(f.results).toEqual([null]);
  expect(
    requireDesktopSession(f.sessionId).db.prepare("SELECT id FROM layers WHERE key='extra'").all(),
  ).toEqual([]);
});
